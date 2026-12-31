import { getCatalogItem } from '@traceroom/catalog'
import {
  type RoomRuler,
  type Vec2,
  dist,
  getCollinearChainGeometry,
  getRoomPolygon,
  getWallGeometry,
  isWallDivider,
  polygonCentroid,
  polygonSignedArea,
  quantize,
} from '@traceroom/core'
import * as THREE from 'three'
import { computeItemResizeHandles } from '../interaction/items/handles.js'
import { computeOpeningResizeHandles } from '../interaction/openings/handles.js'
import { normalizeWallAngleDeg, wallCornerHandles } from '../shared/plan-geometry.js'
import type { ViewportCamera } from './camera.js'
import type { ViewportScene } from './scene.js'
import type {
  ClearanceLabelProjection,
  ItemSelectionProjection,
  MeasurementProjection,
  RoomLabelProjection,
  ViewportCallbacks,
  WallSelectionProjection,
} from './types.js'

export class ViewportLabels {
  auditActive = false
  constructor(
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly resolution: THREE.Vector2,
    private readonly callbacks: ViewportCallbacks,
  ) {}

  emitRoomLabels(): void {
    this.emitWallSelection()
    this.emitOpeningSelection()
    this.emitItemSelection()
    this.emitClearanceLabels()
    this.emitMeasureProjection()
    this.emitUnderlayCalibration()
    const doc = this.scene.overlay.wallPreview ?? this.scene.doc
    if (!doc || !this.callbacks.onRoomLabelsChange) return
    const width = this.resolution.x
    const height = this.resolution.y
    const cam = this.camera.active
    const labels: RoomLabelProjection[] = []
    for (const room of doc.floorplan.rooms) {
      const poly = getRoomPolygon(doc, room)
      if (poly.length < 3) continue
      const c = polygonCentroid(poly)
      const areaSqm = quantize(Math.abs(polygonSignedArea(poly)) / 10000, 0.1)
      const v = new THREE.Vector3(c.x, 6, c.y).project(cam)
      if (v.z > 1) continue
      labels.push({
        roomId: room.id,
        name: room.name,
        areaSqm,
        screenX: ((v.x + 1) / 2) * width,
        screenY: ((-v.y + 1) / 2) * height,
      })
    }
    this.callbacks.onRoomLabelsChange(labels)
  }

  emitClearanceLabels(): void {
    if (!this.callbacks.onClearanceLabelsChange) return
    const rulers = this.scene.overlay.clearanceRulers
    if (rulers.length === 0) {
      this.callbacks.onClearanceLabelsChange([])
      return
    }
    this.camera.active.updateMatrixWorld()
    const y = this.camera.mode === '2d' ? 6 : Math.max(4, this.scene.overlay.clearanceHeightCm + 2)
    const width = this.resolution.x
    const height = this.resolution.y
    const labels: ClearanceLabelProjection[] = []
    for (const ruler of rulers) {
      const mx = (ruler.from.x + ruler.to.x) / 2
      const my = (ruler.from.y + ruler.to.y) / 2
      const v = new THREE.Vector3(mx, y, my).project(this.camera.active)
      if (v.z > 1) continue
      labels.push({
        direction: ruler.direction,
        distanceCm: ruler.distanceCm,
        targetKind: ruler.targetKind,
        tight: ruler.tight,
        screenX: ((v.x + 1) / 2) * width,
        screenY: ((-v.y + 1) / 2) * height,
      })
    }
    this.callbacks.onClearanceLabelsChange(labels)
  }

