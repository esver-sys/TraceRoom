import { getCatalogItem } from '@traceroom/catalog'
import {
  type Vec2,
  localToWorld2D,
  measureItemClearances,
  normalizeAngleDeg,
  quantize,
} from '@traceroom/core'
import type { ModifyItemInput, SceneItem } from '@traceroom/schema'
import * as THREE from 'three'
import type { ViewportCamera } from '../../viewport/camera.js'
import type { ViewportLabels } from '../../viewport/labels.js'
import type { ViewportScene } from '../../viewport/scene.js'
import type { ItemResizeHandleId, ViewportCallbacks } from '../../viewport/types.js'
import type { ViewportRaycaster } from '../raycast.js'
import { type ComputedItemResizeHandle, computeItemResizeHandles } from './handles.js'

interface ItemResizeDrag {
  itemId: string
  handleId: ItemResizeHandleId
  sx: -1 | 0 | 1
  sy: -1 | 0 | 1
  anchorMode: 'opposite' | 'center' | 'wall_bottom'
  useWallFacePlane: boolean
  planeY: number
  anchorVertical: { x: number; y: number; z: number }
  originLocal: Vec2
  originY: number
  original: SceneItem
  minWidth: number
  maxWidth: number
  minDepth: number
  maxDepth: number
  minHeight: number
  maxHeight: number
  current: {
    x: number
    y: number
    z: number
    width: number
    depth: number
    height: number
  }
  moved: boolean
  pointerId: number
}

