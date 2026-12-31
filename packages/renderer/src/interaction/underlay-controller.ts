import { type Vec2, dist, quantize } from '@traceroom/core'
import type { ViewportCamera } from '../viewport/camera.js'
import type { ViewportLabels } from '../viewport/labels.js'
import type { ViewportScene } from '../viewport/scene.js'
import type { ViewportCallbacks } from '../viewport/types.js'

interface UnderlayDragState {
  pointerId: number
  origin: Vec2
  initialOffsetX: number
  initialOffsetY: number
  currentOffsetX: number
  currentOffsetY: number
  moved: boolean
}

export class UnderlayController {
  private drag: UnderlayDragState | null = null

  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly labels: ViewportLabels,
    private readonly callbacks: ViewportCallbacks,
  ) {}

  public get isDragging(): boolean {
    return this.drag !== null
  }

  public handleCalibrationClick(pt: Vec2): void {
    const { overlay } = this.scene
    if (overlay.tool !== 'calibrate_underlay' || !this.scene.underlay.underlay) return
    const snapped = { x: quantize(pt.x, 0.1), y: quantize(pt.y, 0.1) }
    if (!overlay.calibrationStart || overlay.calibrationLocked) {
      overlay.calibrationStart = snapped
      overlay.calibrationEnd = snapped
      overlay.calibrationLocked = false
    } else if (dist(overlay.calibrationStart, snapped) >= 1) {
      overlay.calibrationEnd = snapped
      overlay.calibrationLocked = true
    } else {
      overlay.calibrationStart = null
      overlay.calibrationEnd = null
      overlay.calibrationLocked = false
    }
    overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitUnderlayCalibration()
  }

  public updateCalibrationPreview(pt: Vec2): void {
    const { overlay } = this.scene
    if (
      overlay.tool !== 'calibrate_underlay' ||
      !overlay.calibrationStart ||
      overlay.calibrationLocked
    ) {
      return
    }
    overlay.calibrationEnd = { x: quantize(pt.x, 0.1), y: quantize(pt.y, 0.1) }
    overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitUnderlayCalibration()
  }

  public clearCalibration(): void {
    const { overlay } = this.scene
    if (!overlay.calibrationStart && !overlay.calibrationEnd) return
    overlay.calibrationStart = null
    overlay.calibrationEnd = null
    overlay.calibrationLocked = false
    overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitUnderlayCalibration()
  }

  public beginDrag(pointerId: number, pt: Vec2): boolean {
    const underlay = this.scene.underlay.underlay
    if (!underlay || underlay.locked || !underlay.visible) return false
    this.drag = {
      pointerId,
      origin: pt,
      initialOffsetX: underlay.offsetX,
      initialOffsetY: underlay.offsetY,
      currentOffsetX: underlay.offsetX,
      currentOffsetY: underlay.offsetY,
      moved: false,
    }
    this.dom.style.cursor = 'grabbing'
    return true
  }

  public moveDrag(pointerId: number, pt: Vec2): boolean {
    if (!this.drag || this.drag.pointerId !== pointerId) return false
    const dx = pt.x - this.drag.origin.x
    const dy = pt.y - this.drag.origin.y
    if (!this.drag.moved && Math.hypot(dx, dy) < 0.5) return true
    this.drag.moved = true
    this.drag.currentOffsetX = quantize(this.drag.initialOffsetX + dx, 0.5)
    this.drag.currentOffsetY = quantize(this.drag.initialOffsetY + dy, 0.5)
    this.scene.underlay.previewOffset(this.drag.currentOffsetX, this.drag.currentOffsetY)
    return true
  }

  public finishDrag(pointerId: number): boolean {
    if (!this.drag || this.drag.pointerId !== pointerId) return false
    const state = this.drag
    this.drag = null
    this.dom.style.cursor = this.scene.overlay.tool === 'move_underlay' ? 'grab' : 'default'
    if (
      state.moved &&
      (state.currentOffsetX !== state.initialOffsetX ||
        state.currentOffsetY !== state.initialOffsetY)
    ) {
      this.callbacks.onUnderlayMoveCommit?.(state.currentOffsetX, state.currentOffsetY)
    } else {
      this.scene.underlay.restoreOffset()
    }
    return true
  }

  public cancel(): boolean {
    if (this.drag) {
      this.drag = null
      this.scene.underlay.restoreOffset()
      this.dom.style.cursor = this.scene.overlay.tool === 'move_underlay' ? 'grab' : 'default'
      return true
    }
    if (this.scene.overlay.calibrationStart) {
      this.clearCalibration()
      return true
    }
    return false
  }
}