  emitMeasureProjection(): void {
    if (!this.callbacks.onMeasureChange) return
    const start = this.scene.overlay.measureStart
    const end = this.scene.overlay.measureEnd
    if (this.scene.overlay.tool !== 'measure' || !start || !end) {
      this.callbacks.onMeasureChange(null)
      return
    }
    this.camera.active.updateMatrixWorld()
    const project = (pt: Vec2) => {
      const v = new THREE.Vector3(pt.x, 6, pt.y).project(this.camera.active)
      return {
        x: ((v.x + 1) * this.resolution.x) / 2,
        y: ((1 - v.y) * this.resolution.y) / 2,
      }
    }
    const mid: Vec2 = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
    const dx = end.x - start.x
    const dy = end.y - start.y
    this.callbacks.onMeasureChange({
      start,
      end,
      startScreen: project(start),
      endScreen: project(end),
      midScreen: project(mid),
      distanceCm: quantize(dist(start, end), 0.5),
      dxCm: quantize(Math.abs(dx), 0.5),
      dyCm: quantize(Math.abs(dy), 0.5),
      angleDeg: normalizeWallAngleDeg(dx, dy),
      locked: this.scene.overlay.measureLocked,
      snapKind: this.scene.overlay.measureSnapKind,
    })
  }

  emitUnderlayCalibration(): void {
    if (!this.callbacks.onUnderlayCalibrationChange) return
    const { overlay } = this.scene
    const underlay = this.scene.underlay.underlay
    const start = overlay.calibrationStart
    const end = overlay.calibrationEnd
    if (overlay.tool !== 'calibrate_underlay' || !underlay || !start || !end) {
      this.callbacks.onUnderlayCalibrationChange(null)
      return
    }
    this.camera.active.updateMatrixWorld()
    const project = (pt: Vec2) => {
      const v = new THREE.Vector3(pt.x, 8, pt.y).project(this.camera.active)
      return {
        x: ((v.x + 1) * this.resolution.x) / 2,
        y: ((1 - v.y) * this.resolution.y) / 2,
      }
    }
    const mid: Vec2 = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
    const currentCm = quantize(dist(start, end), 0.1)
    const pixelDistance =
      underlay.cmPerPixel > 0 ? quantize(currentCm / underlay.cmPerPixel, 0.1) : 0
    this.callbacks.onUnderlayCalibrationChange({
      start,
      end,
      startScreen: project(start),
      endScreen: project(end),
      midScreen: project(mid),
      currentCm,
      pixelDistance,
      locked: overlay.calibrationLocked,
    })
  }

  private wallSelection: WallSelectionProjection | null = null

  emitWallSelection(): void {
    this.wallSelection = this.projectWall()
    this.callbacks.onWallSelectionChange?.(this.wallSelection)
  }

