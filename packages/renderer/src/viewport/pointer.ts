import { type Vec2, type WallGeometry, quantize } from '@traceroom/core'
import * as THREE from 'three'
import { CUTAWAY_HEIGHT } from '../wall-layer.js'
import type { ViewportCamera } from './camera.js'
import type { ViewportLabels } from './labels.js'
import type { PlanEditor } from './plan-editor.js'
import type { ViewportScene } from './scene.js'
import type { ViewportCallbacks } from './types.js'

type Pending3DPick =
  | { kind: 'opening'; id: string }
  | { kind: 'wall'; id: string }
  | { kind: 'room'; id: string | null }

export class ViewportPointer {
  private readonly raycaster = new THREE.Raycaster()
  private isPanning = false
  private panMoved = false
  private panButton = -1
  private isOrbiting = false
  private orbitMoved = false
  private orbitStartClient = new THREE.Vector2()
  private pending3DPick: Pending3DPick | null = null
  private panStartClient = new THREE.Vector2()
  private draggingItemId: string | null = null
  private dragOffset = new THREE.Vector2()
  private dragOriginalPos = new THREE.Vector2()
  private dragMoved = false
  private readonly overlay

  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly plan: PlanEditor,
    private readonly labels: ViewportLabels,
    private readonly callbacks: ViewportCallbacks,
  ) {
    this.overlay = scene.overlay
  }

  // Furniture, floor and plan picking share the same ray for a pointer event.
  private castPointerAtY(e: PointerEvent, y = 0): Vec2 | null {
    const rect = this.dom.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.camera.active.updateMatrixWorld()
    this.scene.scene.updateMatrixWorld()
    this.raycaster.setFromCamera(ndc, this.camera.active)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y)
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null
    return { x: hit.x, y: hit.z }
  }

  private castPointer(e: PointerEvent): Vec2 | null {
    return this.castPointerAtY(e, 0)
  }

  private pickSelectedWallHandle3D(
    e: PointerEvent,
  ): { geom: WallGeometry; corner: WallGeometry['start']; planeY: number } | null {
    const wallId = this.overlay.selectedWallId
    if (!wallId) return null
    const geom = this.scene.walls.entries.find((entry) => entry.wallId === wallId)?.geom
    if (!geom) return null
    const rect = this.dom.getBoundingClientRect()
    const localX = e.clientX - rect.left
    const localY = e.clientY - rect.top
    const planeY = this.scene.walls.getWallDisplayHeight(wallId, geom.wall.height)
    this.camera.active.updateMatrixWorld()

    let best: { corner: WallGeometry['start']; distPx: number } | null = null
    for (const corner of [geom.start, geom.end]) {
      const v = new THREE.Vector3(corner.x, planeY, corner.y).project(this.camera.active)
      if (v.z > 1) continue
      const sx = ((v.x + 1) * rect.width) / 2
      const sy = ((1 - v.y) * rect.height) / 2
      const d = Math.hypot(localX - sx, localY - sy)
      if (d <= 14 && (!best || d < best.distPx)) {
        best = { corner, distPx: d }
      }
    }
    return best ? { geom, corner: best.corner, planeY } : null
  }

  private selectWall(id: string): void {
    this.overlay.selectedWallId = id
    this.overlay.selectedOpeningId = null
    this.overlay.selectedItemId = null
    this.overlay.selectedRoomId = null
    this.callbacks.onSelectWall?.(id)
    this.labels.emitWallSelection()
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
  }

  private selectOpening(id: string): void {
    const hadWall = this.overlay.selectedWallId !== null
    this.overlay.selectedWallId = null
    this.overlay.selectedOpeningId = id
    this.overlay.selectedItemId = null
    this.overlay.selectedRoomId = null
    this.callbacks.onSelectOpening?.(id)
    if (hadWall) this.labels.emitWallSelection()
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
  }

  private selectRoom(id: string | null): void {
    const hadWall = this.overlay.selectedWallId !== null
    this.overlay.selectedWallId = null
    this.overlay.selectedOpeningId = null
    this.overlay.selectedItemId = null
    this.overlay.selectedRoomId = id
    this.callbacks.onSelectItem?.(null)
    this.callbacks.onSelectRoom?.(id)
    if (hadWall) this.labels.emitWallSelection()
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.plan.activePointerId !== undefined) return
    const dom = this.dom
    dom.setPointerCapture(e.pointerId)

    // Right button, middle button, or Alt+Left -> Pan
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
      this.plan.cancelOpeningInteraction()
      this.isPanning = true
      this.panMoved = false
      this.panButton = e.button
      this.panStartClient.set(e.clientX, e.clientY)
      this.camera.startPan()
      dom.style.cursor = 'grabbing'
      return
    }

    if (e.button !== 0) return
    const pt = this.castPointer(e)
    if (this.overlay.tool === 'draw_wall') {
      if (pt) this.plan.drawPoint(pt, e.shiftKey)
      return
    }
    if (this.camera.mode === '2d' && (!pt || this.plan.beginEdit(pt, e.pointerId))) return

    if (this.camera.mode === '3d') {
      const handleHit = this.pickSelectedWallHandle3D(e)
      if (handleHit) {
        const pt3d = this.castPointerAtY(e, handleHit.planeY)
        if (pt3d) {
          this.plan.beginCornerDrag3D(
            handleHit.geom,
            handleHit.corner,
            pt3d,
            e.pointerId,
            handleHit.planeY,
          )
          return
        }
      }
    }

    const itemHit = this.scene.items.pickHit(this.raycaster)
    const wallOrOpeningHit =
      this.camera.mode === '3d'
        ? this.scene.walls.pick3D(this.raycaster, this.scene.doc?.openings ?? [], pt)
        : null

    if (
      this.camera.mode === '3d' &&
      wallOrOpeningHit?.kind === 'opening' &&
      wallOrOpeningHit.id === this.overlay.selectedOpeningId &&
      (!itemHit || wallOrOpeningHit.distance <= itemHit.distance + 2)
    ) {
      const op = this.scene.doc?.openings.find((o) => o.id === wallOrOpeningHit.id)
      const geom = op
        ? this.scene.walls.entries.find((entry) => entry.wallId === op.wallId)?.geom
        : undefined
      if (op && geom) {
        const isCutaway = this.scene.walls.isWallCutaway(op.wallId)
        const dragY = isCutaway ? CUTAWAY_HEIGHT / 2 : op.sillHeight + op.height / 2
        const pt3d = this.castPointerAtY(e, dragY)
        if (pt3d) {
          this.plan.beginOpeningDrag3D(op, geom, pt3d, e.pointerId, dragY)
          return
        }
      }
    }

    if (itemHit !== null && (!wallOrOpeningHit || itemHit.distance <= wallOrOpeningHit.distance)) {
      const itemId = itemHit.id
      const entry = this.scene.items.entries.get(itemId)
      const hadWall = this.overlay.selectedWallId !== null
      this.overlay.selectedWallId = null
      this.overlay.selectedOpeningId = null
      this.overlay.selectedItemId = itemId
      this.overlay.selectedRoomId = null
      this.callbacks.onSelectItem?.(itemId)
      this.callbacks.onSelectRoom?.(null)
      if (hadWall) this.labels.emitWallSelection()
      this.overlay.rebuild(this.scene.doc, this.camera.mode)

      if (pt && entry && !entry.item.locked && entry.item.placementType !== 'surface') {
        this.draggingItemId = itemId
        this.dragOffset.set(entry.item.transform.x - pt.x, entry.item.transform.y - pt.y)
        this.dragOriginalPos.set(entry.item.transform.x, entry.item.transform.y)
        this.dragMoved = false
        dom.style.cursor = 'move'
      }
      return
    }

    if (this.camera.mode === '2d' && pt && this.plan.beginWall(pt, e.pointerId)) return

    // 3D clicks select walls, openings or rooms on release so dragging can orbit freely.
    const clickedRoomId = this.scene.floors.pickRoom(this.raycaster)
    if (this.camera.mode === '3d') {
      this.isOrbiting = true
      this.orbitMoved = false
      this.orbitStartClient.set(e.clientX, e.clientY)
      this.camera.startOrbit()
      this.pending3DPick = wallOrOpeningHit
        ? { kind: wallOrOpeningHit.kind, id: wallOrOpeningHit.id }
        : { kind: 'room', id: clickedRoomId }
      dom.style.cursor = 'grab'
      return
    }
    this.selectRoom(clickedRoomId)
  }

  private onPointerMove = (e: PointerEvent): void => {
    const owner = this.plan.activePointerId
    if (owner !== undefined && e.pointerId !== owner) return
    if (this.plan.draggingWall) {
      this.plan.moveWallPreview(this.castPointerAtY(e, this.plan.dragPlaneY), e.shiftKey)
      return
    }
    if (this.plan.draggingOpening) {
      this.plan.moveOpeningPreview(this.castPointerAtY(e, this.plan.dragPlaneY))
      return
    }
    if (this.isOrbiting && this.camera.mode === '3d') {
      const dx = e.clientX - this.orbitStartClient.x
      const dy = e.clientY - this.orbitStartClient.y
      if (Math.hypot(dx, dy) > 3) {
        this.orbitMoved = true
        this.dom.style.cursor = 'grabbing'
      }
      this.camera.orbit(dx, dy)
      return
    }

    if (this.isPanning) {
      const dx = e.clientX - this.panStartClient.x
      const dy = e.clientY - this.panStartClient.y
      if (Math.hypot(dx, dy) > 3) this.panMoved = true
      this.camera.pan(dx, dy)
      return
    }

    if (this.camera.mode === '2d' && this.overlay.tool !== 'draw_wall' && !this.draggingItemId) {
      const pt = this.castPointer(e)
      if (pt) this.plan.hover(pt)
      return
    }
    if (this.overlay.tool === 'draw_wall' && this.overlay.drawWallStart) {
      const pt = this.castPointer(e)
      if (pt) this.plan.previewDraw(pt, e.shiftKey)
      return
    }

    if (this.draggingItemId && this.scene.doc) {
      const pt = this.castPointer(e)
      if (!pt) return
      const nx = quantize(pt.x + this.dragOffset.x, 5)
      const ny = quantize(pt.y + this.dragOffset.y, 5)
      if (!this.scene.items.previewMove(this.draggingItemId, nx, ny)) return
      this.dragMoved =
        Math.abs(nx - this.dragOriginalPos.x) > 1 || Math.abs(ny - this.dragOriginalPos.y) > 1
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
      return
    }

    if (this.camera.mode === '3d') {
      if (this.pickSelectedWallHandle3D(e)) {
        this.dom.style.cursor = 'grab'
        return
      }
      const pt = this.castPointer(e)
      const hit = this.scene.walls.pick3D(this.raycaster, this.scene.doc?.openings ?? [], pt)
      if (hit?.kind === 'opening' && hit.id === this.overlay.selectedOpeningId) {
        this.dom.style.cursor = 'grab'
      } else if (hit) {
        this.dom.style.cursor = 'pointer'
      } else {
        this.dom.style.cursor = 'default'
      }
    }
  }

  private onPointerUp = (e: PointerEvent): void => {
    const dom = this.dom
    if (dom.hasPointerCapture(e.pointerId)) {
      dom.releasePointerCapture(e.pointerId)
    }

    if (this.plan.activePointerId === e.pointerId) {
      this.plan.finishDrag(this.castPointerAtY(e, this.plan.dragPlaneY), e.shiftKey)
      return
    }

    if (this.isOrbiting) {
      const wasClick = !this.orbitMoved
      const pick = this.pending3DPick
      this.isOrbiting = false
      this.orbitMoved = false
      this.pending3DPick = null
      dom.style.cursor = this.overlay.tool === 'draw_wall' ? 'crosshair' : 'default'
      if (wasClick && pick) {
        if (pick.kind === 'opening') this.selectOpening(pick.id)
        else if (pick.kind === 'wall') this.selectWall(pick.id)
        else this.selectRoom(pick.id)
      }
    }

    if (this.isPanning) {
      const wasRightClick = this.panButton === 2 && !this.panMoved
      this.isPanning = false
      this.panMoved = false
      this.panButton = -1
      dom.style.cursor = this.overlay.tool === 'select' ? 'default' : 'crosshair'
      if (wasRightClick && this.plan.isDrawingChain) {
        this.plan.finishDrawChain()
      }
    }

    if (this.draggingItemId) {
      const id = this.draggingItemId
      const entry = this.scene.items.entries.get(id)
      this.draggingItemId = null
      dom.style.cursor = 'default'
      if (entry && this.dragMoved) {
        this.callbacks.onMoveItemCommit?.(id, entry.item.transform.x, entry.item.transform.y)
      }
      this.dragMoved = false
    }
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.12 : 0.89
    this.camera.zoomBy(factor)
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault()
  }

  private onPointerLeave = (): void => {
    if (this.overlay.openingPreview && this.plan.activePointerId === undefined)
      this.plan.cancelOpeningInteraction()
  }

  private onPointerCancel = (): void => {
    this.plan.cancelWallInteraction()
    this.plan.cancelOpeningInteraction()
  }

  bindEvents(): void {
    const dom = this.dom
    dom.addEventListener('pointerdown', this.onPointerDown)
    dom.addEventListener('pointermove', this.onPointerMove)
    dom.addEventListener('pointerup', this.onPointerUp)
    dom.addEventListener('pointerleave', this.onPointerLeave)
    dom.addEventListener('pointercancel', this.onPointerCancel)
    dom.addEventListener('wheel', this.onWheel, { passive: false })
    dom.addEventListener('contextmenu', this.onContextMenu)
  }

  unbindEvents(): void {
    const dom = this.dom
    dom.removeEventListener('pointerdown', this.onPointerDown)
    dom.removeEventListener('pointermove', this.onPointerMove)
    dom.removeEventListener('pointerup', this.onPointerUp)
    dom.removeEventListener('pointerleave', this.onPointerLeave)
    dom.removeEventListener('pointercancel', this.onPointerCancel)
    dom.removeEventListener('wheel', this.onWheel)
    dom.removeEventListener('contextmenu', this.onContextMenu)
  }
}
