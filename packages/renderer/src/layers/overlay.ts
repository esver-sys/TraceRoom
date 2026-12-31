import { type ThemePalette, getCatalogItem, getThemePalette } from '@traceroom/catalog'
import {
  type ClearanceRuler,
  EPSILON,
  type SnapGuideLine,
  type Vec2,
  degToRad,
  dist,
  getRoomPolygon,
  getWallGeometry,
  measureRoomClearances,
  measureWalls,
  quantize,
} from '@traceroom/core'
import type { Opening, SceneDocument } from '@traceroom/schema'
import * as THREE from 'three'
import {
  createWideEdges,
  createWideLineFromSegments,
  disposeObject3D,
} from '../shared/materials.js'
import { CUTAWAY_HEIGHT, openingPlaneHeight } from '../shared/wall-display.js'
import {
  type InteractionTool,
  type ItemPlacementPreview,
  type ItemResizeHandleId,
  type OpeningPreview,
  type OpeningResizeHandleId,
  type SelectionMeasurements,
  type ViewMode,
  isOpeningPlacementTool,
  isWallDrawTool,
} from '../viewport/types.js'
import { type ItemLayer, buildParametricItemGroup } from './item-layer.js'
import type { WallLayer } from './wall-layer.js'

export class OverlayLayer {
  readonly group = new THREE.Group()
  tool: InteractionTool = 'select'
  selectedWallIds: string[] = []
  wallPreview: SceneDocument | null = null
  previewWallIds: string[] | null = null
  wallError: string | null = null
  wallShiftCm: number | undefined
  translation: Vec2 | undefined
  measurements: SelectionMeasurements | null = null
  rulerHeight = 0
  wallAngleDeg: number | undefined = undefined
  wallAngleSnapped: boolean | undefined = undefined

  get selectedWallId(): string | null {
    return this.selectedWallIds[0] ?? null
  }

  set selectedWallId(id: string | null) {
    this.selectedWallIds = id ? [id] : []
  }
  selectedOpeningIds: string[] = []
  selectedItemIds: string[] = []

  get editableWallIds(): string[] {
    return this.selectedOpeningIds.length || this.selectedItemIds.length ? [] : this.selectedWallIds
  }

  get previewEditableWallIds(): string[] {
    if (this.editableWallIds.length === 0) return []
    return this.wallPreview && this.previewWallIds ? this.previewWallIds : this.editableWallIds
  }

  get selectedOpeningId(): string | null {
    return this.selectedWallIds.length ||
      this.selectedItemIds.length ||
      this.selectedOpeningIds.length !== 1
      ? null
      : (this.selectedOpeningIds[0] ?? null)
  }
  set selectedOpeningId(id: string | null) {
    this.selectedOpeningIds = id ? [id] : []
  }
  activeOpeningHandleId: OpeningResizeHandleId | 'height' | null = null
  openingPreview: OpeningPreview | null = null
  private openingOverlay: THREE.Group | null = null
  get selectedItemId(): string | null {
    return this.selectedWallIds.length ||
      this.selectedOpeningIds.length ||
      this.selectedItemIds.length !== 1
      ? null
      : (this.selectedItemIds[0] ?? null)
  }
  set selectedItemId(id: string | null) {
    this.selectedItemIds = id ? [id] : []
  }
  activeItemHandleId: ItemResizeHandleId | 'vertical' | null = null
  selectedRoomId: string | null = null
  highlightedAddedIds = new Set<string>()
  drawWallStart: Vec2 | null = null
  drawWallCurrent: Vec2 | null = null
  drawChainOrigin: Vec2 | null = null
  drawClosing = false

  itemPlacementPreview: ItemPlacementPreview | null = null
  snapGuides: SnapGuideLine[] = []
  clearanceRulers: ClearanceRuler[] = []
  clearanceHeightCm = 0
  measureStart: Vec2 | null = null
  measureEnd: Vec2 | null = null
  measureLocked = false
  measureSnapPoint: Vec2 | null = null
  measureSnapKind: 'point' | 'edge' | 'angle' | 'none' = 'none'
  calibrationStart: Vec2 | null = null
  calibrationEnd: Vec2 | null = null
  calibrationLocked = false