  private projectWall(): WallSelectionProjection | null {
    const doc = this.scene.overlay.wallPreview ?? this.scene.doc
    const wallIds = this.scene.overlay.previewEditableWallIds
    if (!doc || wallIds.length === 0) {
      return null
    }
    this.camera.active.updateMatrixWorld()
    const is3d = this.camera.mode === '3d'
    const project = (p: Vec2, height: number) => {
      const v = new THREE.Vector3(p.x, height, p.y).project(this.camera.active)
      return {
        x: ((v.x + 1) * this.resolution.x) / 2,
        y: ((1 - v.y) * this.resolution.y) / 2,
        behind: v.z > 1,
      }
    }

    const chain = getCollinearChainGeometry(doc, wallIds)
    const handles = wallCornerHandles(doc, wallIds, chain, (id, h) =>
      is3d ? this.scene.walls.getWallDisplayHeight(id, h) : 0,
    )
    const corners = handles
      .filter((h) => h.corner.id !== chain?.start.id && h.corner.id !== chain?.end.id)
      .map((h) => ({ id: h.corner.id, pos: project(h.corner, h.planeY) }))
      .filter((h) => !h.pos.behind)
    if (chain) {
      const hasSolidWall = chain.wallIds.some((id) => {
        const w = doc.floorplan.walls.find((wall) => wall.id === id)
        return w !== undefined && !isWallDivider(w)
      })
      const fullIds = chain.wallIds.filter((id) => !this.scene.walls.isWallCutaway(id))
      const allCutaway = is3d && fullIds.length === 0
      const displayH = is3d
        ? !hasSolidWall
          ? 0.5
          : allCutaway
            ? this.scene.walls.getWallDisplayHeight(chain.wallIds[0] ?? '', chain.maxHeight)
            : Math.max(...handles.map((h) => h.planeY))
        : 0
      const start = project(chain.start, displayH)
      const end = project(chain.end, displayH)
      if (is3d && start.behind && end.behind) {
        return null
      }

      let labelX: number
      let labelY: number
      let heightHandle: { pos: Vec2; heightCm: number } | undefined
      if (is3d) {
        const midPt = { x: (chain.start.x + chain.end.x) / 2, y: (chain.start.y + chain.end.y) / 2 }
        if (hasSolidWall && !allCutaway) {
          const topMid = project(midPt, displayH)
          if (!topMid.behind) {
            heightHandle = {
              pos: { x: topMid.x, y: topMid.y },
              heightCm: quantize(chain.maxHeight, 0.1),
            }
          }
        }
        const mid = project(midPt, displayH + (heightHandle ? 36 : 18))
        labelX = mid.x
        labelY = heightHandle ? Math.min(mid.y, heightHandle.pos.y - 29) : mid.y
      } else {
        const gap =
          23 +
          Math.abs(chain.frontNormal.x) * 19 +
          chain.maxThickness / (2 * this.camera.planCmPerPixel)
        labelX = (start.x + end.x) / 2 - chain.frontNormal.x * gap
        labelY = (start.y + end.y) / 2 - chain.frontNormal.y * gap
      }

      return {
        corners,
        start: { x: start.x, y: start.y },
        end: { x: end.x, y: end.y },
        lengthCm: quantize(chain.length),
        segmentCount: chain.wallIds.length,
        heightHandle,
        angleDeg: this.scene.overlay.wallAngleDeg,
        snapped: this.scene.overlay.wallAngleSnapped,
        error: this.scene.overlay.wallError,
        label: {
          x: Math.max(40, Math.min(this.resolution.x - 40, labelX)),
          y: Math.max(16, Math.min(this.resolution.y - 16, labelY)),
        },
      }
    }

    // Arbitrary multi-selected non-collinear walls: project centroid badge and 3D shared height handle.
    const geoms = wallIds
      .map((id) => getWallGeometry(doc, id))
      .filter((g): g is NonNullable<typeof g> => g !== undefined)
    if (geoms.length === 0) {
      return null
    }
    const midPt = {
      x: geoms.reduce((s, g) => s + (g.start.x + g.end.x) / 2, 0) / geoms.length,
      y: geoms.reduce((s, g) => s + (g.start.y + g.end.y) / 2, 0) / geoms.length,
    }
    const totalLen = geoms.reduce((s, g) => s + g.length, 0)
    const maxH = Math.max(...geoms.map((g) => g.wall.height))
    const hasSolid = geoms.some((g) => !isWallDivider(g.wall))
    const hasFull =
      hasSolid &&
      geoms.some((g) => !isWallDivider(g.wall) && !this.scene.walls.isWallCutaway(g.wall.id))
    const displayH = is3d ? (!hasSolid ? 0.5 : hasFull ? maxH : 18) : 0
    const handleProj = is3d && hasFull ? project(midPt, displayH) : null
    const labelProj = project(midPt, is3d ? displayH + (handleProj ? 36 : 18) : 0)
    if (is3d && labelProj.behind) {
      return null
    }
    return {
      corners,
      angleDeg: this.scene.overlay.wallAngleDeg,
      snapped: this.scene.overlay.wallAngleSnapped,
      lengthCm: quantize(totalLen),
      segmentCount: geoms.length,
      heightHandle:
        handleProj && !handleProj.behind
          ? { pos: { x: handleProj.x, y: handleProj.y }, heightCm: quantize(maxH, 0.1) }
          : undefined,
      error: this.scene.overlay.wallError,
      label: {
        x: Math.max(40, Math.min(this.resolution.x - 40, labelProj.x)),
        y: Math.max(16, Math.min(this.resolution.y - 16, labelProj.y)),
      },
    }
  }

