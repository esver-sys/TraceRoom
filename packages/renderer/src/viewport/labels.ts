import { getCatalogItem } from '@traceroom/catalog'
import {
  type Vec2,
  dist,
  getCollinearChainGeometry,
  getRoomPolygon,
  getWallGeometry,
  polygonCentroid,
  polygonSignedArea,
  quantize,
} from '@traceroom/core'
import * as THREE from 'three'
import { normalizeWallAngleDeg } from '../plan-interaction.js'
import type { ViewportCamera } from './camera.js'
import { computeItemResizeHandles } from './item-handles.js'
import { computeOpeningResizeHandles } from './opening-handles.js'
import type { ViewportScene } from './scene.js'
import type { ClearanceLabelProjection, RoomLabelProjection, ViewportCallbacks } from './types.js'

export class ViewportLabels {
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

  emitWallSelection(): void {
    const doc = this.scene.overlay.wallPreview ?? this.scene.doc
    const wallIds = this.scene.overlay.editableWallIds
    if (!doc || wallIds.length === 0) {
      this.callbacks.onWallSelectionChange?.(null)
      return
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
    if (chain) {
      const fullIds = chain.wallIds.filter((id) => !this.scene.walls.isWallCutaway(id))
      const allCutaway = is3d && fullIds.length === 0
      const displayH = is3d
        ? allCutaway
          ? this.scene.walls.getWallDisplayHeight(chain.wallIds[0] ?? '', chain.maxHeight)
          : chain.maxHeight
        : 0
      const start = project(chain.start, displayH)
      const end = project(chain.end, displayH)
      if (is3d && start.behind && end.behind) {
        this.callbacks.onWallSelectionChange?.(null)
        return
      }

      let labelX: number
      let labelY: number
      let heightHandle: { pos: Vec2; heightCm: number } | undefined
      if (is3d) {
        const midPt = { x: (chain.start.x + chain.end.x) / 2, y: (chain.start.y + chain.end.y) / 2 }
        if (!allCutaway) {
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
        labelY = mid.y
      } else {
        const gap = 23 + chain.maxThickness / (2 * this.camera.planCmPerPixel)
        labelX = (start.x + end.x) / 2 - chain.frontNormal.x * gap
        labelY = (start.y + end.y) / 2 - chain.frontNormal.y * gap
      }

      this.callbacks.onWallSelectionChange?.({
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
      })
      return
    }

    // Arbitrary multi-selected non-collinear walls: project centroid badge and 3D shared height handle.
    const geoms = wallIds
      .map((id) => getWallGeometry(doc, id))
      .filter((g): g is NonNullable<typeof g> => g !== undefined)
    if (geoms.length === 0) {
      this.callbacks.onWallSelectionChange?.(null)
      return
    }
    const midPt = {
      x: geoms.reduce((s, g) => s + (g.start.x + g.end.x) / 2, 0) / geoms.length,
      y: geoms.reduce((s, g) => s + (g.start.y + g.end.y) / 2, 0) / geoms.length,
    }
    const totalLen = geoms.reduce((s, g) => s + g.length, 0)
    const maxH = Math.max(...geoms.map((g) => g.wall.height))
    const hasFull = geoms.some((g) => !this.scene.walls.isWallCutaway(g.wall.id))
    const displayH = is3d ? (hasFull ? maxH : 18) : 0
    const handleProj = is3d && hasFull ? project(midPt, displayH) : null
    const labelProj = project(midPt, is3d ? displayH + (handleProj ? 36 : 18) : 0)
    if (is3d && labelProj.behind) {
      this.callbacks.onWallSelectionChange?.(null)
      return
    }
    this.callbacks.onWallSelectionChange?.({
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
    })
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

  emitItemSelection(): void {
    const doc = this.scene.doc
    const selectedId = this.scene.overlay.selectedItemId
    if (!doc || !selectedId) {
      this.callbacks.onItemSelectionChange?.(null)
      return
    }
    const entry = this.scene.items.entries.get(selectedId)
    if (!entry || !entry.group.visible) {
      this.callbacks.onItemSelectionChange?.(null)
      return
    }
    const { item } = entry
    if (item.locked) {
      this.callbacks.onItemSelectionChange?.(null)
      return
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
      this.callbacks.onItemSelectionChange?.(null)
      return
    }

    this.callbacks.onItemSelectionChange?.({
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
    })
  }
}