  constructor(
    private readonly resolution: THREE.Vector2,
    private readonly walls: WallLayer,
    private readonly items: ItemLayer,
  ) {}

  // Within one gesture, sliding along the same wall only changes the transform.
  updateOpening(preview: OpeningPreview, doc: SceneDocument, mode: ViewMode): boolean {
    const previous = this.openingPreview
    this.openingPreview = preview
    if (
      this.openingOverlay &&
      previous?.opening.wallId === preview.opening.wallId &&
      previous.opening.width === preview.opening.width &&
      previous.error === preview.error &&
      (mode === '2d' ||
        (previous.opening.height === preview.opening.height &&
          previous.opening.sillHeight === preview.opening.sillHeight))
    ) {
      this.positionOpeningOverlay(this.openingOverlay, preview.opening, mode, preview.cursor)
      return previous.opening.offsetCm !== preview.opening.offsetCm
    }
    this.rebuild(doc, mode)
    return true
  }

  private positionOpeningOverlay(
    group: THREE.Group,
    op: Opening,
    mode: ViewMode,
    cursor?: Vec2,
  ): void {
    const y = mode === '2d' ? 400 : 0
    const geom = this.wallPreview
      ? getWallGeometry(this.wallPreview, op.wallId)
      : this.walls.entries.find((entry) => entry.wallId === op.wallId)?.geom
    if (geom) {
      group.rotation.y = -Math.atan2(geom.tangent.y, geom.tangent.x)
      group.position.set(
        geom.start.x + geom.tangent.x * op.offsetCm,
        y,
        geom.start.y + geom.tangent.y * op.offsetCm,
      )
    } else if (cursor) group.position.set(cursor.x, y, cursor.y)
  }

