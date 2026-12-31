import { type WallGeometry, getCollinearWallIds } from '@traceroom/core'
import type { Opening } from '@traceroom/schema'
import * as THREE from 'three'
import { openingPlaneHeight } from '../shared/wall-display.js'
import type { ViewportCamera } from '../viewport/camera.js'
import type { ViewportLabels } from '../viewport/labels.js'
import type { ViewportScene } from '../viewport/scene.js'
import {
  type ViewportCallbacks,
  type WallSelectOptions,
  isItemPlacementTool,
  isWallDrawTool,
} from '../viewport/types.js'
import { BoxSelection } from './box-selection.js'
import { GroupDrag } from './group-drag.js'
import { ItemDrag } from './items/drag.js'
import { ItemPlacement } from './items/placement.js'
import { ItemResize } from './items/resize.js'
import { MeasureController } from './measure-controller.js'
import type { ComputedOpeningResizeHandle } from './openings/handles.js'
import { OrbitPick } from './pick-3d.js'
import type { PlanEditor } from './plan-editor.js'
import { ViewportRaycaster } from './raycast.js'
import { UnderlayController } from './underlay-controller.js'

export class ViewportPointer {
  private readonly ray: ViewportRaycaster
  private readonly measure: MeasureController
  private readonly underlayCtrl: UnderlayController
  private readonly resize: ItemResize
  private readonly drag: ItemDrag
  readonly placement: ItemPlacement
  private readonly group: GroupDrag
  private readonly box: BoxSelection
  private readonly orbit: OrbitPick

  private isPanning = false
  private panMoved = false
  private panButton = -1

