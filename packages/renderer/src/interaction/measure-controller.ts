import { type Vec2, dist, snapMeasurePoint } from '@traceroom/core'
import type { ViewportCamera } from '../viewport/camera.js'
import type { ViewportLabels } from '../viewport/labels.js'
import type { ViewportScene } from '../viewport/scene.js'

export class MeasureController {
  constructor(
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly labels: ViewportLabels,
  ) {}

  public updatePreview(pt: Vec2, shiftKey: boolean): void {
    const { overlay } = this.scene
    if (!this.scene.doc || overlay.tool !== 'measure') return
    const anchor = overlay.measureStart && !overlay.measureLocked ? overlay.measureStart : null
    const snapRadius = Math.max(8, Math.min(20, 12 * this.camera.planCmPerPixel))
    const snapped = snapMeasurePoint(this.scene.doc, pt, anchor, shiftKey, snapRadius)
    overlay.measureSnapPoint = snapped.snapped ? snapped.point : null
    overlay.measureSnapKind = snapped.snapKind
    if (anchor) {
      overlay.measureEnd = snapped.point
    }
    overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitMeasureProjection()
  }

  public handleClick(pt: Vec2, shiftKey: boolean): void {
    const { overlay } = this.scene
    if (!this.scene.doc || overlay.tool !== 'measure') return
    const anchor = overlay.measureStart && !overlay.measureLocked ? overlay.measureStart : null
    const snapRadius = Math.max(8, Math.min(20, 12 * this.camera.planCmPerPixel))
    const snapped = snapMeasurePoint(this.scene.doc, pt, anchor, shiftKey, snapRadius)
    overlay.measureSnapPoint = snapped.snapped ? snapped.point : null
    overlay.measureSnapKind = snapped.snapKind

    if (!overlay.measureStart || overlay.measureLocked) {
      overlay.measureStart = snapped.point
      overlay.measureEnd = snapped.point
      overlay.measureLocked = false
    } else if (dist(overlay.measureStart, snapped.point) >= 1) {
      overlay.measureEnd = snapped.point
      overlay.measureLocked = true
    } else {
      overlay.measureStart = null
      overlay.measureEnd = null
      overlay.measureLocked = false
    }
    overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitMeasureProjection()
  }
}
