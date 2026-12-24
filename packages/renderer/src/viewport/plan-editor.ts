import {
  type Vec2,
  type WallGeometry,
  createOpeningDraft,
  dist,
  pointToSegmentDistance,
  previewWallEdit,
  quantize,
  resolveOpening,
} from '@traceroom/core'
import type { ModifyWallInput, Opening } from '@traceroom/schema'
import { nearestWall, pickOpening, wallDragInput } from '../plan-interaction.js'
import type { ViewportCamera } from './camera.js'
import type { ViewportLabels } from './labels.js'
import type { ViewportScene } from './scene.js'
import type { InteractionTool, OpeningPreview, ViewportCallbacks } from './types.js'

export class PlanEditor {
  private wallDrag: {
    geom: WallGeometry
    corner: WallGeometry['start'] | undefined
    origin: Vec2
    pointerId: number
    input?: ModifyWallInput
  } | null = null
  private openingDrag: {
    opening: Opening
    geom: WallGeometry
    grabOffset: number
    pointerId: number
  } | null = null
  private readonly overlay

  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly callbacks: ViewportCallbacks,
    private readonly labels: ViewportLabels,
  ) {
    this.overlay = scene.overlay
  }

  get activePointerId() {
    return this.wallDrag?.pointerId ?? this.openingDrag?.pointerId
  }

  get draggingWall() {
    return this.wallDrag !== null
  }

  public setTool(tool: InteractionTool): void {
    this.cancelWallInteraction()
    this.cancelOpeningInteraction()
    this.overlay.tool = tool
    this.overlay.drawWallStart = null
    this.overlay.drawWallCurrent = null
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.callbacks.onDrawPreviewChange?.(null)
    this.dom.style.cursor = tool === 'select' ? 'default' : 'crosshair'
  }

  private snapDrawPoint(raw: Vec2, anchor: Vec2 | null, freeAngle: boolean): Vec2 {
    if (this.scene.doc) {
      for (const c of this.scene.doc.floorplan.corners) {
        if (Math.hypot(c.x - raw.x, c.y - raw.y) < 18) {
          return { x: c.x, y: c.y }
        }
      }
    }
    let sx = quantize(raw.x, 10)
    let sy = quantize(raw.y, 10)
    if (anchor && !freeAngle) {
      const dx = sx - anchor.x
      const dy = sy - anchor.y
      if (Math.abs(dx) > Math.abs(dy) * 2.2) {
        sy = anchor.y
      } else if (Math.abs(dy) > Math.abs(dx) * 2.2) {
        sx = anchor.x
      }
    }
    // Newly edited walls need not lie on the 10 cm drawing grid.
    const hit = nearestWall(this.scene.walls.entries, raw, 3 * this.camera.planCmPerPixel)
    if (hit) return pointToSegmentDistance({ x: sx, y: sy }, hit.geom.start, hit.geom.end).closest
    return { x: sx, y: sy }
  }

  drawPoint(pt: Vec2, freeAngle: boolean): void {
    const snapped = this.snapDrawPoint(pt, this.overlay.drawWallStart, freeAngle)
    if (!this.overlay.drawWallStart) {
      this.overlay.drawWallStart = snapped
      this.overlay.drawWallCurrent = snapped
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
    } else {
      const len = Math.hypot(
        snapped.x - this.overlay.drawWallStart.x,
        snapped.y - this.overlay.drawWallStart.y,
      )
      if (len >= 20) {
        this.callbacks.onAddWallCommit?.(
          this.overlay.drawWallStart.x,
          this.overlay.drawWallStart.y,
          snapped.x,
          snapped.y,
        )
      }
      this.overlay.drawWallStart = null
      this.overlay.drawWallCurrent = null
      this.callbacks.onDrawPreviewChange?.(null)
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
    }
  }

  previewDraw(pt: Vec2, freeAngle: boolean): void {
    if (!this.overlay.drawWallStart) return
    const snapped = this.snapDrawPoint(pt, this.overlay.drawWallStart, freeAngle)
    this.overlay.drawWallCurrent = snapped
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.callbacks.onDrawPreviewChange?.({
      start: this.overlay.drawWallStart,
      end: snapped,
      lengthCm: quantize(
        Math.hypot(
          snapped.x - this.overlay.drawWallStart.x,
          snapped.y - this.overlay.drawWallStart.y,
        ),
        1,
      ),
    })
  }

  // Opening tools, selected handles and openings have priority over furniture.
  beginEdit(pt: Vec2, pointerId: number): boolean {
    if (typeof this.overlay.tool === 'object') {
      const result = this.previewOpening(pt)
      if (result?.opening.wallId && !result.error) {
        this.callbacks.onAddOpeningCommit?.({
          catalogId: this.overlay.tool.catalogId,
          wallId: result.opening.wallId,
          offsetCm: result.opening.offsetCm,
        })
      }
      return true
    }
    const selected = this.scene.walls.entries.find(
      (w) => w.wallId === this.overlay.selectedWallId,
    )?.geom
    if (selected) {
      const corner = [selected.start, selected.end].find(
        (c) => dist(c, pt) <= 11 * this.camera.planCmPerPixel,
      )
      if (corner) {
        this.wallDrag = { geom: selected, corner, origin: pt, pointerId }
        this.dom.style.cursor = 'grabbing'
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
      this.openingDrag = { ...hit, pointerId }
      this.callbacks.onSelectOpening?.(hit.opening.id)
      this.dom.style.cursor = 'grabbing'
      return true
    }
    return false
  }

  beginWall(pt: Vec2, pointerId: number): boolean {
    const geom = nearestWall(this.scene.walls.entries, pt, 4 * this.camera.planCmPerPixel)?.geom
    if (geom) {
      this.wallDrag = { geom, corner: undefined, origin: pt, pointerId }
      this.callbacks.onSelectWall?.(geom.wall.id)
      this.dom.style.cursor = 'grabbing'
      return true
    }
    return false
  }

  hover(pt: Vec2): void {
    if (this.openingDrag || typeof this.overlay.tool === 'object') this.previewOpening(pt)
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

  public cancelWallInteraction(): void {
    if (!this.wallDrag) return
    this.wallDrag = null
    this.overlay.wallPreview = null
    this.overlay.wallError = null
    this.dom.style.cursor = 'default'
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitRoomLabels()
  }

  moveWallPreview(pt: Vec2 | null): void {
    const drag = this.wallDrag
    if (!this.scene.doc || !drag || !pt) return
    const { origin, geom, corner } = drag
    if (!drag.input && dist(origin, pt) < 3 * this.camera.planCmPerPixel) return
    drag.input = wallDragInput(geom, origin, pt, corner)
    try {
      this.overlay.wallPreview = previewWallEdit(this.scene.doc, drag.input)
      this.overlay.wallError = null
    } catch (error) {
      this.overlay.wallPreview = null
      this.overlay.wallError = error instanceof Error ? error.message : '无法调整墙体'
    }
    this.dom.style.cursor = this.overlay.wallError ? 'not-allowed' : 'grabbing'
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitRoomLabels()
  }

  public cancelOpeningInteraction(): void {
    this.openingDrag = null
    if (this.overlay.openingPreview) {
      this.overlay.openingPreview = null
      this.callbacks.onOpeningPreviewChange?.(null)
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
    }
    this.dom.style.cursor = this.overlay.tool === 'select' ? 'default' : 'crosshair'
  }

  private previewOpening(point: Vec2): OpeningPreview | null {
    if (!this.scene.doc) return null
    const drag = this.openingDrag
    let draft: Opening
    if (drag) {
      const { geom, grabOffset } = drag
      const along =
        (point.x - geom.start.x) * geom.tangent.x + (point.y - geom.start.y) * geom.tangent.y
      draft = { ...drag.opening, offsetCm: along - grabOffset }
    } else if (typeof this.overlay.tool === 'object') {
      const hit = nearestWall(
        this.scene.walls.entries,
        point,
        14 * this.camera.planCmPerPixel,
        this.overlay.tool.wallId,
      )
      draft = createOpeningDraft({
        catalogId: this.overlay.tool.catalogId,
        wallId: hit?.geom.wall.id ?? '',
        offsetCm: hit?.offsetCm ?? 0,
      })
    } else return null

    const preview = draft.wallId
      ? resolveOpening(this.scene.doc, draft, true, this.scene.walls.trims)
      : { opening: draft, error: null, cursor: point }
    if (!this.overlay.updateOpening(preview, this.scene.doc, this.camera.mode)) return preview
    this.callbacks.onOpeningPreviewChange?.(preview)
    this.dom.style.cursor = preview.error ? 'not-allowed' : drag ? 'grabbing' : 'crosshair'
    return preview
  }

  finishDrag(pt: Vec2 | null): void {
    if (this.wallDrag) {
      if (this.wallDrag.input) this.moveWallPreview(pt)
      const input = this.wallDrag.input
      const valid = this.overlay.wallPreview && !this.overlay.wallError
      this.cancelWallInteraction()
      if (valid && input) this.callbacks.onWallEditCommit?.(input)
      return
    }

    if (this.openingDrag) {
      const original = this.openingDrag.opening
      const result = pt && this.overlay.openingPreview ? this.previewOpening(pt) : null
      this.cancelOpeningInteraction()
      if (result && !result.error && result.opening.offsetCm !== original.offsetCm) {
        this.callbacks.onMoveOpeningCommit?.(original.id, result.opening.offsetCm)
      }
    }
  }
}