  emitOpeningSelection(): void {
    const doc = this.scene.doc
    if (!doc) {
      this.callbacks.onOpeningSelectionChange?.(null)
      return
    }
    const preview = this.scene.overlay.openingPreview
    // Ignore placement-tool hover previews that do not yet belong to a placed opening.
    const op = preview?.opening.id
      ? preview.opening
      : doc.openings.find((o) => o.id === this.scene.overlay.selectedOpeningId)
    if (!op || !op.wallId) {
      this.callbacks.onOpeningSelectionChange?.(null)
      return
    }
    const geom = getWallGeometry(doc, op.wallId)
    if (!geom) {
      this.callbacks.onOpeningSelectionChange?.(null)
      return
    }
    this.camera.active.updateMatrixWorld()
    const isCutaway = this.camera.mode === '3d' && this.scene.walls.isWallCutaway(op.wallId)
    const activeHandleId = this.scene.overlay.activeOpeningHandleId
    const resizeHandles = computeOpeningResizeHandles(
      op,
      geom,
      this.camera.mode,
      isCutaway,
      this.camera.active,
      this.resolution,
      activeHandleId,
    ).map(({ id, kind, pos, label, active }) => ({ id, kind, pos, label, active }))

    let heightHandle: { pos: Vec2; heightCm: number } | undefined
    if (this.camera.mode === '3d' && !isCutaway) {
      const cx = geom.start.x + geom.tangent.x * op.offsetCm
      const cy = geom.start.y + geom.tangent.y * op.offsetCm
      const topY = op.sillHeight + op.height
      const v = new THREE.Vector3(cx, topY, cy).project(this.camera.active)
      if (v.z <= 1) {
        heightHandle = {
          pos: {
            x: ((v.x + 1) * this.resolution.x) / 2,
            y: ((1 - v.y) * this.resolution.y) / 2,
          },
          heightCm: quantize(op.height, 0.1),
        }
      }
    }

    if (!heightHandle && resizeHandles.length === 0) {
      this.callbacks.onOpeningSelectionChange?.(null)
      return
    }

    this.callbacks.onOpeningSelectionChange?.({
      openingId: op.id,
      ...(heightHandle ? { heightHandle } : {}),
      resizeHandles,
      widthCm: quantize(op.width, 0.1),
      heightCm: quantize(op.height, 0.1),
      sillHeightCm: quantize(op.sillHeight, 0.1),
      isWindow: op.placementType === 'in_wall',
      resizing: activeHandleId !== null,
      ...(activeHandleId ? { activeHandleId } : {}),
      error: preview?.error ?? null,
    })
  }

