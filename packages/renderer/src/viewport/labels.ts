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
      this.camera.mode === '2d' && doc && this.scene.overlay.selectedWallId
        ? getWallGeometry(doc, this.scene.overlay.selectedWallId)
        : undefined
    if (!g) {
      this.callbacks.onWallSelectionChange?.(null)
      return
    }
    this.camera.active.updateMatrixWorld()
    const project = (p: Vec2) => {
      const v = new THREE.Vector3(p.x, 0, p.y).project(this.camera.active)
      return { x: ((v.x + 1) * this.resolution.x) / 2, y: ((1 - v.y) * this.resolution.y) / 2 }
    }
    const start = project(g.start)
    const end = project(g.end)
    const gap = 23 + g.wall.thickness / (2 * this.camera.planCmPerPixel)
    this.callbacks.onWallSelectionChange?.({
      start,
      end,
      lengthCm: quantize(g.length),
      error: this.scene.overlay.wallError,
      label: {
        x: Math.max(
          40,
          Math.min(this.resolution.x - 40, (start.x + end.x) / 2 - g.frontNormal.x * gap),
        ),
        y: Math.max(
          16,
          Math.min(this.resolution.y - 16, (start.y + end.y) / 2 - g.frontNormal.y * gap),
        ),
      },
    })
  }
}
