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
import {
  nearestWall,
  pickOpening,
  snapDrawAngle,
  wallDragInputWithMeta,
} from '../plan-interaction.js'
import type { ViewportCamera } from './camera.js'
import type { ViewportLabels } from './labels.js'
import type { ViewportScene } from './scene.js'
import type { InteractionTool, OpeningPreview, ViewportCallbacks } from './types.js'

interface SnappedDrawPoint {
  point: Vec2
  closing: boolean
  onStructure: boolean
}

export class PlanEditor {
  private wallDrag: {
    geom: WallGeometry
    corner: WallGeometry['start'] | undefined
    origin: Vec2
    pointerId: number
    planeY: number
    input?: ModifyWallInput
  } | null = null
  private openingDrag: {
    opening: Opening
    geom: WallGeometry
    grabOffset: number
    pointerId: number
    planeY: number
  } | null = null
  private drawChainOrigin: Vec2 | null = null
  private drawChainSegments = 0
  private drawChainStartedOnStructure = false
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

  get draggingOpening() {
    return this.openingDrag !== null
  }

  get dragPlaneY() {
    return this.wallDrag?.planeY ?? this.openingDrag?.planeY ?? 0
  }

  get isDrawingChain() {
    return this.overlay.tool === 'draw_wall' && this.overlay.drawWallStart !== null
  }

  public setTool(tool: InteractionTool): void {
    this.cancelWallInteraction()
    this.cancelOpeningInteraction()
    this.clearDrawState()
    this.overlay.tool = tool
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.callbacks.onDrawPreviewChange?.(null)
    this.dom.style.cursor = tool === 'select' ? 'default' : 'crosshair'
  }

  private clearDrawState(): void {
    this.drawChainOrigin = null
    this.drawChainSegments = 0
    this.drawChainStartedOnStructure = false
    this.overlay.drawWallStart = null
    this.overlay.drawWallCurrent = null
    this.overlay.drawChainOrigin = null
    this.overlay.drawClosing = false
  }

  public finishDrawChain(): void {
    if (!this.overlay.drawWallStart && !this.drawChainOrigin) return
    this.clearDrawState()
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.callbacks.onDrawPreviewChange?.(null)
  }

  private snapDrawPoint(raw: Vec2, anchor: Vec2 | null, freeAngle: boolean): SnappedDrawPoint {
    if (
      this.drawChainOrigin &&
      this.drawChainSegments >= 2 &&
      dist(this.drawChainOrigin, raw) < 18
    ) {
      return { point: { ...this.drawChainOrigin }, closing: true, onStructure: true }
    }
    if (this.scene.doc) {
      for (const c of this.scene.doc.floorplan.corners) {
        if (Math.hypot(c.x - raw.x, c.y - raw.y) < 18) {
          const closing = Boolean(
            this.drawChainOrigin &&
              this.drawChainSegments >= 2 &&
              dist(this.drawChainOrigin, c) < 2,
          )
          return { point: { x: c.x, y: c.y }, closing, onStructure: true }
        }
      }
    }
    const angled = anchor
      ? snapDrawAngle(anchor, raw, freeAngle, 10)
      : { x: quantize(raw.x, 10), y: quantize(raw.y, 10) }
    // Newly edited walls need not lie on the 10 cm drawing grid.
    const hit = nearestWall(this.scene.walls.entries, raw, 3 * this.camera.planCmPerPixel)
    if (hit) {
      return {
        point: pointToSegmentDistance(angled, hit.geom.start, hit.geom.end).closest,
        closing: false,
        onStructure: true,
      }
    }
    return { point: angled, closing: false, onStructure: false }
  }