  private emitMeasurements(item: ItemSelectionProjection | null): void {
    if (!this.callbacks.onMeasurementsChange) return
    const { measurements: values, rulerHeight } = this.scene.overlay
    if (!values) {
      this.callbacks.onMeasurementsChange(null)
      return
    }
    const camera = this.camera.active
    camera.updateMatrixWorld()
    const project = (p: Vec2, h: number) => {
      const v = new THREE.Vector3(p.x, h, p.y).project(camera)
      return {
        x: ((v.x + 1) * this.resolution.x) / 2,
        y: ((1 - v.y) * this.resolution.y) / 2,
        behind: v.z > 1,
      }
    }
    const labels: MeasurementProjection['labels'] = []
    // Keep edit handles accessible even when a ruler is shorter than its label.
    const occupied: { pos: Vec2; halfWidth: number; halfHeight: number }[] = []
    const reserve = (pos: Vec2 | undefined, halfWidth: number, halfHeight: number) => {
      if (pos) occupied.push({ pos, halfWidth, halfHeight })
    }
    const doc = this.scene.overlay.wallPreview ?? this.scene.doc
    if (doc)
      for (const room of doc.floorplan.rooms) {
        reserve(project(polygonCentroid(getRoomPolygon(doc, room)), 6), 56, 11)
      }
    const wall = this.wallSelection
    if (wall && (wall.start || wall.angleDeg !== undefined)) {
      reserve(wall.label, values.walls.length === 1 ? 45 : 65, 14)
      if (wall.angleDeg === undefined && values.walls.length) {
        const wallIds = this.scene.overlay.previewEditableWallIds
        labels.push({
          key: `length-${wallIds.join(':')}`,
          pos: wall.label,
          value: wall.lengthCm,
          target: { kind: 'length', wallIds, primary: true },
        })
      }
    }
    reserve(wall?.heightHandle?.pos, 54, 14)
    reserve(wall?.start, 10, 10)
    reserve(wall?.end, 10, 10)
    for (const c of wall?.corners ?? []) reserve(c.pos, 9, 9)
    reserve(item?.handle?.pos, 48, 14)
    for (const h of item?.resizeHandles ?? []) reserve(h.pos, 6, 6)
    for (const r of this.scene.overlay.clearanceRulers) {
      if (r.targetKind !== 'wall')
        reserve(
          project({ x: (r.from.x + r.to.x) / 2, y: (r.from.y + r.to.y) / 2 }, rulerHeight),
          32,
          11,
        )
    }
    type Target = MeasurementProjection['labels'][number]['target']
    const add = (key: string, value: number, target: Target, points: Vec2[]) => {
      const halfWidth = target.kind === 'angle' ? 20 : 28
      // Try positions on the dimension line before offsetting a crowded label.
      for (const dy of [0, -22, 22, -44, 44, -66, 66, -88, 88]) {
        for (const p of points) {
          const x = Math.max(halfWidth, Math.min(this.resolution.x - halfWidth, p.x))
          const y = Math.max(12, Math.min(this.resolution.y - 12, p.y)) + dy
          if (
            y < 12 ||
            y > this.resolution.y - 12 ||
            occupied.some(
              (o) =>
                Math.abs(o.pos.x - x) < halfWidth + o.halfWidth &&
                Math.abs(o.pos.y - y) < 11 + o.halfHeight,
            )
          )
            continue
          const pos = { x, y }
          reserve(pos, halfWidth, 11)
          labels.push({ key, pos, value, target })
          return
        }
      }
    }
    const seen = new Set<string>()
    const addGap = (gap: RoomRuler, target: Target) => {
      const key =
        target.kind === 'wallGap' ? [target.wallId, gap.wallId].sort().join(':') : gap.wallId
      if (seen.has(key)) return
      seen.add(key)
      const a = project(gap.from, rulerHeight)
      const b = project(gap.to, rulerHeight)
      if (a.behind || b.behind) return
      const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
      const points = [0.5, 0.35, 0.65, 0.2, 0.8].map(at)
      // For very short clearances put the number past the outer tick,
      // leaving the footprint and its resize handles free for dragging.
      if (Math.abs(b.x - a.x) < 66 && Math.abs(b.y - a.y) < 34) {
        const n = project({ x: gap.to.x - gap.normal.x, y: gap.to.y - gap.normal.y }, rulerHeight)
        const dx = n.x - b.x
        const dy = n.y - b.y
        const scale = 1 / Math.max(Math.abs(dx) / 33, Math.abs(dy) / 16, 0.001)
        points.unshift({ x: b.x + dx * scale, y: b.y + dy * scale })
      }
      add(key, gap.distanceCm, target, points)
    }
    if (values.item)
      for (const gap of values.item.room?.rulers ?? []) {
        addGap(gap, { kind: 'itemGap', itemId: values.item.id, wallId: gap.wallId })
      }
    for (const wall of values.walls) {
      const { wallId } = wall
      const h =
        this.camera.mode === '2d' ? 0 : this.scene.walls.getWallDisplayHeight(wallId, wall.heightCm)
      if (values.walls.length > 1 && doc) {
        const p = project(wall.mid, h)
        const geom = getWallGeometry(doc, wallId)
        if (!p.behind && geom) {
          // Keep the middle of each segment available for dragging the selection.
          const a = project(geom.start, h)
          const b = project(geom.end, h)
          const dx = b.x - a.x
          const dy = b.y - a.y
          const length = Math.max(0.001, Math.hypot(dx, dy))
          const padding =
            this.camera.mode === '2d' ? geom.wall.thickness / (2 * this.camera.planCmPerPixel) : 6
          const offset = (16 + (17 * Math.abs(dy)) / length + padding) / length
          const positions = [1, -1].map((side) => ({
            x: p.x + side * dy * offset,
            y: p.y - side * dx * offset,
          }))
          add(
            `${wallId}-length`,
            wall.lengthCm,
            { kind: 'length', wallIds: [wallId], primary: false },
            positions,
          )
        }
      }
      for (const angle of wall.angles) {
        const { corner, bisector, angleDeg, otherId } = angle
        const p = project(corner, h)
        if (p.behind) continue
        const q = project({ x: corner.x + bisector.x, y: corner.y + bisector.y }, h)
        const dx = q.x - p.x
        const dy = q.y - p.y
        const scale = 40 / Math.max(0.001, Math.hypot(dx, dy))
        add(
          `${wallId}-angle-${otherId}`,
          angleDeg,
          { kind: 'angle', wallId, otherId, cornerId: corner.id },
          [{ x: p.x + dx * scale, y: p.y + dy * scale }],
        )
      }
      for (const side of wall.sides)
        for (const gap of side.opposite) {
          addGap(gap, { kind: 'wallGap', wallId, oppositeId: gap.wallId })
        }
    }
    this.callbacks.onMeasurementsChange({ values, labels })
  }

