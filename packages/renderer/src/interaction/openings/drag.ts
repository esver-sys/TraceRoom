import { getCatalogItem } from '@traceroom/catalog'
import {
  type Vec2,
  type WallGeometry,
  createOpeningDraft,
  isWallDivider,
  quantize,
  resolveOpening,
} from '@traceroom/core'
import type { ModifyOpeningInput, Opening } from '@traceroom/schema'
import * as THREE from 'three'
import { nearestWall } from '../../shared/plan-geometry.js'
import type { ViewportCamera } from '../../viewport/camera.js'
import type { ViewportLabels } from '../../viewport/labels.js'
import type { ViewportScene } from '../../viewport/scene.js'
import {
  type OpeningPreview,
  type ViewportCallbacks,
  isOpeningPlacementTool,
} from '../../viewport/types.js'
import type { ViewportRaycaster } from '../raycast.js'
import { type ComputedOpeningResizeHandle, computeOpeningResizeHandles } from './handles.js'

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

export class OpeningDrag {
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
  private openingDrag: OpeningDragState | null = null
  get activePointerId() {
    return this.openingDrag?.pointerId
  }

  updateDrag(e: PointerEvent, ray: ViewportRaycaster, phase: 'preview' | 'commit') {
    const drag = this.openingDrag
    if (!drag) return
    // Project preview and release onto the same plane, including cutaway walls.
    switch (drag.mode) {
      case 'height': {
        const y = ray.castOnVerticalPlane(e, drag.anchor)
        if (phase === 'preview') this.moveOpeningHeightPreview(y, e.shiftKey)
        else this.finishOpeningHeightDrag(y, e.shiftKey)
        return
      }
      case 'bottom': {
        const y = ray.castOnVerticalPlane(e, drag.anchor)
        if (phase === 'preview') this.moveOpeningBottomPreview(y, e.shiftKey)
        else this.finishOpeningBottomDrag(y, e.shiftKey)
        return
      }
      case 'width': {
        const along = ray.castAlongWall(e, drag.geom, drag.planeY, drag.useWallPlane)
        if (phase === 'preview') this.moveOpeningWidthPreview(along, e.shiftKey)
        else this.finishOpeningWidthDrag(along, e.shiftKey)
        return
      }
      case 'wall_plane': {
        const hit = ray.castOnWallPlane(e, drag.geom)
        if (phase === 'preview') this.moveOpeningWallPlanePreview(hit, e.shiftKey)
        else this.finishOpeningWallPlaneDrag(hit, e.shiftKey)
        return
      }
      case 'slide': {
        const pt = ray.castAtY(e, drag.planeY)
        if (phase === 'preview') this.moveOpeningPreview(pt)
        else this.finishDrag(pt)
      }
    }
  }

  pickSelectedOpeningHeightHandle3D(
    e: PointerEvent,
    ray: ViewportRaycaster,
  ): { opening: Opening; geom: WallGeometry; anchor: { x: number; y: number; z: number } } | null {
    const opId = this.overlay.selectedOpeningId
    if (!opId || !this.scene.doc) return null
    const opening = this.scene.doc.openings.find((o) => o.id === opId)
    if (!opening || this.scene.walls.isWallCutaway(opening.wallId)) return null
    const geom = this.scene.walls.entries.find((entry) => entry.wallId === opening.wallId)?.geom
    if (!geom) return null
    const anchor = {
      x: geom.start.x + geom.tangent.x * opening.offsetCm,
      y: opening.sillHeight + opening.height,
      z: geom.start.y + geom.tangent.y * opening.offsetCm,
    }
    return ray.hitHeightPill(e, new THREE.Vector3(anchor.x, anchor.y, anchor.z))
      ? { opening, geom, anchor }
      : null
  }

  pickSelectedOpeningResizeHandle(e: PointerEvent): {
    opening: Opening
    geom: WallGeometry
    isCutaway: boolean
    handle: ComputedOpeningResizeHandle
  } | null {
    if (this.overlay.tool !== 'select') return null
    const opId = this.overlay.selectedOpeningId
    if (!opId || !this.scene.doc) return null
    const opening = this.scene.doc.openings.find((o) => o.id === opId)
    if (!opening) return null
    const geom = this.scene.walls.entries.find((entry) => entry.wallId === opening.wallId)?.geom
    if (!geom) return null
    const isCutaway = this.camera.mode === '3d' && this.scene.walls.isWallCutaway(opening.wallId)
    const rect = this.dom.getBoundingClientRect()
    const handles = computeOpeningResizeHandles(
      opening,
      geom,
      this.camera.mode,
      isCutaway,
      this.camera.active,
      new THREE.Vector2(rect.width, rect.height),
      this.overlay.activeOpeningHandleId,
    )
    if (handles.length === 0) return null
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    let best: { handle: ComputedOpeningResizeHandle; distPx: number } | null = null
    for (const h of handles) {
      const d = Math.hypot(mx - h.pos.x, my - h.pos.y)
      if (d <= 10 && (!best || d < best.distPx)) {
        best = { handle: h, distPx: d }
      }
    }
    return best ? { opening, geom, isCutaway, handle: best.handle } : null
  }

  beginSlide(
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

  previewOpening(point: Vec2): OpeningPreview | null {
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

  finishDrag(pt: Vec2 | null) {
    if (this.openingDrag?.mode === 'slide') {
      const original = this.openingDrag.opening
      const result = pt && this.overlay.openingPreview ? this.previewOpening(pt) : null
      this.cancelOpeningInteraction()
      this.commitOpeningResult(original, result)
    }
  }
}
