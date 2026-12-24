import { type ThemePalette, getThemePalette } from '@traceroom/catalog'
import {
  EPSILON,
  type Vec2,
  degToRad,
  dist,
  getRoomPolygon,
  getWallGeometry,
} from '@traceroom/core'
import type { Opening, SceneDocument } from '@traceroom/schema'
import * as THREE from 'three'
import { createWideEdges, createWideLineFromSegments, disposeObject3D } from '../materials.js'
import { CUTAWAY_HEIGHT, type WallLayer } from '../wall-layer.js'
import type { ItemLayer } from './item-layer.js'
import type {
  InteractionTool,
  ItemResizeHandleId,
  OpeningPreview,
  OpeningResizeHandleId,
  ViewMode,
} from './types.js'

export class OverlayLayer {
  readonly group = new THREE.Group()
  tool: InteractionTool = 'select'
  selectedWallIds: string[] = []
  wallPreview: SceneDocument | null = null
  wallError: string | null = null
  wallAngleDeg: number | undefined = undefined
  wallAngleSnapped: boolean | undefined = undefined

  get selectedWallId(): string | null {
    return this.selectedWallIds[0] ?? null
  }

  set selectedWallId(id: string | null) {
    this.selectedWallIds = id ? [id] : []
  }
  selectedOpeningId: string | null = null
  activeOpeningHandleId: OpeningResizeHandleId | 'height' | null = null
  openingPreview: OpeningPreview | null = null
  private openingOverlay: THREE.Group | null = null
  selectedItemId: string | null = null
  activeItemHandleId: ItemResizeHandleId | 'vertical' | null = null
  selectedRoomId: string | null = null
  highlightedAddedIds = new Set<string>()
  drawWallStart: Vec2 | null = null
  drawWallCurrent: Vec2 | null = null
  drawChainOrigin: Vec2 | null = null
  drawClosing = false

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
    const geom = this.walls.entries.find((entry) => entry.wallId === op.wallId)?.geom
    if (geom) {
      group.rotation.y = -Math.atan2(geom.tangent.y, geom.tangent.x)
      group.position.set(
        geom.start.x + geom.tangent.x * op.offsetCm,
        y,
        geom.start.y + geom.tangent.y * op.offsetCm,
      )
    } else if (cursor) group.position.set(cursor.x, y, cursor.y)
  }

  private drawOpeningOverlay(doc: SceneDocument, palette: ThemePalette, mode: ViewMode): void {
    const preview = this.openingPreview
    const op = preview?.opening ?? doc.openings.find((o) => o.id === this.selectedOpeningId)
    if (!op) return
    const group = new THREE.Group()
    this.openingOverlay = group
    this.positionOpeningOverlay(group, op, mode, preview?.cursor)
    const thickness =
      this.walls.entries.find((entry) => entry.wallId === op.wallId)?.geom.wall.thickness ?? 16
    const color = preview?.error ? '#C44938' : palette.selectionAccent

    if (mode === '3d') {
      const isCutaway = this.walls.isWallCutaway(op.wallId)
      const boxH = isCutaway ? CUTAWAY_HEIGHT + 2 : op.height + 4
      const boxY = isCutaway ? CUTAWAY_HEIGHT / 2 : op.sillHeight + op.height / 2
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
      if (op.catalogId === 'door_single') {
        this.walls.symbols.addDoorSwingArcLocal(group, { ...op, offsetCm: 0 }, thickness, palette)
      }
      this.group.add(group)
      return
    }

    if (preview) {
      const backing = new THREE.BoxGeometry(op.width, 0.1, thickness)
      group.add(new THREE.Mesh(backing, new THREE.MeshBasicMaterial({ color: palette.background })))
      this.walls.symbols.addPlan2DOpeningSymbol(group, { ...op, offsetCm: 0 }, thickness, palette)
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

  rebuild(doc: SceneDocument | null, mode: ViewMode): void {
    disposeObject3D(this.group)
    this.group.clear()
    this.openingOverlay = null
    if (!doc) return
    const palette = getThemePalette(doc.meta.theme)
    this.drawWallOverlay(this.wallPreview ?? doc, palette, mode)
    this.drawOpeningOverlay(doc, palette, mode)
    if (this.selectedItemId) {
      const entry = this.items.entries.get(this.selectedItemId)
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

    if (this.tool === 'draw_wall' && this.drawWallStart && this.drawWallCurrent) {
      const lineColor = this.drawClosing ? palette.diffAdded : palette.selectionAccent
      const verts = [
        this.drawWallStart.x,
        4,
        this.drawWallStart.y,
        this.drawWallCurrent.x,
        4,
        this.drawWallCurrent.y,
      ]
      this.group.add(createWideLineFromSegments(verts, lineColor, 2.6, this.resolution, true))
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
    const selectedSet =
      typeof this.tool === 'object'
        ? this.tool.wallId
          ? new Set([this.tool.wallId])
          : new Set<string>()
        : new Set(this.selectedWallIds)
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
}
