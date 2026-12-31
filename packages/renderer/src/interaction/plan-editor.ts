import { type Vec2, dist, getCollinearChainGeometry } from '@traceroom/core'
import { nearestWall, pickOpening, wallCornerHandles } from '../shared/plan-geometry.js'
import type { ViewportCamera } from '../viewport/camera.js'
import type { ViewportLabels } from '../viewport/labels.js'
import type { ViewportScene } from '../viewport/scene.js'
import {
  type InteractionTool,
  type ViewportCallbacks,
  isOpeningPlacementTool,
  isWallDrawTool,
} from '../viewport/types.js'
import { OpeningDrag } from './openings/drag.js'
import type { ViewportRaycaster } from './raycast.js'
import { WallDrag } from './walls/drag.js'
import { WallDrawing } from './walls/draw.js'

export class PlanEditor {
  readonly drawing: WallDrawing
  readonly walls: WallDrag
  readonly openings: OpeningDrag
  private readonly overlay

  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly callbacks: ViewportCallbacks,
    private readonly labels: ViewportLabels,
  ) {
    this.overlay = scene.overlay
    this.drawing = new WallDrawing(scene, camera, callbacks)
    this.walls = new WallDrag(dom, scene, camera, callbacks, labels)
    this.openings = new OpeningDrag(dom, scene, camera, callbacks, labels)
  }

  get activePointerId() {
    return this.walls.activePointerId ?? this.openings.activePointerId
  }

  updateDrag(e: PointerEvent, ray: ViewportRaycaster, phase: 'preview' | 'commit') {
    if (this.walls.draggingWall) this.walls.updateDrag(e, ray, phase)
    else this.openings.updateDrag(e, ray, phase)
  }

  public setTool(tool: InteractionTool): void {
    this.walls.clearLastWallClick()
    this.walls.cancelWallInteraction()
    this.openings.cancelOpeningInteraction()
    this.drawing.clearDrawState()
    this.clearMeasureState()
    this.overlay.calibrationStart = null
    this.overlay.calibrationEnd = null
    this.overlay.calibrationLocked = false
    this.overlay.itemPlacementPreview = null
    this.overlay.snapGuides = []
    this.overlay.clearanceRulers = []
    if (!isWallDrawTool(tool)) this.drawing.fixedLength = null
    this.overlay.tool = tool
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.callbacks.onDrawPreviewChange?.(null)
    this.callbacks.onItemPlacementPreviewChange?.(null)
    this.callbacks.onClearanceLabelsChange?.([])
    this.callbacks.onMeasureChange?.(null)
    this.callbacks.onUnderlayCalibrationChange?.(null)
    this.dom.style.cursor =
      tool === 'select' ? 'default' : tool === 'move_underlay' ? 'grab' : 'crosshair'
  }

  private clearMeasureState(): void {
    this.overlay.measureStart = null
    this.overlay.measureEnd = null
    this.overlay.measureLocked = false
    this.overlay.measureSnapPoint = null
    this.overlay.measureSnapKind = 'none'
  }

  public clearMeasurement(): void {
    if (!this.overlay.measureStart && !this.overlay.measureSnapPoint) return
    this.clearMeasureState()
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitMeasureProjection()
  }

  beginEdit(pt: Vec2, pointerId: number, toggle = false): boolean {
    if (isOpeningPlacementTool(this.overlay.tool)) {
      const result = this.openings.previewOpening(pt)
      if (result?.opening.wallId && !result.error) {
        this.callbacks.onAddOpeningCommit?.({
          catalogId: this.overlay.tool.catalogId,
          wallId: result.opening.wallId,
          offsetCm: result.opening.offsetCm,
        })
      }
      return true
    }
    const chain =
      this.scene.doc && this.overlay.editableWallIds.length > 0
        ? getCollinearChainGeometry(this.scene.doc, this.overlay.editableWallIds)
        : undefined
    if (this.scene.doc && this.overlay.editableWallIds.length) {
      const handles = wallCornerHandles(
        this.scene.doc,
        this.overlay.editableWallIds,
        chain,
        () => 0,
      )
      const hit = handles.sort((a, b) => dist(a.corner, pt) - dist(b.corner, pt))[0]
      if (hit && dist(hit.corner, pt) <= 11 * this.camera.planCmPerPixel) {
        this.walls.beginCornerDrag(hit.geom, hit.corner, pt, pointerId, 0)
        return true
      }
    }
    const hit = pickOpening(
      this.scene.walls.entries,
      this.scene.doc?.openings ?? [],
      pt,
      this.camera.planCmPerPixel,
    )
    if (hit) {
      this.walls.clearLastWallClick()
      if (toggle) {
        this.callbacks.onSelectOpening?.(hit.opening.id, true)
        return true
      }
      this.openings.beginSlide(hit.opening, hit.geom, pt, pointerId, 0)
      this.callbacks.onSelectOpening?.(hit.opening.id)
      return true
    }
    return false
  }

  hover(pt: Vec2): void {
    if (this.openings.activePointerId !== undefined || isOpeningPlacementTool(this.overlay.tool))
      this.openings.previewOpening(pt)
    else
      this.dom.style.cursor =
        pickOpening(
          this.scene.walls.entries,
          this.scene.doc?.openings ?? [],
          pt,
          this.camera.planCmPerPixel,
        ) || nearestWall(this.scene.walls.entries, pt, 4 * this.camera.planCmPerPixel)?.geom
          ? 'grab'
          : 'default'
  }
}