function clampValue(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

export class ItemResize {
  private readonly overlay
  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly labels: ViewportLabels,
    private readonly callbacks: ViewportCallbacks,
    private readonly ray: ViewportRaycaster,
  ) {
    this.overlay = scene.overlay
  }
  private itemResizeDrag: ItemResizeDrag | null = null
  pickSelectedItemResizeHandle(e: PointerEvent): {
    item: SceneItem
    handle: ComputedItemResizeHandle
  } | null {
    if (this.overlay.tool !== 'select') return null
    const itemId = this.overlay.selectedItemId
    if (!itemId || !this.scene.doc) return null
    const entry = this.scene.items.entries.get(itemId)
    if (!entry || !entry.group.visible || entry.item.locked) return null
    const rect = this.dom.getBoundingClientRect()
    const handles = computeItemResizeHandles(
      entry.item,
      this.camera.mode,
      this.camera.active,
      new THREE.Vector2(rect.width, rect.height),
      this.overlay.activeItemHandleId,
    )
    if (handles.length === 0) return null
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    let best: { handle: ComputedItemResizeHandle; distPx: number } | null = null
    for (const h of handles) {
      const d = Math.hypot(mx - h.pos.x, my - h.pos.y)
      if (d <= 10 && (!best || d < best.distPx)) {
        best = { handle: h, distPx: d }
      }
    }
    return best ? { item: entry.item, handle: best.handle } : null
  }

  beginItemResizeDrag(e: PointerEvent, item: SceneItem, handle: ComputedItemResizeHandle): boolean {
    const def = getCatalogItem(item.catalogId)
    if (!def) return false
    const anchorMode: ItemResizeDrag['anchorMode'] =
      handle.id === 'bottom'
        ? 'wall_bottom'
        : item.placementType === 'surface'
          ? 'center'
          : 'opposite'
    const useWallFacePlane = this.camera.mode === '3d' && item.placementType === 'wall_mounted'
    const anchorVertical = { x: item.transform.x, y: item.transform.z, z: item.transform.y }

    let originLocal: Vec2 = { x: 0, y: 0 }
    let originY = item.transform.z
    if (anchorMode === 'wall_bottom') {
      const hitY = this.ray.castOnVerticalPlane(e, anchorVertical)
      if (hitY === null) return false
      originY = hitY
    } else {
      const local = this.ray.castForItemResize(e, item, handle.planeY, useWallFacePlane)
      if (!local) return false
      originLocal = local
    }

    let maxWidth = def.constraints.maxWidth
    let maxDepth = def.constraints.maxDepth
    if (anchorMode === 'center' && item.host.type === 'item' && this.scene.doc) {
      const host = item.host
      const parent = this.scene.doc.items.find((i) => i.id === host.itemId)
      if (parent) {
        const relRot = Math.abs(
          normalizeAngleDeg(item.transform.rotationDeg - parent.transform.rotationDeg),
        )
        const swapped = Math.abs(relRot - 90) < 15 || Math.abs(relRot - 270) < 15
        const availW = Math.max(0, parent.dimensions.width / 2 - Math.abs(host.localX)) * 2
        const availD = Math.max(0, parent.dimensions.depth / 2 - Math.abs(host.localY)) * 2
        maxWidth = Math.max(
          item.dimensions.width,
          Math.min(maxWidth, quantize(swapped ? availD : availW, 0.5)),
        )
        maxDepth = Math.max(
          item.dimensions.depth,
          Math.min(maxDepth, quantize(swapped ? availW : availD, 0.5)),
        )
      }
    }

    this.itemResizeDrag = {
      itemId: item.id,
      handleId: handle.id,
      sx: handle.sx,
      sy: handle.sy,
      anchorMode,
      useWallFacePlane,
      planeY: handle.planeY,
      anchorVertical,
      originLocal,
      originY,
      original: structuredClone(item),
      minWidth: def.constraints.minWidth,
      maxWidth,
      minDepth: def.constraints.minDepth,
      maxDepth,
      minHeight: def.constraints.minHeight,
      maxHeight: def.constraints.maxHeight,
      current: {
        x: item.transform.x,
        y: item.transform.y,
        z: item.transform.z,
        width: item.dimensions.width,
        depth: item.dimensions.depth,
        height: item.dimensions.height,
      },
      moved: false,
      pointerId: e.pointerId,
    }
    this.overlay.activeItemHandleId = handle.id
    this.dom.style.cursor = handle.cursor
    this.labels.emitItemSelection()
    return true
  }

  get active() {
    return this.itemResizeDrag
  }
  cancel() {
    this.itemResizeDrag = null
  }
  move(e: PointerEvent) {
    if (!this.itemResizeDrag) return
    const drag = this.itemResizeDrag
    const orig = drag.original
    const step = e.shiftKey ? 1 : 5
    let nextX = orig.transform.x
    let nextY = orig.transform.y
    let nextZ = orig.transform.z
    let nextW = orig.dimensions.width
    let nextD = orig.dimensions.depth
    let nextH = orig.dimensions.height

    if (drag.anchorMode === 'wall_bottom') {
      const hitY = this.ray.castOnVerticalPlane(e, drag.anchorVertical)
      if (hitY === null) return
      const deltaY = hitY - drag.originY
      if (!drag.moved && Math.abs(deltaY) < 2) return
      const topY = orig.transform.z + orig.dimensions.height
      const maxH = Math.min(drag.maxHeight, topY)
      nextH = clampValue(quantize(orig.dimensions.height - deltaY, step), drag.minHeight, maxH)
      nextZ = quantize(Math.max(0, topY - nextH), 0.1)
    } else {
      const local = this.ray.castForItemResize(e, orig, drag.planeY, drag.useWallFacePlane)
      if (!local) return
      const dlx = local.x - drag.originLocal.x
      const dly = local.y - drag.originLocal.y
      if (!drag.moved && Math.hypot(dlx, dly) < 2) return
      const axisDeadzone = e.shiftKey ? 0.5 : 2.5
      if (drag.anchorMode === 'center') {
        if (drag.sx !== 0 && Math.abs(2 * dlx) >= axisDeadzone) {
          nextW = clampValue(
            quantize(orig.dimensions.width + 2 * drag.sx * dlx, step),
            drag.minWidth,
            drag.maxWidth,
          )
        }
        if (drag.sy !== 0 && Math.abs(2 * dly) >= axisDeadzone) {
          nextD = clampValue(
            quantize(orig.dimensions.depth + 2 * drag.sy * dly, step),
            drag.minDepth,
            drag.maxDepth,
          )
        }
      } else {
        if (drag.sx !== 0 && Math.abs(dlx) >= axisDeadzone) {
          nextW = clampValue(
            quantize(orig.dimensions.width + drag.sx * dlx, step),
            drag.minWidth,
            drag.maxWidth,
          )
        }
        if (drag.sy !== 0 && Math.abs(dly) >= axisDeadzone) {
          nextD = clampValue(
            quantize(orig.dimensions.depth + drag.sy * dly, step),
            drag.minDepth,
            drag.maxDepth,
          )
        }
        const shiftLocalX = (drag.sx * (nextW - orig.dimensions.width)) / 2
        const shiftLocalY = (drag.sy * (nextD - orig.dimensions.depth)) / 2
        const center = localToWorld2D(
          { x: orig.transform.x, y: orig.transform.y },
          orig.transform.rotationDeg,
          shiftLocalX,
          shiftLocalY,
        )
        nextX = quantize(center.x, 0.1)
        nextY = quantize(center.y, 0.1)
      }
    }

    drag.moved = true
    if (
      nextX === drag.current.x &&
      nextY === drag.current.y &&
      nextZ === drag.current.z &&
      nextW === drag.current.width &&
      nextD === drag.current.depth &&
      nextH === drag.current.height
    ) {
      return
    }
    drag.current = { x: nextX, y: nextY, z: nextZ, width: nextW, depth: nextD, height: nextH }
    this.scene.items.previewResize(drag.itemId, drag.current)
    if (this.scene.doc) {
      const surfaceHostId = orig.host.type === 'item' ? orig.host.itemId : undefined
      this.overlay.clearanceRulers = measureItemClearances(
        this.scene.doc,
        {
          id: orig.id,
          catalogId: orig.catalogId,
          placementType: orig.placementType,
          dimensions: { width: nextW, depth: nextD, height: nextH },
          x: nextX,
          y: nextY,
          z: nextZ,
          rotationDeg: orig.transform.rotationDeg,
        },
        { surfaceHostId },
      )
      this.overlay.clearanceHeightCm = nextZ
    }
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitItemSelection()
    this.labels.emitClearanceLabels()
  }
  finish(e: PointerEvent) {
    if (this.itemResizeDrag?.pointerId !== e.pointerId) return
    const drag = this.itemResizeDrag
    this.itemResizeDrag = null
    this.overlay.activeItemHandleId = null
    this.overlay.clearanceRulers = []
    this.overlay.clearanceHeightCm = 0
    this.dom.style.cursor = 'default'
    const orig = drag.original
    const widthChanged = drag.current.width !== orig.dimensions.width
    const depthChanged = drag.current.depth !== orig.dimensions.depth
    const heightChanged = drag.current.height !== orig.dimensions.height
    const xChanged = Math.abs(drag.current.x - orig.transform.x) > 1e-3
    const yChanged = Math.abs(drag.current.y - orig.transform.y) > 1e-3
    const zChanged = Math.abs(drag.current.z - orig.transform.z) > 1e-3
    this.labels.emitClearanceLabels()
    if (
      drag.moved &&
      (widthChanged || depthChanged || heightChanged || xChanged || yChanged || zChanged)
    ) {
      const dimensions: NonNullable<ModifyItemInput['dimensions']> = {
        ...(widthChanged ? { width: drag.current.width } : {}),
        ...(depthChanged ? { depth: drag.current.depth } : {}),
        ...(heightChanged ? { height: drag.current.height } : {}),
      }
      const input: ModifyItemInput = {
        itemId: drag.itemId,
        ...(xChanged ? { x: drag.current.x } : {}),
        ...(yChanged ? { y: drag.current.y } : {}),
        ...(zChanged ? { z: drag.current.z } : {}),
        ...(Object.keys(dimensions).length > 0 ? { dimensions } : {}),
      }
      this.callbacks.onModifyItemCommit?.(input)
    } else {
      this.scene.items.restorePreview(drag.itemId)
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
      this.labels.emitItemSelection()
    }
  }
}