  drawPoint(pt: Vec2, freeAngle: boolean): void {
    if (!this.overlay.drawWallStart) {
      const { point, onStructure } = this.snapDrawPoint(pt, null, freeAngle)
      this.overlay.drawWallStart = point
      this.overlay.drawWallCurrent = point
      this.overlay.drawChainOrigin = point
      this.overlay.drawClosing = false
      this.drawChainOrigin = point
      this.drawChainSegments = 0
      this.drawChainStartedOnStructure = onStructure
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
      return
    }

    const start = this.overlay.drawWallStart
    const { point: snapped, closing, onStructure } = this.snapDrawPoint(pt, start, freeAngle)
    const len = dist(start, snapped)
    if (len < 20) {
      // Double-clicking the current vertex ends an open polyline cleanly; a short first click resets.
      this.finishDrawChain()
      return
    }

    const committed = this.callbacks.onAddWallCommit?.(start.x, start.y, snapped.x, snapped.y)
    if (committed === false) {
      this.finishDrawChain()
      return
    }

    this.drawChainSegments++
    const closesLoop =
      closing ||
      (this.drawChainOrigin !== null &&
        this.drawChainSegments >= 3 &&
        dist(snapped, this.drawChainOrigin) < 2)
    const closesBetweenWalls = this.drawChainStartedOnStructure && onStructure

    if (closesLoop || closesBetweenWalls) {
      this.finishDrawChain()
      return
    }

    this.overlay.drawWallStart = snapped
    this.overlay.drawWallCurrent = snapped
    this.overlay.drawClosing = false
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.callbacks.onDrawPreviewChange?.({
      start: snapped,
      end: snapped,
      lengthCm: 0,
      chained: true,
      closing: false,
    })
  }

  previewDraw(pt: Vec2, freeAngle: boolean): void {
    if (!this.overlay.drawWallStart) return
    const { point: snapped, closing } = this.snapDrawPoint(
      pt,
      this.overlay.drawWallStart,
      freeAngle,
    )
    this.overlay.drawWallCurrent = snapped
    this.overlay.drawClosing = closing
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.callbacks.onDrawPreviewChange?.({
      start: this.overlay.drawWallStart,
      end: snapped,
      lengthCm: quantize(dist(this.overlay.drawWallStart, snapped), 1),
      chained: this.drawChainSegments > 0,
      closing,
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
        this.wallDrag = { geom: selected, corner, origin: pt, pointerId, planeY: 0 }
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
      this.openingDrag = { ...hit, pointerId, planeY: 0 }
      this.callbacks.onSelectOpening?.(hit.opening.id)
      this.dom.style.cursor = 'grabbing'
      return true
    }
    return false
  }

  beginCornerDrag3D(
    geom: WallGeometry,
    corner: WallGeometry['start'],
    origin: Vec2,
    pointerId: number,
    planeY: number,
  ): void {
    this.wallDrag = { geom, corner, origin, pointerId, planeY }
    this.dom.style.cursor = 'grabbing'
  }

  beginOpeningDrag3D(
    opening: Opening,
    geom: WallGeometry,
    pt: Vec2,
    pointerId: number,
    planeY: number,
  ): void {
    const along = (pt.x - geom.start.x) * geom.tangent.x + (pt.y - geom.start.y) * geom.tangent.y
    this.openingDrag = {
      opening,
      geom,
      grabOffset: along - opening.offsetCm,
      pointerId,
      planeY,
    }
    this.dom.style.cursor = 'grabbing'
  }

  beginWall(pt: Vec2, pointerId: number): boolean {
    const geom = nearestWall(this.scene.walls.entries, pt, 4 * this.camera.planCmPerPixel)?.geom
    if (geom) {
      this.wallDrag = { geom, corner: undefined, origin: pt, pointerId, planeY: 0 }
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
    this.overlay.wallAngleDeg = undefined
    this.overlay.wallAngleSnapped = undefined
    this.dom.style.cursor = 'default'
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitRoomLabels()
  }

  moveWallPreview(pt: Vec2 | null, freeAngle = false): void {
    const drag = this.wallDrag
    if (!this.scene.doc || !drag || !pt) return
    const { origin, geom, corner } = drag
    const minMove = this.camera.mode === '2d' ? 3 * this.camera.planCmPerPixel : 3
    if (!drag.input && dist(origin, pt) < minMove) return
    const snapToleranceCm =
      this.camera.mode === '2d' ? Math.max(8, Math.min(20, 12 * this.camera.planCmPerPixel)) : 14
    const result = wallDragInputWithMeta(geom, origin, pt, corner, {
      walls: this.scene.walls.entries,
      freeAngle,
      snapToleranceCm,
    })
    drag.input = result.input
    this.overlay.wallAngleDeg = result.angleDeg
    this.overlay.wallAngleSnapped = result.snapped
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

  moveOpeningPreview(pt: Vec2 | null): void {
    if (!this.openingDrag || !pt) return
    this.previewOpening(pt)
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

  finishDrag(pt: Vec2 | null, freeAngle = false): void {
    if (this.wallDrag) {
      if (this.wallDrag.input) this.moveWallPreview(pt, freeAngle)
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
