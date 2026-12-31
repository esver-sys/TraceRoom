import {
  type Vec2,
  dist,
  includedAngleDeg,
  pointToSegmentDistance,
  quantize,
  radToDeg,
} from '@traceroom/core'
import { nearestWall, snapDrawAngle } from '../../shared/plan-geometry.js'
import type { ViewportCamera } from '../../viewport/camera.js'
import type { ViewportScene } from '../../viewport/scene.js'
import { type ViewportCallbacks, isWallDrawTool } from '../../viewport/types.js'

interface SnappedDrawPoint {
  point: Vec2
  closing: boolean
  onStructure: boolean
}

export class WallDrawing {
  private readonly overlay
  constructor(
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly callbacks: ViewportCallbacks,
  ) {
    this.overlay = scene.overlay
  }
  fixedLength: number | null = null
  private previousStart: Vec2 | null = null
  private lastDrawPointer: { pt: Vec2; freeAngle: boolean } | null = null
  private drawChainOrigin: Vec2 | null = null
  private drawChainSegments = 0
  private drawChainStartedOnStructure = false
  get isDrawingChain() {
    return isWallDrawTool(this.overlay.tool) && this.overlay.drawWallStart !== null
  }

  clearDrawState(): void {
    this.lastDrawPointer = null
    this.previousStart = null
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

  setDrawLength(lengthCm: number | null): void {
    if (
      lengthCm !== null &&
      (!Number.isFinite(lengthCm) || lengthCm < 10 || quantize(lengthCm) !== lengthCm)
    )
      throw new Error('预定长度至少 10 cm，保留一位小数')
    this.fixedLength = lengthCm
    if (this.lastDrawPointer)
      this.previewDraw(this.lastDrawPointer.pt, this.lastDrawPointer.freeAngle)
  }

  private snapDrawPoint(raw: Vec2, anchor: Vec2 | null, freeAngle: boolean): SnappedDrawPoint {
    if (!anchor || this.fixedLength === null) return this.snapFreePoint(raw, anchor, freeAngle)
    const dx = raw.x - anchor.x
    const dy = raw.y - anchor.y
    if (Math.hypot(dx, dy) < 2) return { point: anchor, closing: false, onStructure: true }
    const angle = Math.atan2(dy, dx)
    const nearest = (Math.round(angle / (Math.PI / 4)) * Math.PI) / 4
    const theta = !freeAngle && Math.abs(radToDeg(nearest - angle)) <= 9 ? nearest : angle
    const target = {
      x: anchor.x + Math.cos(theta) * this.fixedLength,
      y: anchor.y + Math.sin(theta) * this.fixedLength,
    }
    // Choose the nearest tenth-centimetre grid point whose displayed
    // length matches the preset, including diagonal walls.
    const point = { x: quantize(target.x), y: quantize(target.y) }
    if (quantize(dist(anchor, point)) !== this.fixedLength || dist(anchor, point) < 10) {
      const candidates = [
        { x: point.x + 0.1, y: point.y },
        { x: point.x - 0.1, y: point.y },
        { x: point.x, y: point.y + 0.1 },
        { x: point.x, y: point.y - 0.1 },
      ]
      const match = candidates
        .filter((p) => quantize(dist(anchor, p)) === this.fixedLength && dist(anchor, p) >= 10)
        .sort((a, b) => dist(a, target) - dist(b, target))[0]
      if (match) {
        point.x = quantize(match.x)
        point.y = quantize(match.y)
      }
    }
    const closing =
      !!this.drawChainOrigin &&
      this.drawChainSegments >= 2 &&
      dist(point, this.drawChainOrigin) < 0.05
    const onStructure = this.scene.walls.entries.some(
      ({ geom }) => pointToSegmentDistance(point, geom.start, geom.end).distance < 1.5,
    )
    return { point, closing, onStructure }
  }

  private snapFreePoint(raw: Vec2, anchor: Vec2 | null, freeAngle: boolean): SnappedDrawPoint {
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
    const hit = nearestWall(
      this.scene.walls.entries,
      raw,
      Math.min(10, 6 * this.camera.planCmPerPixel),
    )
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
      if (this.fixedLength !== null) {
        point.x = quantize(point.x)
        point.y = quantize(point.y)
      }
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
    if (len < (this.fixedLength === null ? 20 : 10)) {
      // Double-clicking the current vertex ends an open polyline cleanly; a short first click resets.
      this.finishDrawChain()
      return
    }

    const committed =
      this.overlay.tool === 'draw_divider'
        ? this.callbacks.onAddWallCommit?.(
            start.x,
            start.y,
            snapped.x,
            snapped.y,
            this.fixedLength !== null,
            'divider',
          )
        : this.fixedLength === null
          ? this.callbacks.onAddWallCommit?.(start.x, start.y, snapped.x, snapped.y)
          : this.callbacks.onAddWallCommit?.(start.x, start.y, snapped.x, snapped.y, true)
    if (committed === false) {
      this.finishDrawChain()
      return
    }

    this.previousStart = start
    this.lastDrawPointer = null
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
    this.lastDrawPointer = { pt, freeAngle }
    const { point: snapped, closing } = this.snapDrawPoint(
      pt,
      this.overlay.drawWallStart,
      freeAngle,
    )
    this.overlay.drawWallCurrent = snapped
    this.overlay.drawClosing = closing
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    const a = this.previousStart
    const b = this.overlay.drawWallStart
    const angleDeg =
      a && dist(b, snapped) > 0
        ? includedAngleDeg(
            { x: a.x - b.x, y: a.y - b.y },
            { x: snapped.x - b.x, y: snapped.y - b.y },
          )
        : undefined
    this.callbacks.onDrawPreviewChange?.({
      angleDeg,
      start: this.overlay.drawWallStart,
      end: snapped,
      lengthCm: quantize(
        dist(this.overlay.drawWallStart, snapped),
        this.fixedLength === null ? 1 : 0.1,
      ),
      chained: this.drawChainSegments > 0,
      closing,
    })
  }

  // Opening tools, selected handles and openings have priority over furniture.
}
