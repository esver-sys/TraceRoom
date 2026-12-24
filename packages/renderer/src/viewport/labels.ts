import {
  type Vec2,
  getRoomPolygon,
  getWallGeometry,
  polygonCentroid,
  polygonSignedArea,
  quantize,
} from '@traceroom/core'
import * as THREE from 'three'
import type { ViewportCamera } from './camera.js'
import type { ViewportScene } from './scene.js'
import type { RoomLabelProjection, ViewportCallbacks } from './types.js'

export class ViewportLabels {
  constructor(
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly resolution: THREE.Vector2,
    private readonly callbacks: ViewportCallbacks,
  ) {}

  emitRoomLabels(): void {
    this.emitWallSelection()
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

  emitWallSelection(): void {
    const doc = this.scene.overlay.wallPreview ?? this.scene.doc
    const g =
      doc && this.scene.overlay.selectedWallId
        ? getWallGeometry(doc, this.scene.overlay.selectedWallId)
        : undefined
    if (!g) {
      this.callbacks.onWallSelectionChange?.(null)
      return
    }
    this.camera.active.updateMatrixWorld()
    const is3d = this.camera.mode === '3d'
    const y = is3d ? this.scene.walls.getWallDisplayHeight(g.wall.id, g.wall.height) : 0
    const project = (p: Vec2, height = y) => {
      const v = new THREE.Vector3(p.x, height, p.y).project(this.camera.active)
      return {
        x: ((v.x + 1) * this.resolution.x) / 2,
        y: ((1 - v.y) * this.resolution.y) / 2,
        behind: v.z > 1,
      }
    }
    const start = project(g.start)
    const end = project(g.end)
    if (is3d && start.behind && end.behind) {
      this.callbacks.onWallSelectionChange?.(null)
      return
    }

    let labelX: number
    let labelY: number
    if (is3d) {
      const mid = project({ x: (g.start.x + g.end.x) / 2, y: (g.start.y + g.end.y) / 2 }, y + 18)
      labelX = mid.x
      labelY = mid.y
    } else {
      const gap = 23 + g.wall.thickness / (2 * this.camera.planCmPerPixel)
      labelX = (start.x + end.x) / 2 - g.frontNormal.x * gap
      labelY = (start.y + end.y) / 2 - g.frontNormal.y * gap
    }

    this.callbacks.onWallSelectionChange?.({
      start: { x: start.x, y: start.y },
      end: { x: end.x, y: end.y },
      lengthCm: quantize(g.length),
      angleDeg: this.scene.overlay.wallAngleDeg,
      snapped: this.scene.overlay.wallAngleSnapped,
      error: this.scene.overlay.wallError,
      label: {
        x: Math.max(40, Math.min(this.resolution.x - 40, labelX)),
        y: Math.max(16, Math.min(this.resolution.y - 16, labelY)),
      },
    })
  }
}