  private panStartClient = new THREE.Vector2()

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
    this.ray = new ViewportRaycaster(dom, scene, camera)
    this.measure = new MeasureController(scene, camera, labels)
    this.underlayCtrl = new UnderlayController(dom, scene, camera, labels, callbacks)
    this.resize = new ItemResize(dom, scene, camera, labels, callbacks, this.ray)
    this.drag = new ItemDrag(dom, scene, camera, labels, callbacks, this.ray, (id) =>
      this.selectItem(id),
    )
    this.placement = new ItemPlacement(dom, scene, camera, labels, callbacks, this.ray)
    this.group = new GroupDrag(dom, scene, camera, labels, this.ray)
    this.box = new BoxSelection(dom, scene, callbacks, this.ray, (id) => this.selectRoom(id))
    this.orbit = new OrbitPick(dom, scene, camera, this.ray, plan)
  }

  private beginOpeningResizeHandleDrag(
    e: PointerEvent,
    hit: {
      opening: Opening
      geom: WallGeometry
      isCutaway: boolean
      handle: ComputedOpeningResizeHandle
    },
  ): boolean {
    if (hit.handle.id === 'bottom') {
      const anchor = {
        x: hit.handle.worldPos.x,
        y: hit.handle.worldPos.y,
        z: hit.handle.worldPos.z,
      }
      const hitY = this.ray.castOnVerticalPlane(e, anchor)
      if (hitY === null) return false
      this.plan.openings.beginOpeningBottomDrag3D(hit.opening, hit.geom, anchor, hitY, e.pointerId)
      return true
    }
    const useWallPlane = this.camera.mode === '3d' && !hit.isCutaway
    const originAlong = this.ray.castAlongWall(e, hit.geom, hit.handle.planeY, useWallPlane)
    if (originAlong === null) return false
    this.plan.walls.clearLastWallClick()
    this.plan.openings.beginOpeningWidthDrag(
      hit.opening,
      hit.geom,
      hit.handle.id,
      originAlong,
      hit.handle.planeY,
      useWallPlane,
      hit.handle.cursor,
      e.pointerId,
    )
    return true
  }

  public setSnappingEnabled(enabled: boolean) {
    this.placement.setSnappingEnabled(enabled)
  }
  public clearUnderlayCalibration(): void {
    this.underlayCtrl.clearCalibration()
  }

  public cancelItemInteraction(): boolean {
    if (this.underlayCtrl.cancel()) return true
    if (this.group.cancel() || this.box.cancelBoxSelection()) return true
    const id = this.drag.heightDrag?.itemId ?? this.resize.active?.itemId ?? this.drag.itemId
    if (id) {
      this.drag.cancel()
      this.resize.cancel()
      this.overlay.activeItemHandleId = null
      this.overlay.snapGuides = []
      this.overlay.clearanceRulers = []
      this.overlay.clearanceHeightCm = 0
      this.scene.items.restorePreview(id)
      this.dom.style.cursor = 'default'
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
      this.labels.emitItemSelection()
      this.labels.emitClearanceLabels()
      return true
    }
    if (this.overlay.itemPlacementPreview) {
      this.placement.clearDynamicOverlays()
      this.placement.resetPlacementRotation()
      return true
    }
    return false
  }

  private selectWall(id: string, options?: WallSelectOptions): void {
    if (options?.chain && this.scene.doc) {
      const chain = getCollinearWallIds(this.scene.doc, id)
      this.overlay.selectedWallIds = chain.length > 0 ? chain : [id]
    } else if (options?.toggle) {
      const existing = this.overlay.selectedWallIds
      if (existing.includes(id)) {
        this.overlay.selectedWallIds = existing.filter((w) => w !== id)
      } else {
        this.overlay.selectedWallIds = [...existing, id]
      }
    } else {
      this.overlay.selectedWallIds = [id]
    }
    if (!options?.toggle) {
      this.overlay.selectedOpeningId = null
      this.overlay.selectedItemId = null
    }
    this.overlay.selectedRoomId = null
    if (options) this.callbacks.onSelectWall?.(id, options)
    else this.callbacks.onSelectWall?.(id)
    this.labels.emitWallSelection()
    this.labels.emitOpeningSelection()
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitItemSelection()
  }

  private selectOpening(id: string): void {
    this.orbit.lastWallClick3D = null
    this.plan.walls.clearLastWallClick()
    const hadWall = this.overlay.selectedWallId !== null
    this.overlay.selectedWallId = null
    this.overlay.selectedOpeningId = id
    this.overlay.selectedItemId = null
    this.overlay.selectedRoomId = null
    this.callbacks.onSelectOpening?.(id)
    if (hadWall) this.labels.emitWallSelection()
    this.labels.emitOpeningSelection()
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitItemSelection()
  }

  private selectRoom(id: string | null): void {
    this.orbit.lastWallClick3D = null
    this.plan.walls.clearLastWallClick()
    const hadWall = this.overlay.selectedWallId !== null
    this.overlay.selectedWallId = null
    this.overlay.selectedOpeningId = null
    this.overlay.selectedItemId = null
    this.overlay.selectedRoomId = id
    this.callbacks.onSelectItem?.(null)
    this.callbacks.onSelectRoom?.(id)
    if (hadWall) this.labels.emitWallSelection()
    this.labels.emitOpeningSelection()
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitItemSelection()
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (
      this.underlayCtrl.isDragging ||
      this.group.active ||
      this.box.active ||
      this.drag.itemId ||
      this.plan.activePointerId !== undefined ||
      this.drag.heightDrag !== null ||
      this.resize.active !== null
    )
      return
    const dom = this.dom
    dom.setPointerCapture(e.pointerId)

    // Right button, middle button, or Alt+Left -> Pan
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
      this.plan.openings.cancelOpeningInteraction()
      this.isPanning = true
      this.panMoved = false
      this.panButton = e.button
      this.panStartClient.set(e.clientX, e.clientY)
      this.camera.startPan()
      dom.style.cursor = 'grabbing'
      return
    }

    if (e.button !== 0) return
    if (isItemPlacementTool(this.overlay.tool)) {
      this.placement.commit(e, this.overlay.tool.catalogId)
      return
    }
    const pt = this.ray.castGround(e)
    if (this.overlay.tool === 'calibrate_underlay') {
      if (pt) this.underlayCtrl.handleCalibrationClick(pt)
      return
    }
    if (this.overlay.tool === 'move_underlay') {
      if (pt) this.underlayCtrl.beginDrag(e.pointerId, pt)
      return
    }
    if (this.overlay.tool === 'measure') {
      if (pt) this.measure.handleClick(pt, e.shiftKey)
      return
    }
    if (isWallDrawTool(this.overlay.tool)) {
      if (pt) this.plan.drawing.drawPoint(pt, e.shiftKey)
      return
    }
    if (pt && !e.shiftKey && this.overlay.tool === 'select' && this.group.beginGroupDrag(e, pt))
      return
    if (this.camera.mode === '2d') {
      const itemResizeHit = this.resize.pickSelectedItemResizeHandle(e)
      if (
        itemResizeHit &&
        this.resize.beginItemResizeDrag(e, itemResizeHit.item, itemResizeHit.handle)
      ) {
        return
      }
      const openingResizeHit = this.plan.openings.pickSelectedOpeningResizeHandle(e)
      if (openingResizeHit && this.beginOpeningResizeHandleDrag(e, openingResizeHit)) {
        return
      }
      if (!pt || this.plan.beginEdit(pt, e.pointerId, e.shiftKey)) return
    }

    if (this.camera.mode === '3d') {
      const wallHeightHit = this.plan.walls.pickSelectedWallHeightHandle3D(e, this.ray)
      if (wallHeightHit) {
        const hitY = this.ray.castOnVerticalPlane(e, wallHeightHit.anchor)
        if (hitY !== null) {
          this.orbit.lastWallClick3D = null
          this.plan.walls.beginWallHeightDrag3D(
            wallHeightHit.wallIds,
            wallHeightHit.anchor,
            hitY,
            wallHeightHit.originalHeight,
            e.pointerId,
          )
          return
        }
      }

      const handleHit = this.plan.walls.pickSelectedWallHandle3D(e, this.ray)
      if (handleHit) {
        const pt3d = this.ray.castAtY(e, handleHit.planeY)
        if (pt3d) {
          this.orbit.lastWallClick3D = null
          this.plan.walls.beginCornerDrag(
            handleHit.geom,
            handleHit.corner,
            pt3d,
            e.pointerId,
            handleHit.planeY,
          )
          return
        }
      }

      const openingHeightHit = this.plan.openings.pickSelectedOpeningHeightHandle3D(e, this.ray)
      if (openingHeightHit) {
        const hitY = this.ray.castOnVerticalPlane(e, openingHeightHit.anchor)
        if (hitY !== null) {
          this.plan.openings.beginOpeningHeightDrag3D(
            openingHeightHit.opening,
            openingHeightHit.geom,
            openingHeightHit.anchor,
            hitY,
            e.pointerId,
          )
          return
        }
      }

      const openingResizeHit = this.plan.openings.pickSelectedOpeningResizeHandle(e)
      if (openingResizeHit && this.beginOpeningResizeHandleDrag(e, openingResizeHit)) {
        return
      }

      if (this.drag.beginHeight(e)) return

      const itemResizeHit = this.resize.pickSelectedItemResizeHandle(e)
      if (
        itemResizeHit &&
        this.resize.beginItemResizeDrag(e, itemResizeHit.item, itemResizeHit.handle)
      ) {
        return
      }
    }

    const itemHit = this.scene.items.pickHit(this.ray.raycaster)
    const wallOrOpeningHit =
      this.camera.mode === '3d'
        ? this.scene.walls.pick3D(this.ray.raycaster, this.scene.doc?.openings ?? [], pt)
        : null

    if (
      this.camera.mode === '3d' &&
      !e.shiftKey &&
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
        if (!isCutaway && op.placementType === 'in_wall') {
          const wallHit = this.ray.castOnWallPlane(e, geom)
          if (wallHit) {
            this.plan.openings.beginOpeningWallPlaneDrag3D(op, geom, wallHit, e.pointerId)
            return
          }
        }
        const dragY = openingPlaneHeight(op, isCutaway)
        const pt3d = this.ray.castAtY(e, dragY)
        if (pt3d) {
          this.plan.openings.beginSlide(op, geom, pt3d, e.pointerId, dragY)
          return
        }
      }
    }

    if (itemHit !== null && (!wallOrOpeningHit || itemHit.distance <= wallOrOpeningHit.distance)) {
      this.orbit.lastWallClick3D = null
      this.plan.walls.clearLastWallClick()
      this.drag.begin(e, itemHit.id, pt)
      return
    }

    if (this.camera.mode === '2d' && pt && this.plan.walls.beginWall(pt, e.pointerId, e.shiftKey))
      return

    const clickedRoomId = this.scene.floors.pickRoom(this.ray.raycaster)
    if (this.camera.mode === '3d') {
      this.orbit.begin(e, clickedRoomId, wallOrOpeningHit)
      return
    }
    if (this.callbacks.onSelectBox) this.box.begin(e, clickedRoomId)
    else this.selectRoom(clickedRoomId)
  }

  private selectItem(itemId: string): void {
    const hadWall = this.overlay.selectedWallId !== null
    this.overlay.selectedWallId = null
    this.overlay.selectedOpeningId = null
    this.overlay.selectedItemId = itemId
    this.overlay.selectedRoomId = null
    this.callbacks.onSelectItem?.(itemId)
    if (hadWall) this.labels.emitWallSelection()
    this.labels.emitOpeningSelection()
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitItemSelection()
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.underlayCtrl.isDragging) {
      const pt = this.ray.castGround(e)
      if (pt) this.underlayCtrl.moveDrag(e.pointerId, pt)
      return
    }
    if (this.group.active) {
      this.group.moveGroup(e)
      return
    }
    if (this.box.active) {
      this.box.move(e)
      return
    }
    const owner =
      this.resize.active?.pointerId ?? this.drag.heightDrag?.pointerId ?? this.plan.activePointerId
    if (owner !== undefined && e.pointerId !== owner) return

    if (this.resize.active) {
      this.resize.move(e)
      return
    }

    if (this.drag.heightDrag) {
      this.drag.moveHeight(e)
      return
    }

    if (this.plan.activePointerId !== undefined) {
      this.plan.updateDrag(e, this.ray, 'preview')
      return
    }

    if (this.orbit.active && this.camera.mode === '3d') {
      this.orbit.move(e)
      return
    }

    if (this.isPanning) {
      const dx = e.clientX - this.panStartClient.x
      const dy = e.clientY - this.panStartClient.y
      if (Math.hypot(dx, dy) > 3) this.panMoved = true
      this.camera.pan(dx, dy)
      return
    }

    if (isItemPlacementTool(this.overlay.tool)) {
      this.placement.move(e, this.overlay.tool.catalogId)
      return
    }

    if (this.overlay.tool === 'calibrate_underlay') {
      const pt = this.ray.castGround(e)
      if (pt) this.underlayCtrl.updateCalibrationPreview(pt)
      return
    }

    if (this.overlay.tool === 'move_underlay') {
      return
    }

    if (this.overlay.tool === 'measure') {
      const pt = this.ray.castGround(e)
      if (pt) this.measure.updatePreview(pt, e.shiftKey)
      return
    }

    if (this.camera.mode === '2d' && !isWallDrawTool(this.overlay.tool) && !this.drag.itemId) {
      const resizeHover = this.resize.pickSelectedItemResizeHandle(e)
      if (resizeHover) {
        this.dom.style.cursor = resizeHover.handle.cursor
        return
      }
      const openingResizeHover = this.plan.openings.pickSelectedOpeningResizeHandle(e)
      if (openingResizeHover) {
        this.dom.style.cursor = openingResizeHover.handle.cursor
        return
      }
      const pt = this.ray.castGround(e)
      if (pt) this.plan.hover(pt)
      return
    }
    if (isWallDrawTool(this.overlay.tool) && this.overlay.drawWallStart) {
      const pt = this.ray.castGround(e)
      if (pt) this.plan.drawing.previewDraw(pt, e.shiftKey)
      return
    }

    if (this.drag.itemId && this.scene.doc) {
      this.drag.move(e, this.placement.enabled)
      return
    }

    if (this.camera.mode === '3d') {
      if (
        this.plan.walls.pickSelectedWallHeightHandle3D(e, this.ray) ||
        this.plan.openings.pickSelectedOpeningHeightHandle3D(e, this.ray) ||
        this.drag.pickSelectedItemHeightHandle3D(e)
      ) {
        this.dom.style.cursor = 'ns-resize'
        return
      }
      const resizeHover = this.resize.pickSelectedItemResizeHandle(e)
      if (resizeHover) {
        this.dom.style.cursor = resizeHover.handle.cursor
        return
      }
      const openingResizeHover = this.plan.openings.pickSelectedOpeningResizeHandle(e)
      if (openingResizeHover) {
        this.dom.style.cursor = openingResizeHover.handle.cursor
        return
      }
      if (this.plan.walls.pickSelectedWallHandle3D(e, this.ray)) {
        this.dom.style.cursor = 'grab'
        return
      }
      const pt = this.ray.castGround(e)
      const hit = this.scene.walls.pick3D(this.ray.raycaster, this.scene.doc?.openings ?? [], pt)
      if (
        (hit?.kind === 'opening' && hit.id === this.overlay.selectedOpeningId) ||
        (hit?.kind === 'wall' && this.overlay.editableWallIds.includes(hit.id))
      ) {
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

    if (this.group.active) {
      const drag = this.group.active
      if (drag.pointerId !== e.pointerId) return
      this.group.moveGroup(e)
      const delta = this.overlay.translation
      this.cancelItemInteraction()
      if (!drag.moved) {
        const { kind, id } = drag.hit
        if (kind === 'item') this.selectItem(id)
        else if (kind === 'opening') this.selectOpening(id)
        else this.selectWall(id)
      } else if (delta && (delta.x || delta.y)) this.callbacks.onMoveSelectionCommit?.(drag.input)
      return
    }
    if (this.underlayCtrl.finishDrag(e.pointerId)) {
      return
    }
    if (this.box.active) {
      this.box.finish(e)
      return
    }
    if (this.resize.active?.pointerId === e.pointerId) {
      this.resize.finish(e)
      return
    }

    if (this.drag.heightDrag?.pointerId === e.pointerId) {
      this.drag.finishHeight(e)
      return
    }

    if (this.plan.activePointerId === e.pointerId) {
      this.plan.updateDrag(e, this.ray, 'commit')
      return
    }

    if (this.orbit.active) {
      const pick = this.orbit.finish()
      if (pick) {
        if (pick.kind === 'opening') {
          this.orbit.lastWallClick3D = null
          if (e.shiftKey) this.callbacks.onSelectOpening?.(pick.id, true)
          else this.selectOpening(pick.id)
        } else if (pick.kind === 'wall') {
          if (e.shiftKey) {
            this.orbit.lastWallClick3D = null
            this.selectWall(pick.id, { toggle: true })
          } else {
            const now = Date.now()
            const prev = this.orbit.lastWallClick3D
            if (
              prev &&
              prev.id === pick.id &&
              now - prev.time <= 320 &&
              Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 8
            ) {
              this.orbit.lastWallClick3D = null
              this.selectWall(pick.id, { chain: true })
            } else {
              this.orbit.lastWallClick3D = { id: pick.id, time: now, x: e.clientX, y: e.clientY }
              this.selectWall(pick.id)
            }
          }
        } else {
          this.orbit.lastWallClick3D = null
          this.selectRoom(pick.id)
        }
      }
    }

    if (this.isPanning) {
      const wasRightClick = this.panButton === 2 && !this.panMoved
      this.isPanning = false
      this.panMoved = false
      this.panButton = -1
      dom.style.cursor =
        this.overlay.tool === 'select'
          ? 'default'
          : this.overlay.tool === 'move_underlay'
            ? 'grab'
            : 'crosshair'
      if (wasRightClick) {
        if (this.plan.drawing.isDrawingChain) this.plan.drawing.finishDrawChain()
        else if (this.overlay.tool === 'calibrate_underlay') this.underlayCtrl.clearCalibration()
        else if (this.overlay.tool === 'measure') this.plan.clearMeasurement()
        else if (isItemPlacementTool(this.overlay.tool)) {
          this.placement.clearDynamicOverlays()
          this.placement.resetPlacementRotation()
          this.callbacks.onCancelTool?.()
        }
      }
    }

    this.drag.finish()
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
      this.plan.openings.cancelOpeningInteraction()
    if (this.overlay.itemPlacementPreview) {
      this.placement.clearDynamicOverlays()
    }
    if (this.overlay.tool === 'measure' && this.overlay.measureSnapPoint) {
      this.overlay.measureSnapPoint = null
      this.overlay.measureSnapKind = 'none'
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
    }
  }

  private onPointerCancel = (): void => {
    this.cancelItemInteraction()
    this.plan.walls.cancelWallInteraction()
    this.plan.openings.cancelOpeningInteraction()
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
