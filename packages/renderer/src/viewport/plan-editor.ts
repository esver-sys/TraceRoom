import { getCatalogItem } from '@traceroom/catalog'
import {
  type CollinearWallChain,
  type Vec2,
  type WallGeometry,
  createOpeningDraft,
  dist,
  getCollinearChainGeometry,
  includedAngleDeg,
  isWallDivider,
  pointToSegmentDistance,
  previewWallEditResult,
  previewWallGroupEditResult,
  quantize,
  radToDeg,
  resolveOpening,
} from '@traceroom/core'
import type {
  ModifyOpeningInput,
  ModifyWallGroupInput,
  ModifyWallInput,
  Opening,
} from '@traceroom/schema'
import {
  nearestWall,
  pickOpening,
  snapDrawAngle,
  snapWallEnd,
  wallCornerHandles,
  wallDragInputWithMeta,
} from '../plan-interaction.js'
import type { ViewportCamera } from './camera.js'
import type { ViewportLabels } from './labels.js'
import type { ViewportScene } from './scene.js'
import {
  type InteractionTool,
  type OpeningPreview,
  type ViewportCallbacks,
  isOpeningPlacementTool,
  isWallDrawTool,
} from './types.js'

interface SnappedDrawPoint {
  point: Vec2
  closing: boolean
  onStructure: boolean
}

type WallDragState =
  | {
      mode: 'plan'
      geom: WallGeometry
      corner: WallGeometry['start'] | undefined
      origin: Vec2
      pointerId: number
      planeY: number
      selectChainOnClick?: boolean
      input?: ModifyWallInput
    }
  | {
      mode: 'group_shift'
      wallIds: string[]
      chain: CollinearWallChain | undefined
      isolated: WallGeometry | undefined
      origin: Vec2
      pointerId: number
      planeY: number
      narrowToWallId: string
      selectChainOnClick: boolean
      input?: ModifyWallGroupInput
    }
  | {
      mode: 'height'
      wallIds: string[]
      anchor: { x: number; y: number; z: number }
      originY: number
      originalHeight: number
      pointerId: number
      input?: ModifyWallGroupInput
    }

type OpeningDragState =
  | {
      mode: 'slide'
      opening: Opening
      geom: WallGeometry
      grabOffset: number
      pointerId: number
      planeY: number
    }
  | {
      mode: 'wall_plane'
      opening: Opening
      geom: WallGeometry
      grabOffset: number
      grabY: number
      pointerId: number
    }
  | {
      mode: 'height'
      opening: Opening
      geom: WallGeometry
      anchor: { x: number; y: number; z: number }
      originY: number
      pointerId: number
    }
  | {
      mode: 'bottom'
      opening: Opening
      geom: WallGeometry
      anchor: { x: number; y: number; z: number }
      originY: number
      pointerId: number
    }
  | {
      mode: 'width'
      opening: Opening
      geom: WallGeometry
      side: 'start' | 'end'
      originAlong: number
      planeY: number
      useWallPlane: boolean
      cursor: string
      pointerId: number
    }

export class PlanEditor {
  private wallDrag: WallDragState | null = null
  private openingDrag: OpeningDragState | null = null
  private fixedLength: number | null = null
  private previousStart: Vec2 | null = null
  private lastDrawPointer: { pt: Vec2; freeAngle: boolean } | null = null
  private drawChainOrigin: Vec2 | null = null
  private drawChainSegments = 0
  private drawChainStartedOnStructure = false
  private lastWallClick: { id: string; time: number; x: number; y: number } | null = null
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

  get draggingWallHeight() {
    return this.wallDrag?.mode === 'height'
  }

  get wallHeightAnchor() {
    return this.wallDrag?.mode === 'height' ? this.wallDrag.anchor : null
  }

  get draggingOpening() {
    return this.openingDrag !== null
  }

  get openingDragMode() {
    return this.openingDrag?.mode ?? null
  }

  get openingDragGeom() {
    return this.openingDrag?.geom ?? null
  }

