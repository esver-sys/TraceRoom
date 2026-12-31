import { getCatalogItem } from '@traceroom/catalog'
import {
  type ItemPlacementDraft,
  type Vec2,
  measureItemClearances,
  quantize,
  snapItemPlacement,
} from '@traceroom/core'
import * as THREE from 'three'
import type { ViewportCamera } from '../../viewport/camera.js'
import type { ViewportLabels } from '../../viewport/labels.js'
import type { ViewportScene } from '../../viewport/scene.js'
import type { ViewportCallbacks } from '../../viewport/types.js'
import type { ViewportRaycaster } from '../raycast.js'

interface ItemHeightDrag {
  itemId: string
  mode: 'elevation' | 'height'
  anchor: THREE.Vector3
  originY: number
  originalValue: number
  currentValue: number
  min: number
  max: number
  moved: boolean
  pointerId: number
}

export class ItemDrag {
  private readonly overlay
  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly labels: ViewportLabels,
    private readonly callbacks: ViewportCallbacks,
    private readonly ray: ViewportRaycaster,
    private readonly selectItem: (id: string) => void,
  ) {
    this.overlay = scene.overlay
  }
  private pendingItemToggle = false
  private draggingItemId: string | null = null
  private dragOffset = new THREE.Vector2()
  private dragOriginalPos = new THREE.Vector2()
  private dragOriginalRotation = 0
  private dragCurrentRotation = 0
  private dragMoved = false
  private itemHeightDrag: ItemHeightDrag | null = null
  pickSelectedItemHeightHandle3D(e: PointerEvent): {
    itemId: string
    mode: 'elevation' | 'height'
    anchor: THREE.Vector3
    originalValue: number
    min: number
    max: number
  } | null {
    const itemId = this.overlay.selectedItemId
    if (!itemId || !this.scene.doc) return null
    const entry = this.scene.items.entries.get(itemId)
    if (!entry || !entry.group.visible) return null
    const { item } = entry
    if (item.locked || item.placementType === 'floor_mat') {
      return null
    }
    const anchor = new THREE.Vector3(
      item.transform.x,
      item.transform.z + item.dimensions.height,
      item.transform.y,
    )
    if (!this.ray.hitHeightPill(e, anchor)) return null

    if (item.placementType === 'wall_mounted') {
      const host = item.host
      const hostWall =
        host.type === 'wall'
          ? this.scene.doc.floorplan.walls.find((w) => w.id === host.wallId)
          : undefined
      const maxWallH = hostWall?.height ?? this.scene.doc.meta.defaultWallHeight
      return {
        itemId,
        mode: 'elevation',
        anchor,
        originalValue: item.transform.z,
        min: 0,
        max: Math.max(0, maxWallH - item.dimensions.height),
      }
    }

    const def = getCatalogItem(item.catalogId)
    if (!def || def.constraints.maxHeight <= def.constraints.minHeight) return null
    return {
      itemId,
      mode: 'height',
      anchor,
      originalValue: item.dimensions.height,
      min: def.constraints.minHeight,
      max: def.constraints.maxHeight,
    }
  }

  get itemId() {
    return this.draggingItemId
  }
  get heightDrag() {
    return this.itemHeightDrag
  }
  cancel() {
    this.pendingItemToggle = false
    this.itemHeightDrag = null
    this.draggingItemId = null
    this.dragMoved = false
  }
  beginHeight(e: PointerEvent) {
    const itemHeightHit = this.pickSelectedItemHeightHandle3D(e)
    if (itemHeightHit) {
      const hitY = this.ray.castOnVerticalPlane(e, itemHeightHit.anchor)
      if (hitY !== null) {
        this.itemHeightDrag = {
          ...itemHeightHit,
          originY: hitY,
          currentValue: itemHeightHit.originalValue,
          moved: false,
          pointerId: e.pointerId,
        }
        this.overlay.activeItemHandleId = 'vertical'
        this.dom.style.cursor = 'ns-resize'
        this.labels.emitItemSelection()
        return true
      }
    }
    return false
  }
  begin(e: PointerEvent, itemId: string, pt: Vec2 | null) {
    const entry = this.scene.items.entries.get(itemId)
    const canDrag = pt && entry && !entry.item.locked && entry.item.placementType !== 'surface'
    if (e.shiftKey && !canDrag) {
      this.callbacks.onSelectItem?.(itemId, true)
      return
    }
    // Shift 拖动仍用于临时关闭吸附，松手未移动才切换选中状态。
    this.pendingItemToggle = e.shiftKey
    if (!e.shiftKey) this.selectItem(itemId)
    if (canDrag) {
      this.draggingItemId = itemId
      this.dragOffset.set(entry.item.transform.x - pt.x, entry.item.transform.y - pt.y)
      this.dragOriginalPos.set(entry.item.transform.x, entry.item.transform.y)
      this.dragOriginalRotation = entry.item.transform.rotationDeg
      this.dragCurrentRotation = entry.item.transform.rotationDeg
      this.dragMoved = false
      this.dom.style.cursor = 'move'
    }
  }
  moveHeight(e: PointerEvent) {
    if (!this.itemHeightDrag) return
    const hitY = this.ray.castOnVerticalPlane(e, this.itemHeightDrag.anchor)
    if (hitY === null) return
    const delta = hitY - this.itemHeightDrag.originY
    if (!this.itemHeightDrag.moved && Math.abs(delta) < 2) return
    const step = e.shiftKey ? 1 : 5
    const raw = quantize(this.itemHeightDrag.originalValue + delta, step)
    const clamped = Math.max(this.itemHeightDrag.min, Math.min(this.itemHeightDrag.max, raw))
    this.itemHeightDrag.moved = true
    if (clamped === this.itemHeightDrag.currentValue) return
    this.itemHeightDrag.currentValue = clamped
    if (this.itemHeightDrag.mode === 'elevation') {
      this.scene.items.previewElevation(this.itemHeightDrag.itemId, clamped)
    } else {
      this.scene.items.previewHeight(this.itemHeightDrag.itemId, clamped)
    }
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitItemSelection()
  }
  move(e: PointerEvent, snappingEnabled: boolean) {
    if (!this.draggingItemId || !this.scene.doc) return
    const pt = this.ray.castGround(e)
    const entry = this.scene.items.entries.get(this.draggingItemId)
    if (!pt || !entry) return
    const orig = entry.original
    const rawX = pt.x + this.dragOffset.x
    const rawY = pt.y + this.dragOffset.y
    if (this.pendingItemToggle) {
      if (
        Math.hypot(rawX - this.dragOriginalPos.x, rawY - this.dragOriginalPos.y) <
        3 * this.camera.planCmPerPixel
      )
        return
      this.pendingItemToggle = false
      this.selectItem(this.draggingItemId)
    }
    const disableSnap = !snappingEnabled || e.shiftKey
    const isWallType =
      orig.placementType === 'wall_floor' ||
      orig.placementType === 'wall_mounted' ||
      orig.placementType === 'corner'
    const draft: ItemPlacementDraft = {
      id: orig.id,
      catalogId: orig.catalogId,
      placementType: orig.placementType,
      dimensions: orig.dimensions,
      x: rawX,
      y: rawY,
      z: orig.transform.z,
      rotationDeg: this.dragOriginalRotation,
    }
    const snapped = snapItemPlacement(this.scene.doc, draft, {
      disableSnap,
      autoRotateToWall: isWallType && !disableSnap,
      wallSnapThresholdCm: isWallType ? 14 : 10,
      alignSnapThresholdCm: 6,
      gridStepCm: disableSnap ? 1 : 5,
    })
    if (
      !this.scene.items.previewMove(this.draggingItemId, snapped.x, snapped.y, snapped.rotationDeg)
    ) {
      return
    }
    this.dragCurrentRotation = snapped.rotationDeg
    this.dragMoved =
      Math.abs(snapped.x - this.dragOriginalPos.x) > 1 ||
      Math.abs(snapped.y - this.dragOriginalPos.y) > 1 ||
      Math.abs(snapped.rotationDeg - this.dragOriginalRotation) > 0.1
    this.overlay.snapGuides = snapped.guides
    this.overlay.clearanceRulers = measureItemClearances(this.scene.doc, {
      ...draft,
      x: snapped.x,
      y: snapped.y,
      rotationDeg: snapped.rotationDeg,
    })
    this.overlay.clearanceHeightCm = orig.transform.z
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitItemSelection()
    this.labels.emitClearanceLabels()
  }
  finishHeight(e: PointerEvent) {
    if (this.itemHeightDrag?.pointerId !== e.pointerId) return
    const drag = this.itemHeightDrag
    this.itemHeightDrag = null
    this.overlay.activeItemHandleId = null
    this.dom.style.cursor = 'default'
    if (drag.moved && drag.currentValue !== drag.originalValue) {
      this.callbacks.onModifyItemCommit?.(
        drag.mode === 'elevation'
          ? { itemId: drag.itemId, z: drag.currentValue }
          : { itemId: drag.itemId, dimensions: { height: drag.currentValue } },
      )
    } else {
      this.scene.items.restorePreview(drag.itemId)
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
      this.labels.emitItemSelection()
    }
  }
  finish() {
    if (!this.draggingItemId) return
    const id = this.draggingItemId
    const entry = this.scene.items.entries.get(id)
    const rotated = Math.abs(this.dragCurrentRotation - this.dragOriginalRotation) > 0.1
    const finalRot = this.dragCurrentRotation
    this.draggingItemId = null
    this.overlay.snapGuides = []
    this.overlay.clearanceRulers = []
    this.overlay.clearanceHeightCm = 0
    this.dom.style.cursor = 'default'
    this.labels.emitClearanceLabels()
    if (this.pendingItemToggle) {
      this.pendingItemToggle = false
      this.callbacks.onSelectItem?.(id, true)
    } else if (entry && this.dragMoved) {
      if (rotated && this.callbacks.onModifyItemCommit) {
        this.callbacks.onModifyItemCommit({
          itemId: id,
          x: entry.item.transform.x,
          y: entry.item.transform.y,
          rotationDeg: finalRot,
        })
      } else {
        this.callbacks.onMoveItemCommit?.(id, entry.item.transform.x, entry.item.transform.y)
      }
    } else {
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
    }
    this.dragMoved = false
  }
}