  emitItemSelection(): void {
    if (this.auditActive && this.camera.mode === '2d' && this.callbacks.onAuditFrame) {
      const previews = []
      for (const { item, original } of this.scene.items.entries.values()) {
        if (item !== original) previews.push(item)
      }
      this.callbacks.onAuditFrame({
        origin: this.camera.planOrigin,
        scale: 1 / this.camera.planCmPerPixel,
        previews,
      })
    }
    const selection = this.projectItem()
    this.emitMeasurements(selection)
    this.callbacks.onItemSelectionChange?.(selection)
  }

  private projectItem(): ItemSelectionProjection | null {
    const doc = this.scene.doc
    const selectedId = this.scene.overlay.selectedItemId
    if (!doc || !selectedId) {
      return null
    }
    const entry = this.scene.items.entries.get(selectedId)
    if (!entry || !entry.group.visible) {
      return null
    }
    const { item } = entry
    if (item.locked) {
      return null
    }

    const activeHandleId = this.scene.overlay.activeItemHandleId
    const resizeHandles = computeItemResizeHandles(
      item,
      this.camera.mode,
      this.camera.active,
      this.resolution,
      activeHandleId,
    ).map(({ id, kind, pos, label, active }) => ({ id, kind, pos, label, active }))

    let mode: 'elevation' | 'height' | undefined
    let handle: { pos: Vec2; valueCm: number } | undefined

    if (this.camera.mode === '3d' && item.placementType !== 'floor_mat') {
      let valueCm: number | undefined
      if (item.placementType === 'wall_mounted') {
        mode = 'elevation'
        valueCm = quantize(item.transform.z, 0.1)
      } else {
        const def = getCatalogItem(item.catalogId)
        if (def && def.constraints.maxHeight > def.constraints.minHeight) {
          mode = 'height'
          valueCm = quantize(item.dimensions.height, 0.1)
        }
      }
      if (mode && valueCm !== undefined) {
        this.camera.active.updateMatrixWorld()
        const topY = item.transform.z + item.dimensions.height
        const v = new THREE.Vector3(item.transform.x, topY, item.transform.y).project(
          this.camera.active,
        )
        if (v.z <= 1) {
          handle = {
            pos: {
              x: ((v.x + 1) * this.resolution.x) / 2,
              y: ((1 - v.y) * this.resolution.y) / 2,
            },
            valueCm,
          }
        } else {
          mode = undefined
        }
      }
    }

    if (!handle && resizeHandles.length === 0) {
      return null
    }

    return {
      itemId: item.id,
      ...(mode && handle ? { mode, handle } : {}),
      resizeHandles,
      dimensions: {
        width: quantize(item.dimensions.width, 0.1),
        depth: quantize(item.dimensions.depth, 0.1),
        height: quantize(item.dimensions.height, 0.1),
      },
      elevationCm: quantize(item.transform.z, 0.1),
      resizing: activeHandleId !== null,
      ...(activeHandleId ? { activeHandleId } : {}),
    }
  }
}
