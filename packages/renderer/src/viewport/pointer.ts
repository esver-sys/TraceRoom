import { type Vec2, quantize } from '@traceroom/core'
import * as THREE from 'three'
import type { ViewportCamera } from './camera.js'
import type { PlanEditor } from './plan-editor.js'
import type { ViewportScene } from './scene.js'
import type { ViewportCallbacks } from './types.js'

export class ViewportPointer {
  private readonly raycaster = new THREE.Raycaster()
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private isPanning = false
  private isOrbiting = false
  private orbitMoved = false
  private orbitStartClient = new THREE.Vector2()
  private pendingFloorRoomId: string | null = null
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
    private readonly callbacks: ViewportCallbacks,
  ) {
    this.overlay = scene.overlay
  }

  // Furniture, floor and plan picking share the same ray for a pointer event.
  private castPointer(e: PointerEvent): Vec2 | null {
    const rect = this.dom.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.camera.active)
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null
    return { x: hit.x, y: hit.z }
  }

  private selectRoom(id: string | null): void {
    this.overlay.selectedItemId = null
    this.overlay.selectedRoomId = id
    this.callbacks.onSelectItem?.(null)
    this.callbacks.onSelectRoom?.(id)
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

    const itemId = this.scene.items.pick(this.raycaster)
    if (itemId !== null) {
      const entry = this.scene.items.entries.get(itemId)
      this.overlay.selectedItemId = itemId
      this.overlay.selectedRoomId = null
      this.callbacks.onSelectItem?.(itemId)
      this.callbacks.onSelectRoom?.(null)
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

    // 3D clicks select a room on release so dragging the floor can orbit.
    const clickedRoomId = this.scene.floors.pickRoom(this.raycaster)
    if (this.camera.mode === '3d') {
      this.isOrbiting = true
      this.orbitMoved = false
      this.orbitStartClient.set(e.clientX, e.clientY)
      this.camera.startOrbit()
      this.pendingFloorRoomId = clickedRoomId
      dom.style.cursor = 'grab'
      return
    }
    this.selectRoom(clickedRoomId)
  }

  private onPointerMove = (e: PointerEvent): void => {
    const owner = this.plan.activePointerId
    if (owner !== undefined && e.pointerId !== owner) return
    if (this.plan.draggingWall) {
      this.plan.moveWallPreview(this.castPointer(e))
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
    }
  }

  private onPointerUp = (e: PointerEvent): void => {
    const dom = this.dom
    if (dom.hasPointerCapture(e.pointerId)) {
      dom.releasePointerCapture(e.pointerId)
    }

    if (this.plan.activePointerId === e.pointerId) {
      this.plan.finishDrag(this.castPointer(e))
      return
    }

    if (this.isOrbiting) {
      const wasClick = !this.orbitMoved
      const roomId = this.pendingFloorRoomId
      this.isOrbiting = false
      this.orbitMoved = false
      this.pendingFloorRoomId = null
      dom.style.cursor = this.overlay.tool === 'draw_wall' ? 'crosshair' : 'default'
      if (wasClick) this.selectRoom(roomId)
    }

    if (this.isPanning) {
      this.isPanning = false
      dom.style.cursor = this.overlay.tool === 'select' ? 'default' : 'crosshair'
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