  get openingHeightAnchor() {
    if (this.openingDrag?.mode === 'height' || this.openingDrag?.mode === 'bottom') {
      return this.openingDrag.anchor
    }
    return null
  }

  get openingWidthUseWallPlane() {
    return this.openingDrag?.mode === 'width' ? this.openingDrag.useWallPlane : false
  }

  get dragPlaneY() {
    if (this.wallDrag?.mode === 'plan' || this.wallDrag?.mode === 'group_shift')
      return this.wallDrag.planeY
    if (this.openingDrag?.mode === 'slide' || this.openingDrag?.mode === 'width') {
      return this.openingDrag.planeY
    }
    return 0
  }

  get isDrawingChain() {
    return isWallDrawTool(this.overlay.tool) && this.overlay.drawWallStart !== null
  }

  public setTool(tool: InteractionTool): void {
    this.lastWallClick = null
    this.cancelWallInteraction()
    this.cancelOpeningInteraction()
    this.clearDrawState()
    this.clearMeasureState()
    this.overlay.calibrationStart = null
    this.overlay.calibrationEnd = null
    this.overlay.calibrationLocked = false
    this.overlay.itemPlacementPreview = null
    this.overlay.snapGuides = []
    this.overlay.clearanceRulers = []
    if (!isWallDrawTool(tool)) this.fixedLength = null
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

  public clearLastWallClick(): void {
    this.lastWallClick = null
  }

  private clearDrawState(): void {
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
  beginEdit(pt: Vec2, pointerId: number, toggle = false): boolean {
    if (isOpeningPlacementTool(this.overlay.tool)) {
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
        this.beginCornerDrag(hit.geom, hit.corner, pt, pointerId, 0)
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
      this.lastWallClick = null
      if (toggle) {
        this.callbacks.onSelectOpening?.(hit.opening.id, true)
        return true
      }
      this.openingDrag = { mode: 'slide', ...hit, pointerId, planeY: 0 }
      this.callbacks.onSelectOpening?.(hit.opening.id)
      this.dom.style.cursor = 'grabbing'
      return true
    }
    return false
  }

  beginCornerDrag(
    geom: WallGeometry,
    corner: WallGeometry['start'],
    origin: Vec2,
    pointerId: number,
    planeY: number,
  ): void {
    this.lastWallClick = null
    this.wallDrag = { mode: 'plan', geom, corner, origin, pointerId, planeY }
    this.dom.style.cursor = 'grabbing'
  }

  beginWallHeightDrag3D(
    wallIds: readonly string[],
    anchor: { x: number; y: number; z: number },
    originY: number,
    originalHeight: number,
    pointerId: number,
  ): void {
    this.wallDrag = {
      mode: 'height',
      wallIds: [...wallIds],
      anchor,
      originY,
      originalHeight,
      pointerId,
    }
    this.dom.style.cursor = 'ns-resize'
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
      mode: 'slide',
      opening,
      geom,
      grabOffset: along - opening.offsetCm,
      pointerId,
      planeY,
    }
    this.dom.style.cursor = 'grabbing'
  }

  beginOpeningWallPlaneDrag3D(
    opening: Opening,
    geom: WallGeometry,
    hit: { along: number; y: number },
    pointerId: number,
  ): void {
    this.openingDrag = {
      mode: 'wall_plane',
      opening,
      geom,
      grabOffset: hit.along - opening.offsetCm,
      grabY: hit.y,
      pointerId,
    }
    this.dom.style.cursor = 'grabbing'
  }

  beginOpeningHeightDrag3D(
    opening: Opening,
    geom: WallGeometry,
    anchor: { x: number; y: number; z: number },
    originY: number,
    pointerId: number,
  ): void {
    this.openingDrag = {
      mode: 'height',
      opening,
      geom,
      anchor,
      originY,
      pointerId,
    }
    this.overlay.activeOpeningHandleId = 'height'
    this.dom.style.cursor = 'ns-resize'
    this.labels.emitOpeningSelection()
  }

  beginOpeningBottomDrag3D(
    opening: Opening,
    geom: WallGeometry,
    anchor: { x: number; y: number; z: number },
    originY: number,
    pointerId: number,
  ): void {
    this.openingDrag = {
      mode: 'bottom',
      opening,
      geom,
      anchor,
      originY,
      pointerId,
    }
    this.overlay.activeOpeningHandleId = 'bottom'
    this.dom.style.cursor = 'ns-resize'
    this.labels.emitOpeningSelection()
  }

  beginOpeningWidthDrag(
    opening: Opening,
    geom: WallGeometry,
    side: 'start' | 'end',
    originAlong: number,
    planeY: number,
    useWallPlane: boolean,
    cursor: string,
    pointerId: number,
  ): void {
    this.lastWallClick = null
    this.openingDrag = {
      mode: 'width',
      opening,
      geom,
      side,
      originAlong,
      planeY,
      useWallPlane,
      cursor,
      pointerId,
    }
    this.overlay.activeOpeningHandleId = side
    this.dom.style.cursor = cursor
    this.labels.emitOpeningSelection()
  }

  beginWall(pt: Vec2, pointerId: number, shiftKey = false): boolean {
    const geom = nearestWall(this.scene.walls.entries, pt, 4 * this.camera.planCmPerPixel)?.geom
    if (!geom) return false

    const wallId = geom.wall.id
    if (shiftKey) {
      this.lastWallClick = null
      this.callbacks.onSelectWall?.(wallId, { toggle: true })
      return true
    }

    const now = Date.now()
    const prev = this.lastWallClick
    // A second press can still become a drag, especially after selecting a chain in the inspector.
    const selectChainOnClick = prev?.id === wallId && now - prev.time <= 320 && dist(prev, pt) <= 12
    this.lastWallClick = selectChainOnClick ? null : { id: wallId, time: now, x: pt.x, y: pt.y }

    this.beginWallDrag(geom, pt, pointerId, 0, selectChainOnClick)
    return true
  }

  beginWallDrag(
    geom: WallGeometry,
    pt: Vec2,
    pointerId: number,
    planeY: number,
    selectChainOnClick = false,
  ): void {
    const wallId = geom.wall.id
    const ids = this.overlay.editableWallIds
    const selected = ids.includes(wallId)
    const multi = ids.length > 1 && selected
    // A freestanding wall has no shared endpoint to constrain its movement.
    // Translate both ends together, just as for an arbitrary group of walls.
    const isolated = !this.scene.walls.entries.some(
      ({ geom: other }) =>
        other.wall.id !== wallId &&
        [other.start.id, other.end.id].some((id) => id === geom.start.id || id === geom.end.id),
    )
    if (!selectChainOnClick && !selected) this.callbacks.onSelectWall?.(wallId)
    if (multi || isolated) {
      const chain =
        multi && this.scene.doc ? getCollinearChainGeometry(this.scene.doc, ids) : undefined
      this.wallDrag = {
        mode: 'group_shift',
        wallIds: multi ? [...(chain?.wallIds ?? ids)] : [wallId],
        chain,
        isolated: multi ? undefined : geom,
        origin: pt,
        pointerId,
        planeY,
        narrowToWallId: wallId,
        selectChainOnClick,
      }
      this.dom.style.cursor = 'grabbing'
      return
    }

    this.wallDrag = {
      mode: 'plan',
      geom,
      corner: undefined,
      origin: pt,
      pointerId,
      planeY,
      selectChainOnClick,
    }
    this.dom.style.cursor = 'grabbing'
  }

  hover(pt: Vec2): void {
    if (this.openingDrag || isOpeningPlacementTool(this.overlay.tool)) this.previewOpening(pt)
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
    this.lastWallClick = null
    this.wallDrag = null
    this.overlay.wallPreview = null
    this.overlay.previewWallIds = null
    this.overlay.wallError = null
    this.overlay.wallShiftCm = undefined
    this.overlay.translation = undefined
    this.overlay.wallAngleDeg = undefined
    this.overlay.wallAngleSnapped = undefined
    this.dom.style.cursor = 'default'
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitRoomLabels()
  }

  moveWallPreview(pt: Vec2 | null, freeAngle = false): void {
    const drag = this.wallDrag
    if (!this.scene.doc || !drag || !pt) return
    if (drag.mode === 'group_shift') {
      const minMove = this.camera.mode === '2d' ? 3 * this.camera.planCmPerPixel : 3
      if (!drag.input && dist(drag.origin, pt) < minMove) return
      const dx = pt.x - drag.origin.x
      const dy = pt.y - drag.origin.y
      const normal = drag.chain?.frontNormal
      if (normal && Math.abs(dx * normal.y - dy * normal.x) < minMove) {
        const shiftCm = quantize(dx * normal.x + dy * normal.y, 0.5)
        drag.input = { wallIds: drag.wallIds, shiftCm }
      } else {
        let translation = { x: quantize(dx, 0.5), y: quantize(dy, 0.5) }
        if (drag.isolated && !freeAngle) {
          const g = drag.isolated
          const margin =
            this.camera.mode === '2d' ? Math.min(10, 6 * this.camera.planCmPerPixel) : 7
          let best = Number.POSITIVE_INFINITY
          // Apply a single correction to both ends to preserve the wall length.
          for (const c of [g.start, g.end]) {
            const p = { x: c.x + dx, y: c.y + dy }
            const hit = snapWallEnd(this.scene.walls.entries, g, c, p, margin)
            if (hit && dist(hit, p) < best) {
              best = dist(hit, p)
              translation = { x: quantize(hit.x - c.x), y: quantize(hit.y - c.y) }
            }
          }
        }
        drag.input = { wallIds: drag.wallIds, translation }
      }
      this.overlay.wallShiftCm = drag.input.shiftCm
      this.overlay.translation = drag.input.translation
      try {
        const preview = previewWallGroupEditResult(this.scene.doc, drag.input)
        this.overlay.wallPreview = preview.doc
        this.overlay.previewWallIds = preview.wallIds
        this.overlay.wallError = null
      } catch (error) {
        this.overlay.wallPreview = null
        this.overlay.previewWallIds = null
        this.overlay.wallError = error instanceof Error ? error.message : '无法调整墙体'
      }
      this.dom.style.cursor = this.overlay.wallError ? 'not-allowed' : 'grabbing'
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
      this.labels.emitRoomLabels()
      return
    }
    if (drag.mode !== 'plan') return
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
    this.overlay.wallShiftCm = result.input.shiftCm
    this.overlay.wallAngleDeg = result.angleDeg
    this.overlay.wallAngleSnapped = result.snapped
    try {
      const preview = previewWallEditResult(
        this.scene.doc,
        drag.input,
        this.overlay.editableWallIds,
      )
      this.overlay.wallPreview = preview.doc
      this.overlay.previewWallIds = preview.wallIds
      this.overlay.wallError = null
    } catch (error) {
      this.overlay.wallPreview = null
      this.overlay.previewWallIds = null
      this.overlay.wallError = error instanceof Error ? error.message : '无法调整墙体'
    }
    this.dom.style.cursor = this.overlay.wallError ? 'not-allowed' : 'grabbing'
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitRoomLabels()
  }

  moveWallHeightPreview(hitY: number | null, fineStep = false): void {
    const drag = this.wallDrag
    if (!this.scene.doc || !drag || drag.mode !== 'height' || hitY === null) return
    const delta = hitY - drag.originY
    if (!drag.input && Math.abs(delta) < 2) return
    const step = fineStep ? 1 : 5
    const height = Math.max(20, quantize(drag.originalHeight + delta, step))
    drag.input = { wallIds: drag.wallIds, height }
    try {
      const preview = previewWallGroupEditResult(this.scene.doc, drag.input)
      this.overlay.wallPreview = preview.doc
      this.overlay.previewWallIds = preview.wallIds
      this.overlay.wallError = null
    } catch (error) {
      this.overlay.wallPreview = null
      this.overlay.previewWallIds = null
      this.overlay.wallError = error instanceof Error ? error.message : '无法调整墙高'
    }
    this.dom.style.cursor = this.overlay.wallError ? 'not-allowed' : 'ns-resize'
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitRoomLabels()
  }

  moveOpeningPreview(pt: Vec2 | null): void {
    if (this.openingDrag?.mode !== 'slide' || !pt) return
    this.previewOpening(pt)
  }

  moveOpeningWallPlanePreview(
    hit: { along: number; y: number } | null,
    fineStep = false,
  ): OpeningPreview | null {
    const drag = this.openingDrag
    if (!this.scene.doc || !drag || drag.mode !== 'wall_plane' || !hit) return null
    const { opening, geom, grabOffset, grabY } = drag
    const deltaY = hit.y - grabY
    const step = fineStep ? 1 : 5
    const maxSill = Math.max(0, geom.wall.height - opening.height)
    const sillHeight =
      Math.abs(deltaY) >= (fineStep ? 1 : 4)
        ? Math.max(0, Math.min(maxSill, quantize(opening.sillHeight + deltaY, step)))
        : opening.sillHeight
    return this.applyOpeningDraft(
      { ...opening, offsetCm: hit.along - grabOffset, sillHeight },
      true,
      'grabbing',
    )
  }

  moveOpeningHeightPreview(hitY: number | null, fineStep = false): OpeningPreview | null {
    const drag = this.openingDrag
    if (!this.scene.doc || !drag || drag.mode !== 'height' || hitY === null) return null
    const delta = hitY - drag.originY
    if (!this.overlay.openingPreview && Math.abs(delta) < 2) return null
    const step = fineStep ? 1 : 5
    const nextHeight = Math.max(10, quantize(drag.opening.height + delta, step))
    return this.applyOpeningDraft({ ...drag.opening, height: nextHeight }, false, 'ns-resize')
  }

  moveOpeningBottomPreview(hitY: number | null, fineStep = false): OpeningPreview | null {
    const drag = this.openingDrag
    if (!this.scene.doc || !drag || drag.mode !== 'bottom' || hitY === null) return null
    const delta = hitY - drag.originY
    if (!this.overlay.openingPreview && Math.abs(delta) < 2) return null
    const def = getCatalogItem(drag.opening.catalogId)
    const minH = def?.constraints.minHeight ?? 10
    const maxH = def?.constraints.maxHeight ?? drag.geom.wall.height
    const topY = drag.opening.sillHeight + drag.opening.height
    const step = fineStep ? 1 : 5
    const maxAllowed = Math.min(maxH, topY)
    const nextHeight = Math.max(
      minH,
      Math.min(maxAllowed, quantize(drag.opening.height - delta, step)),
    )
    const nextSill = quantize(Math.max(0, topY - nextHeight), 0.5)
    return this.applyOpeningDraft(
      { ...drag.opening, height: nextHeight, sillHeight: nextSill },
      false,
      'ns-resize',
    )
  }

  moveOpeningWidthPreview(along: number | null, fineStep = false): OpeningPreview | null {
    const drag = this.openingDrag
    if (!this.scene.doc || !drag || drag.mode !== 'width' || along === null) return null
    const delta = along - drag.originAlong
    if (!this.overlay.openingPreview && Math.abs(delta) < 2) return null
    const def = getCatalogItem(drag.opening.catalogId)
    const minW = def?.constraints.minWidth ?? 20
    const maxW = def?.constraints.maxWidth ?? drag.geom.length
    const step = fineStep ? 1 : 5
    const sign = drag.side === 'end' ? 1 : -1
    const nextWidth = Math.max(
      minW,
      Math.min(maxW, quantize(drag.opening.width + sign * delta, step)),
    )
    const nextOffset =
      drag.side === 'end'
        ? quantize(drag.opening.offsetCm - drag.opening.width / 2 + nextWidth / 2, 0.5)
        : quantize(drag.opening.offsetCm + drag.opening.width / 2 - nextWidth / 2, 0.5)
    return this.applyOpeningDraft(
      { ...drag.opening, width: nextWidth, offsetCm: nextOffset },
      false,
      drag.cursor,
    )
  }

  public cancelOpeningInteraction(): boolean {
    const wasDragging = this.openingDrag !== null
    this.openingDrag = null
    const hadActiveHandle = this.overlay.activeOpeningHandleId !== null
    this.overlay.activeOpeningHandleId = null
    if (this.overlay.openingPreview) {
      this.overlay.openingPreview = null
      this.callbacks.onOpeningPreviewChange?.(null)
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
      this.labels.emitOpeningSelection()
    } else if (hadActiveHandle) {
      this.labels.emitOpeningSelection()
    }
    this.dom.style.cursor = this.overlay.tool === 'select' ? 'default' : 'crosshair'
    return wasDragging
  }

  private applyOpeningDraft(
    draft: Opening,
    snapToEnds: boolean,
    validCursor: string,
    cursor?: Vec2,
  ): OpeningPreview | null {
    if (!this.scene.doc) return null
    const preview = draft.wallId
      ? resolveOpening(this.scene.doc, draft, snapToEnds, this.scene.walls.trims)
      : { opening: draft, error: null, ...(cursor ? { cursor } : {}) }
    if (!this.overlay.updateOpening(preview, this.scene.doc, this.camera.mode)) return preview
    this.callbacks.onOpeningPreviewChange?.(preview)
    this.labels.emitOpeningSelection()
    this.dom.style.cursor = preview.error ? 'not-allowed' : validCursor
    return preview
  }

  private previewOpening(point: Vec2): OpeningPreview | null {
    if (!this.scene.doc) return null
    const drag = this.openingDrag
    let draft: Opening
    if (drag?.mode === 'slide') {
      const { geom, grabOffset } = drag
      const along =
        (point.x - geom.start.x) * geom.tangent.x + (point.y - geom.start.y) * geom.tangent.y
      draft = { ...drag.opening, offsetCm: along - grabOffset }
    } else if (isOpeningPlacementTool(this.overlay.tool)) {
      const wallCandidates = this.overlay.tool.wallId
        ? this.scene.walls.entries
        : this.scene.walls.entries.filter((e) => !isWallDivider(e.geom.wall))
      const hit = nearestWall(
        wallCandidates,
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

    return this.applyOpeningDraft(draft, true, drag ? 'grabbing' : 'crosshair', point)
  }

  private commitOpeningResult(original: Opening, result: OpeningPreview | null): void {
    if (!result || result.error) return
    const offsetChanged = result.opening.offsetCm !== original.offsetCm
    const widthChanged = result.opening.width !== original.width
    const heightChanged = result.opening.height !== original.height
    const sillChanged = result.opening.sillHeight !== original.sillHeight
    if (!offsetChanged && !widthChanged && !heightChanged && !sillChanged) return

    if ((widthChanged || heightChanged || sillChanged) && this.callbacks.onOpeningEditCommit) {
      const patch: ModifyOpeningInput = {
        openingId: original.id,
        ...(offsetChanged ? { offsetCm: result.opening.offsetCm } : {}),
        ...(widthChanged ? { width: result.opening.width } : {}),
        ...(heightChanged ? { height: result.opening.height } : {}),
        ...(sillChanged ? { sillHeight: result.opening.sillHeight } : {}),
      }
      this.callbacks.onOpeningEditCommit(patch)
      return
    }
    if (offsetChanged) {
      this.callbacks.onMoveOpeningCommit?.(original.id, result.opening.offsetCm)
    }
  }

  finishWallHeightDrag(hitY: number | null, fineStep = false): void {
    if (this.wallDrag?.mode !== 'height') return
    if (this.wallDrag.input) this.moveWallHeightPreview(hitY, fineStep)
    const input = this.wallDrag.input
    const changed = input?.height !== undefined && input.height !== this.wallDrag.originalHeight
    const valid = Boolean(this.overlay.wallPreview && !this.overlay.wallError)
    this.cancelWallInteraction()
    if (!valid || !changed || !input) return
    if (input.wallIds.length === 1 && input.wallIds[0]) {
      this.callbacks.onWallEditCommit?.({ wallId: input.wallIds[0], height: input.height })
    } else {
      this.callbacks.onWallGroupEditCommit?.(input)
    }
  }

  finishOpeningWallPlaneDrag(hit: { along: number; y: number } | null, fineStep = false): void {
    if (this.openingDrag?.mode !== 'wall_plane') return
    const original = this.openingDrag.opening
    const result =
      hit && this.overlay.openingPreview
        ? this.moveOpeningWallPlanePreview(hit, fineStep)
        : this.overlay.openingPreview
    this.cancelOpeningInteraction()
    this.commitOpeningResult(original, result)
  }

  finishOpeningHeightDrag(hitY: number | null, fineStep = false): void {
    if (this.openingDrag?.mode !== 'height') return
    const original = this.openingDrag.opening
    const result =
      hitY !== null && this.overlay.openingPreview
        ? this.moveOpeningHeightPreview(hitY, fineStep)
        : this.overlay.openingPreview
    this.cancelOpeningInteraction()
    this.commitOpeningResult(original, result)
  }

  finishOpeningBottomDrag(hitY: number | null, fineStep = false): void {
    if (this.openingDrag?.mode !== 'bottom') return
    const original = this.openingDrag.opening
    const result =
      hitY !== null && this.overlay.openingPreview
        ? this.moveOpeningBottomPreview(hitY, fineStep)
        : this.overlay.openingPreview
    this.cancelOpeningInteraction()
    this.commitOpeningResult(original, result)
  }

  finishOpeningWidthDrag(along: number | null, fineStep = false): void {
    if (this.openingDrag?.mode !== 'width') return
    const original = this.openingDrag.opening
    const result =
      along !== null && this.overlay.openingPreview
        ? this.moveOpeningWidthPreview(along, fineStep)
        : this.overlay.openingPreview
    this.cancelOpeningInteraction()
    this.commitOpeningResult(original, result)
  }

  finishDrag(pt: Vec2 | null, freeAngle = false): void {
    if (this.wallDrag?.mode === 'group_shift') {
      const { narrowToWallId, selectChainOnClick, wallIds } = this.wallDrag
      if (this.wallDrag.input) this.moveWallPreview(pt, freeAngle)
      const input = this.wallDrag.input
      const valid = Boolean(this.overlay.wallPreview && !this.overlay.wallError)
      const prevClick = this.lastWallClick
      this.cancelWallInteraction()
      if (!input) {
        this.lastWallClick = prevClick
        if (selectChainOnClick) this.callbacks.onSelectWall?.(narrowToWallId, { chain: true })
        else if (wallIds.length > 1) this.callbacks.onSelectWall?.(narrowToWallId)
      } else if (valid) {
        this.callbacks.onWallGroupEditCommit?.(input)
      }
      return
    }

    if (this.wallDrag?.mode === 'plan') {
      const { geom, corner, selectChainOnClick } = this.wallDrag
      if (this.wallDrag.input) this.moveWallPreview(pt, freeAngle)
      const input = this.wallDrag.input
      const valid = this.overlay.wallPreview && !this.overlay.wallError
      const prevClick = this.lastWallClick
      this.cancelWallInteraction()
      if (!input) {
        this.lastWallClick = prevClick
        if (selectChainOnClick) this.callbacks.onSelectWall?.(geom.wall.id, { chain: true })
        else if (!corner && this.overlay.editableWallIds.length > 1)
          this.callbacks.onSelectWall?.(geom.wall.id)
      }
      if (valid && input) this.callbacks.onWallEditCommit?.(input)
      return
    }

    if (this.openingDrag?.mode === 'slide') {
      const original = this.openingDrag.opening
      const result = pt && this.overlay.openingPreview ? this.previewOpening(pt) : null
      this.cancelOpeningInteraction()
      this.commitOpeningResult(original, result)
    }
  }
}
