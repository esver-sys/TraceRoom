import {
  type CollinearWallChain,
  type Vec2,
  type WallGeometry,
  dist,
  getCollinearChainGeometry,
  previewWallEditResult,
  previewWallGroupEditResult,
  quantize,
} from '@traceroom/core'
import type { ModifyWallGroupInput, ModifyWallInput } from '@traceroom/schema'
import * as THREE from 'three'
import {
  nearestWall,
  snapWallEnd,
  wallCornerHandles,
  wallDragInputWithMeta,
} from '../../shared/plan-geometry.js'
import type { ViewportCamera } from '../../viewport/camera.js'
import type { ViewportLabels } from '../../viewport/labels.js'
import type { ViewportScene } from '../../viewport/scene.js'
import type { ViewportCallbacks } from '../../viewport/types.js'
import type { ViewportRaycaster } from '../raycast.js'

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

export class WallDrag {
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
  private wallDrag: WallDragState | null = null
  private lastWallClick: { id: string; time: number; x: number; y: number } | null = null
  get activePointerId() {
    return this.wallDrag?.pointerId
  }

  get draggingWall() {
    return this.wallDrag !== null
  }

  updateDrag(e: PointerEvent, ray: ViewportRaycaster, phase: 'preview' | 'commit') {
    const drag = this.wallDrag
    if (!drag) return
    if (drag.mode === 'height') {
      const y = ray.castOnVerticalPlane(e, drag.anchor)
      if (phase === 'preview') this.moveWallHeightPreview(y, e.shiftKey)
      else this.finishWallHeightDrag(y, e.shiftKey)
      return
    }
    const pt = ray.castAtY(e, drag.planeY)
    if (phase === 'preview') this.moveWallPreview(pt, e.shiftKey)
    else this.finishDrag(pt, e.shiftKey)
  }

  pickSelectedWallHeightHandle3D(
    e: PointerEvent,
    ray: ViewportRaycaster,
  ): {
    wallIds: string[]
    anchor: { x: number; y: number; z: number }
    originalHeight: number
  } | null {
    const wallIds = this.overlay.editableWallIds
    if (wallIds.length === 0 || !this.scene.doc) return null
    const chain = getCollinearChainGeometry(this.scene.doc, wallIds)
    if (chain) {
      if (chain.wallIds.every((id) => this.scene.walls.isWallCutaway(id))) return null
      const anchor = {
        x: (chain.start.x + chain.end.x) / 2,
        y: chain.maxHeight,
        z: (chain.start.y + chain.end.y) / 2,
      }
      return ray.hitHeightPill(e, new THREE.Vector3(anchor.x, anchor.y, anchor.z))
        ? { wallIds: chain.wallIds, anchor, originalHeight: chain.maxHeight }
        : null
    }
    const geoms = wallIds
      .map((id) => this.scene.walls.entries.find((entry) => entry.wallId === id)?.geom)
      .filter((g): g is WallGeometry => g !== undefined)
    if (geoms.length === 0 || geoms.every((g) => this.scene.walls.isWallCutaway(g.wall.id))) {
      return null
    }
    const originalHeight = Math.max(...geoms.map((g) => g.wall.height))
    const anchor = {
      x: geoms.reduce((s, g) => s + (g.start.x + g.end.x) / 2, 0) / geoms.length,
      y: originalHeight,
      z: geoms.reduce((s, g) => s + (g.start.y + g.end.y) / 2, 0) / geoms.length,
    }
    return ray.hitHeightPill(e, new THREE.Vector3(anchor.x, anchor.y, anchor.z))
      ? { wallIds: [...wallIds], anchor, originalHeight }
      : null
  }

  pickSelectedWallHandle3D(
    e: PointerEvent,
    ray: ViewportRaycaster,
  ): { geom: WallGeometry; corner: WallGeometry['start']; planeY: number } | null {
    if (this.overlay.editableWallIds.length === 0 || !this.scene.doc) return null
    const chain = getCollinearChainGeometry(this.scene.doc, this.overlay.selectedWallIds)
    const candidates = wallCornerHandles(
      this.scene.doc,
      this.overlay.editableWallIds,
      chain,
      (id, h) => this.scene.walls.getWallDisplayHeight(id, h),
    )
    let best = null
    let bestDistance = 14
    for (const candidate of candidates) {
      const { corner, planeY } = candidate
      const off = ray.screenOffsetToWorld3D(e, new THREE.Vector3(corner.x, planeY, corner.y))
      if (!off) continue
      const d = Math.hypot(off.x, off.y)
      if (d <= bestDistance) {
        best = candidate
        bestDistance = d
      }
    }
    return best
  }

  public clearLastWallClick(): void {
    this.lastWallClick = null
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
  }
}