  private drawOpeningOverlay(op: Opening, palette: ThemePalette, mode: ViewMode): void {
    const preview = this.openingPreview
    const group = new THREE.Group()
    this.openingOverlay = group
    this.positionOpeningOverlay(group, op, mode, preview?.cursor)
    const thickness =
      this.walls.entries.find((entry) => entry.wallId === op.wallId)?.geom.wall.thickness ?? 16
    const color = preview?.error ? '#C44938' : palette.selectionAccent

    if (mode === '3d') {
      const isCutaway = this.walls.isWallCutaway(op.wallId)
      const boxH = isCutaway ? CUTAWAY_HEIGHT + 2 : op.height + 4
      const boxY = openingPlaneHeight(op, isCutaway)
      const fillGeom = new THREE.BoxGeometry(op.width + 2, Math.max(4, boxH - 1), thickness + 4)
      fillGeom.translate(0, boxY, 0)
      group.add(
        new THREE.Mesh(
          fillGeom,
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: preview ? 0.24 : 0.14,
            depthWrite: false,
          }),
        ),
      )
      const edgeGeom = new THREE.BoxGeometry(op.width + 4, boxH, thickness + 6)
      edgeGeom.translate(0, boxY, 0)
      group.add(createWideEdges(edgeGeom, color, 2.4, this.resolution, Boolean(preview)))
      edgeGeom.dispose()
      if (op.catalogId === 'door_single' || op.catalogId === 'door_double') {
        this.walls.symbols.addDoorSwingArcLocal(group, { ...op, offsetCm: 0 }, thickness, palette)
      }
      this.group.add(group)
      return
    }

    if (preview) {
      const backing = new THREE.BoxGeometry(op.width, 0.1, thickness)
      group.add(new THREE.Mesh(backing, new THREE.MeshBasicMaterial({ color: palette.background })))
      this.walls.symbols.addPlan2DOpeningSymbol(
        group,
        { ...op, offsetCm: 0 },
        thickness,
        palette,
        this.walls.getBayOutSign(op.wallId),
      )
    }
    const a = -op.width / 2
    const b = op.width / 2
    const d = thickness / 2 + 3
    group.add(
      createWideLineFromSegments(
        [a, 4, -d, b, 4, -d, b, 4, -d, b, 4, d, b, 4, d, a, 4, d, a, 4, d, a, 4, -d],
        color,
        2.4,
        this.resolution,
      ),
    )
    this.group.add(group)
  }

  private drawItemPlacementOverlay(
    doc: SceneDocument,
    palette: ThemePalette,
    mode: ViewMode,
  ): void {
    const preview = this.itemPlacementPreview
    if (!preview) return
    const def = getCatalogItem(preview.catalogId)
    if (!def) return
    const accent = preview.error ? '#C44938' : palette.selectionAccent

    const wrapper = new THREE.Group()
    const baseY = def.placementType === 'floor_mat' ? 0.4 : preview.z
    wrapper.position.set(preview.x, baseY, preview.y)
    wrapper.rotation.y = -degToRad(preview.rotationDeg)

    const ghost = buildParametricItemGroup(
      def.id,
      preview.dimensions,
      def.defaultColors,
      doc.meta.theme,
      palette,
      this.resolution,
      {
        opacity: preview.error ? 0.38 : 0.62,
        overrideEdgeColor: accent,
        dashed: true,
      },
    )
    wrapper.add(ghost)

    const pad = 3.5
    const boxH = Math.max(4, preview.dimensions.height + pad)
    const boxGeom = new THREE.BoxGeometry(
      preview.dimensions.width + pad * 2,
      boxH,
      preview.dimensions.depth + pad * 2,
    )
    const outline = createWideEdges(boxGeom, accent, 2.2, this.resolution, true)
    boxGeom.dispose()
    outline.position.set(0, boxH / 2, 0)
    wrapper.add(outline)

    // Front-facing indicator arrow on plan/ground so orientation is clear before dropping
    const arrowY = mode === '2d' ? preview.dimensions.height + 6 : 2
    const frontZ = preview.dimensions.depth / 2 + 6
    const tipZ = frontZ + 12
    const wing = 6
    wrapper.add(
      createWideLineFromSegments(
        [
          0,
          arrowY,
          frontZ - 4,
          0,
          arrowY,
          tipZ,
          -wing,
          arrowY,
          tipZ - wing,
          0,
          arrowY,
          tipZ,
          wing,
          arrowY,
          tipZ - wing,
          0,
          arrowY,
          tipZ,
        ],
        accent,
        2,
        this.resolution,
      ),
    )

    this.group.add(wrapper)
  }

  private drawSnapGuides(palette: ThemePalette, mode: ViewMode): void {
    if (this.snapGuides.length === 0) return
    const y = mode === '2d' ? 375 : 2.2
    for (const guide of this.snapGuides) {
      const color = guide.kind === 'wall' ? palette.diffAdded : palette.selectionAccent
      const width = guide.kind === 'wall' ? 2.2 : 1.5
      const dashed = guide.kind !== 'wall'
      this.group.add(
        createWideLineFromSegments(
          [guide.start.x, y, guide.start.y, guide.end.x, y, guide.end.y],
          color,
          width,
          this.resolution,
          dashed,
          0.9,
        ),
      )
    }
  }

  private drawClearanceRulers(palette: ThemePalette, mode: ViewMode): void {
    const values = this.measurements
    const gaps =
      values?.item?.room?.rulers ??
      values?.walls.flatMap((w) => w.sides.flatMap((s) => s.opposite)) ??
      []
    const local = values?.item?.room
      ? this.clearanceRulers.filter((r) => r.targetKind !== 'wall')
      : this.clearanceRulers
    const rulers = [...local, ...gaps]
    const y = mode === '2d' ? 385 : this.rulerHeight
    const tick = 5.5
    for (const ruler of rulers) {
      const dx = ruler.to.x - ruler.from.x
      const dy = ruler.to.y - ruler.from.y
      const len = Math.hypot(dx, dy)
      if (len < 0.5) continue
      const px = (-dy / len) * tick
      const py = (dx / len) * tick
      const color = 'tight' in ruler && ruler.tight ? '#C17A1C' : palette.selectionAccent
      const line = createWideLineFromSegments(
        [
          ruler.from.x,
          y,
          ruler.from.y,
          ruler.to.x,
          y,
          ruler.to.y,
          ruler.from.x - px,
          y,
          ruler.from.y - py,
          ruler.from.x + px,
          y,
          ruler.from.y + py,
          ruler.to.x - px,
          y,
          ruler.to.y - py,
          ruler.to.x + px,
          y,
          ruler.to.y + py,
        ],
        color,
        1.7,
        this.resolution,
        false,
        0.92,
      )
      if ('wallId' in ruler) {
        line.material.depthTest = false
        line.renderOrder = 10
      }
      this.group.add(line)
    }
  }

  private drawMeasureOverlay(palette: ThemePalette): void {
    if (this.tool !== 'measure') return
    const y = 395
    const accent = palette.selectionAccent

    if (this.measureSnapPoint && this.measureSnapKind !== 'none') {
      const p = this.measureSnapPoint
      const r = this.measureSnapKind === 'point' ? 7 : 5
      const verts =
        this.measureSnapKind === 'point'
          ? [
              p.x - r,
              y,
              p.y - r,
              p.x + r,
              y,
              p.y - r,
              p.x + r,
              y,
              p.y - r,
              p.x + r,
              y,
              p.y + r,
              p.x + r,
              y,
              p.y + r,
              p.x - r,
              y,
              p.y + r,
              p.x - r,
              y,
              p.y + r,
              p.x - r,
              y,
              p.y - r,
            ]
          : [p.x - r, y, p.y, p.x + r, y, p.y, p.x, y, p.y - r, p.x, y, p.y + r]
      this.group.add(createWideLineFromSegments(verts, palette.diffAdded, 2.2, this.resolution))
    }

    if (!this.measureStart || !this.measureEnd) return
    const a = this.measureStart
    const b = this.measureEnd
    const len = dist(a, b)
    const cross = 6

    // Endpoint crosshairs
    this.group.add(
      createWideLineFromSegments(
        [
          a.x - cross,
          y,
          a.y,
          a.x + cross,
          y,
          a.y,
          a.x,
          y,
          a.y - cross,
          a.x,
          y,
          a.y + cross,
          b.x - cross,
          y,
          b.y,
          b.x + cross,
          y,
          b.y,
          b.x,
          y,
          b.y - cross,
          b.x,
          y,
          b.y + cross,
        ],
        accent,
        2,
        this.resolution,
      ),
    )

    if (len < 0.5) return

    // Main ruler line + architectural ticks
    const px = (-(b.y - a.y) / len) * 7
    const py = ((b.x - a.x) / len) * 7
    this.group.add(
      createWideLineFromSegments(
        [
          a.x,
          y,
          a.y,
          b.x,
          y,
          b.y,
          a.x - px,
          y,
          a.y - py,
          a.x + px,
          y,
          a.y + py,
          b.x - px,
          y,
          b.y - py,
          b.x + px,
          y,
          b.y + py,
        ],
        accent,
        2.5,
        this.resolution,
      ),
    )

    // Orthogonal ΔX / ΔY dashed legs when measuring diagonally
    if (Math.abs(b.x - a.x) >= 5 && Math.abs(b.y - a.y) >= 5) {
      this.group.add(
        createWideLineFromSegments(
          [a.x, y - 1, a.y, b.x, y - 1, a.y, b.x, y - 1, a.y, b.x, y - 1, b.y],
          accent,
          1.3,
          this.resolution,
          true,
          0.65,
        ),
      )
    }
  }

  rebuild(doc: SceneDocument | null, mode: ViewMode): void {
    disposeObject3D(this.group)
    this.group.clear()
    this.openingOverlay = null
    if (!doc) return
    const palette = getThemePalette(doc.meta.theme)
    const entry = this.selectedItemId ? this.items.entries.get(this.selectedItemId) : undefined
    this.rulerHeight = Math.max(2.6, (entry?.item.transform.z ?? this.clearanceHeightCm) + 1.2)
    this.measurements = null
    if (this.tool === 'select' && entry) {
      const { item, original } = entry
      const room = measureRoomClearances(doc, item)
      const delta = {
        x: quantize(item.transform.x - original.transform.x),
        y: quantize(item.transform.y - original.transform.y),
      }
      this.measurements = { item: { id: item.id, room, delta }, walls: [] }
    } else if (
      this.tool === 'select' &&
      (this.editableWallIds.length || this.translation || this.wallError)
    ) {
      const wallIds = this.previewEditableWallIds
      this.measurements = {
        walls: wallIds.length ? measureWalls(this.wallPreview ?? doc, wallIds) : [],
        translation: this.translation,
        error: this.editableWallIds.length ? null : this.wallError,
        shiftCm: this.wallPreview ? this.wallShiftCm : undefined,
      }
    }
    this.drawWallOverlay(this.wallPreview ?? doc, palette, mode)
    if (this.openingPreview) this.drawOpeningOverlay(this.openingPreview.opening, palette, mode)
    else if (this.selectedOpeningIds.length) {
      const ids = new Set(this.selectedOpeningIds)
      for (const op of (this.wallPreview ?? doc).openings)
        if (ids.has(op.id)) this.drawOpeningOverlay(op, palette, mode)
    }
    this.drawItemPlacementOverlay(doc, palette, mode)
    this.drawSnapGuides(palette, mode)
    this.drawClearanceRulers(palette, mode)
    this.drawMeasureOverlay(palette)
    this.drawCalibrationOverlay()

    for (const id of this.selectedItemIds) {
      const entry = this.items.entries.get(id)
      if (entry) {
        const { item } = entry
        const pad = 4
        const geom = new THREE.BoxGeometry(
          item.dimensions.width + pad * 2,
          Math.max(4, item.dimensions.height + pad),
          item.dimensions.depth + pad * 2,
        )
        const boxLine = createWideEdges(geom, palette.selectionAccent, 2.2, this.resolution, true)
        geom.dispose()
        boxLine.position.set(
          item.transform.x,
          item.transform.z + Math.max(4, item.dimensions.height + pad) / 2,
          item.transform.y,
        )
        boxLine.rotation.y = -degToRad(item.transform.rotationDeg)
        this.group.add(boxLine)
      }
    }

    if (this.selectedRoomId && !this.selectedItemId) {
      const room = doc.floorplan.rooms.find((r) => r.id === this.selectedRoomId)
      if (room) {
        const poly = getRoomPolygon(doc, room)
        if (poly.length >= 3) {
          const verts: number[] = []
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i]
            const b = poly[(i + 1) % poly.length]
            if (!a || !b) continue
            verts.push(a.x, 1.4, a.y, b.x, 1.4, b.y)
          }
          this.group.add(
            createWideLineFromSegments(verts, palette.selectionAccent, 2.4, this.resolution, true),
          )
        }
      }
    }

    for (const id of this.highlightedAddedIds) {
      const entry = this.items.entries.get(id)
      if (!entry) continue
      const { item } = entry
      const hw = item.dimensions.width / 2 + 6
      const hd = item.dimensions.depth / 2 + 6
      const ring = new THREE.Group()
      ring.position.set(item.transform.x, 1.6, item.transform.y)
      ring.rotation.y = -degToRad(item.transform.rotationDeg)
      const verts = [
        -hw,
        0,
        -hd,
        hw,
        0,
        -hd,
        hw,
        0,
        -hd,
        hw,
        0,
        hd,
        hw,
        0,
        hd,
        -hw,
        0,
        hd,
        -hw,
        0,
        hd,
        -hw,
        0,
        -hd,
      ]
      ring.add(createWideLineFromSegments(verts, palette.diffAdded, 2.2, this.resolution, true))
      this.group.add(ring)
    }

    if (isWallDrawTool(this.tool) && this.drawWallStart && this.drawWallCurrent) {
      const lineColor = this.drawClosing ? palette.diffAdded : palette.selectionAccent
      const verts = [
        this.drawWallStart.x,
        4,
        this.drawWallStart.y,
        this.drawWallCurrent.x,
        4,
        this.drawWallCurrent.y,
      ]
      this.group.add(
        createWideLineFromSegments(
          verts,
          lineColor,
          this.tool === 'draw_divider' ? 1.8 : 2.6,
          this.resolution,
          true,
        ),
      )
      if (this.drawChainOrigin && this.drawClosing) {
        const ox = this.drawChainOrigin.x
        const oy = this.drawChainOrigin.y
        const r = 10
        this.group.add(
          createWideLineFromSegments(
            [
              ox - r,
              5,
              oy - r,
              ox + r,
              5,
              oy - r,
              ox + r,
              5,
              oy - r,
              ox + r,
              5,
              oy + r,
              ox + r,
              5,
              oy + r,
              ox - r,
              5,
              oy + r,
              ox - r,
              5,
              oy + r,
              ox - r,
              5,
              oy - r,
            ],
            palette.diffAdded,
            2.4,
            this.resolution,
          ),
        )
      }
    }
  }

  private drawWallOverlay(doc: SceneDocument, palette: ThemePalette, mode: ViewMode): void {
    const activeWallIds =
      this.wallPreview && this.previewWallIds ? this.previewWallIds : this.selectedWallIds
    const selectedSet = isOpeningPlacementTool(this.tool)
      ? this.tool.wallId
        ? new Set([this.tool.wallId])
        : new Set<string>()
      : new Set(activeWallIds)
    if (selectedSet.size === 0) return
    // Keep the original plan visible for reference. Preview only affected edges
    // and their opening symbols instead of rebuilding the full 3D scene per event.
    for (const w of doc.floorplan.walls) {
      const selected = selectedSet.has(w.id)
      if (!selected && !this.wallPreview) continue
      const g = getWallGeometry(doc, w.id)
      if (!g) continue
      const old = this.walls.entries.find((entry) => entry.wallId === w.id)?.geom
      if (!selected && old && dist(old.start, g.start) < EPSILON && dist(old.end, g.end) < EPSILON)
        continue
      const group = new THREE.Group()
      group.rotation.y = -Math.atan2(g.tangent.y, g.tangent.x)
      const d = w.thickness / 2
      const l = g.length
      const color = this.wallError ? '#C44938' : palette.selectionAccent

      if (mode === '3d') {
        const displayH = this.walls.getWallDisplayHeight(w.id, w.height)
        group.position.set(g.start.x, 0, g.start.y)
        const fillGeom = new THREE.BoxGeometry(l + 1, displayH + 1, w.thickness + 2)
        fillGeom.translate(l / 2, displayH / 2, 0)
        group.add(
          new THREE.Mesh(
            fillGeom,
            new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: selected ? 0.14 : 0.08,
              depthWrite: false,
            }),
          ),
        )
        const edgeGeom = new THREE.BoxGeometry(l + 2, displayH + 2, w.thickness + 3)
        edgeGeom.translate(l / 2, displayH / 2, 0)
        group.add(
          createWideEdges(edgeGeom, color, selected ? 2.4 : 1.6, this.resolution, !selected),
        )
        edgeGeom.dispose()
        this.group.add(group)
        continue
      }

      group.position.set(g.start.x, 350, g.start.y)
      const slab = new THREE.BoxGeometry(l, 0.2, w.thickness)
      slab.translate(l / 2, 0, 0)
      group.add(
        new THREE.Mesh(
          slab,
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: selected ? 0.23 : 0.12,
            depthWrite: false,
          }),
        ),
      )
      group.add(
        createWideLineFromSegments(
          [0, 1, -d, l, 1, -d, 0, 1, d, l, 1, d],
          color,
          selected ? 2.6 : 1.6,
          this.resolution,
          !selected,
        ),
      )
      if (this.wallPreview) {
        for (const op of doc.openings) {
          if (op.wallId === w.id)
            this.walls.symbols.addPlan2DOpeningSymbol(group, op, w.thickness, palette)
        }
      }
      this.group.add(group)
    }
  }

  private drawCalibrationOverlay(): void {
    if (this.tool !== 'calibrate_underlay' || !this.calibrationStart || !this.calibrationEnd) return
    const color = '#D96B27'
    const y = 10
    const s = this.calibrationStart
    const e = this.calibrationEnd
    const verts: number[] = []
    if (dist(s, e) >= 0.5) {
      verts.push(s.x, y, s.y, e.x, y, e.y)
    }
    const r = 8
    for (const pt of [s, e]) {
      verts.push(
        pt.x - r,
        y + 0.2,
        pt.y,
        pt.x + r,
        y + 0.2,
        pt.y,
        pt.x,
        y + 0.2,
        pt.y - r,
        pt.x,
        y + 0.2,
        pt.y + r,
      )
    }
    this.group.add(createWideLineFromSegments(verts, color, 2.4, this.resolution))
  }
}
