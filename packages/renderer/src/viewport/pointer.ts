import { getCatalogItem } from '@traceroom/catalog'
import {
  type ItemPlacementDraft,
  type Vec2,
  type WallGeometry,
  createItemPreviewDraft,
  dist,
  getCollinearChainGeometry,
  getCollinearWallIds,
  isSurfaceHostItem,
  localToWorld2D,
  measureItemClearances,
  normalizeAngleDeg,
  previewSelectionMove,
  quantize,
  snapItemPlacement,
  snapMeasurePoint,
} from '@traceroom/core'
import type {
  ModifyItemInput,
  MoveSelectionInput,
  Opening,
  PlaceAtPositionInput,
  SceneItem,
} from '@traceroom/schema'
import * as THREE from 'three'
import { nearestWall, pickOpening, wallCornerHandles } from '../plan-interaction.js'
import { CUTAWAY_HEIGHT } from '../wall-layer.js'
import { objectsInBox } from './box-selection.js'
import type { ViewportCamera } from './camera.js'
import { type ComputedItemResizeHandle, computeItemResizeHandles } from './item-handles.js'
import type { ViewportLabels } from './labels.js'
import { type ComputedOpeningResizeHandle, computeOpeningResizeHandles } from './opening-handles.js'
import type { PlanEditor } from './plan-editor.js'
import type { ViewportScene } from './scene.js'
import {
  type ItemPlacementPreview,
  type ItemResizeHandleId,
  type ViewportCallbacks,
  type WallSelectOptions,
  isItemPlacementTool,
  isWallDrawTool,
} from './types.js'

type Pending3DPick =
  | { kind: 'opening'; id: string }
  | { kind: 'wall'; id: string; drag?: { geom: WallGeometry; origin: Vec2; planeY: number } }
  | { kind: 'room'; id: string | null }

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

function worldToItemLocal2D(item: SceneItem, pt: Vec2): Vec2 {
  return localToWorld2D(
    { x: 0, y: 0 },
    -item.transform.rotationDeg,
    pt.x - item.transform.x,
    pt.y - item.transform.y,
  )
}

function clampValue(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

export class ViewportPointer {
  private readonly raycaster = new THREE.Raycaster()
  private groupDrag: {
    pointerId: number
    clientX: number
    clientY: number
    origin: Vec2
    planeY: number
    hit: { kind: 'wall' | 'item' | 'opening'; id: string }
    input: MoveSelectionInput
    moved: boolean
  } | null = null
  private boxStart: {
    pointerId: number
    clientX: number
    clientY: number
    roomId: string | null
    additive: boolean
  } | null = null
  private pendingItemToggle = false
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
  private dragOriginalRotation = 0
  private dragCurrentRotation = 0
  private dragMoved = false
  private snappingEnabled = true
  private placementRotationDeg = 0
  private placementManualRotated = false
  private lastPlacementRawPos: Vec2 | null = null
  private lastPlacementShift = false
  private itemHeightDrag: ItemHeightDrag | null = null
  private itemResizeDrag: ItemResizeDrag | null = null
  private lastWallClick3D: { id: string; time: number; x: number; y: number } | null = null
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

  private setRayFromEvent(e: Pick<PointerEvent, 'clientX' | 'clientY'>): void {
    const rect = this.dom.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.camera.active.updateMatrixWorld()
    this.scene.scene.updateMatrixWorld()
    this.raycaster.setFromCamera(ndc, this.camera.active)
  }

  // Furniture, floor and plan picking share the same ray for a pointer event.
  private castPointerAtY(e: Pick<PointerEvent, 'clientX' | 'clientY'>, y = 0): Vec2 | null {
    this.setRayFromEvent(e)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y)
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null
    return { x: hit.x, y: hit.z }
  }

  private castPointer(e: Pick<PointerEvent, 'clientX' | 'clientY'>): Vec2 | null {
    return this.castPointerAtY(e, 0)
  }

  private castPointerOnVerticalPlane(
    e: PointerEvent,
    anchor: { x: number; y: number; z: number },
  ): number | null {
    this.setRayFromEvent(e)
    const camPos = this.camera.active.position
    const normal = new THREE.Vector3(camPos.x - anchor.x, 0, camPos.z - anchor.z)
    if (normal.lengthSq() < 1e-4) normal.set(0, 0, 1)
    else normal.normalize()
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      new THREE.Vector3(anchor.x, anchor.y, anchor.z),
    )
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null
    return hit.y
  }

  private castPointerOnWallPlane(
    e: PointerEvent,
    geom: WallGeometry,
  ): { along: number; y: number } | null {
    this.setRayFromEvent(e)
    const normal = new THREE.Vector3(geom.frontNormal.x, 0, geom.frontNormal.y)
    if (Math.abs(this.raycaster.ray.direction.dot(normal)) < 0.08) return null
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      new THREE.Vector3(geom.start.x, 0, geom.start.y),
    )
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null
    const along = (hit.x - geom.start.x) * geom.tangent.x + (hit.z - geom.start.y) * geom.tangent.y
    return { along, y: hit.y }
  }

  private castPointerAlongWall(
    e: PointerEvent,
    geom: WallGeometry,
    planeY: number,
    useWallPlane: boolean,
  ): number | null {
    if (useWallPlane) {
      const wallHit = this.castPointerOnWallPlane(e, geom)
      if (wallHit) return wallHit.along
    }
    const world = this.castPointerAtY(e, planeY)
    if (!world) return null
    return (world.x - geom.start.x) * geom.tangent.x + (world.y - geom.start.y) * geom.tangent.y
  }

  private castPointerOnItemFace(e: PointerEvent, item: SceneItem): Vec2 | null {
    this.setRayFromEvent(e)
    const front = localToWorld2D({ x: 0, y: 0 }, item.transform.rotationDeg, 0, 1)
    const normal = new THREE.Vector3(front.x, 0, front.y)
    if (Math.abs(this.raycaster.ray.direction.dot(normal)) < 0.08) return null
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      new THREE.Vector3(item.transform.x, item.transform.z, item.transform.y),
    )
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null
    return worldToItemLocal2D(item, { x: hit.x, y: hit.z })
  }

  private castPointerForItemResize(
    e: PointerEvent,
    item: SceneItem,
    planeY: number,
    useWallFacePlane: boolean,
  ): Vec2 | null {
    if (useWallFacePlane) {
      const faceLocal = this.castPointerOnItemFace(e, item)
      if (faceLocal) return faceLocal
    }
    const world = this.castPointerAtY(e, planeY)
    return world ? worldToItemLocal2D(item, world) : null
  }

  private screenOffsetToWorld3D(e: PointerEvent, p: THREE.Vector3): Vec2 | null {
    const rect = this.dom.getBoundingClientRect()
    this.camera.active.updateMatrixWorld()
    const v = p.clone().project(this.camera.active)
    if (v.z > 1) return null
    const sx = ((v.x + 1) * rect.width) / 2
    const sy = ((1 - v.y) * rect.height) / 2
    return { x: e.clientX - rect.left - sx, y: e.clientY - rect.top - sy }
  }

  private hitHeightPill(e: PointerEvent, p: THREE.Vector3): boolean {
    const off = this.screenOffsetToWorld3D(e, p)
    return off !== null && Math.abs(off.x) <= 52 && Math.abs(off.y) <= 16
  }

  private pickSelectedWallHeightHandle3D(e: PointerEvent): {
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
      return this.hitHeightPill(e, new THREE.Vector3(anchor.x, anchor.y, anchor.z))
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
    return this.hitHeightPill(e, new THREE.Vector3(anchor.x, anchor.y, anchor.z))
      ? { wallIds: [...wallIds], anchor, originalHeight }
      : null
  }

  private pickSelectedWallHandle3D(
    e: PointerEvent,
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
      const off = this.screenOffsetToWorld3D(e, new THREE.Vector3(corner.x, planeY, corner.y))
      if (!off) continue
      const d = Math.hypot(off.x, off.y)
      if (d <= bestDistance) {
        best = candidate
        bestDistance = d
      }
    }
    return best
  }

  private pickSelectedOpeningHeightHandle3D(
    e: PointerEvent,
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
    return this.hitHeightPill(e, new THREE.Vector3(anchor.x, anchor.y, anchor.z))
      ? { opening, geom, anchor }
      : null
  }

  private pickSelectedOpeningResizeHandle(e: PointerEvent): {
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
      const hitY = this.castPointerOnVerticalPlane(e, anchor)
      if (hitY === null) return false
      this.plan.beginOpeningBottomDrag3D(hit.opening, hit.geom, anchor, hitY, e.pointerId)
      return true
    }
    const useWallPlane = this.camera.mode === '3d' && !hit.isCutaway
    const originAlong = this.castPointerAlongWall(e, hit.geom, hit.handle.planeY, useWallPlane)
    if (originAlong === null) return false
    this.plan.beginOpeningWidthDrag(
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

  private pickSelectedItemHeightHandle3D(e: PointerEvent): {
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
    if (!this.hitHeightPill(e, anchor)) return null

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

  private pickSelectedItemResizeHandle(e: PointerEvent): {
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

  private beginItemResizeDrag(
    e: PointerEvent,
    item: SceneItem,
    handle: ComputedItemResizeHandle,
  ): boolean {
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
      const hitY = this.castPointerOnVerticalPlane(e, anchorVertical)
      if (hitY === null) return false
      originY = hitY
    } else {
      const local = this.castPointerForItemResize(e, item, handle.planeY, useWallFacePlane)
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

  public setSnappingEnabled(enabled: boolean): void {
    this.snappingEnabled = enabled
    if (isItemPlacementTool(this.overlay.tool) && this.lastPlacementRawPos) {
      this.updateItemPlacementPreview(this.lastPlacementRawPos, this.lastPlacementShift)
    }
  }

  public resetPlacementRotation(): void {
    this.placementRotationDeg = 0
    this.placementManualRotated = false
    this.lastPlacementRawPos = null
    this.lastPlacementShift = false
  }

  public rotatePlacementPreview(deltaDeg = 90): boolean {
    if (!isItemPlacementTool(this.overlay.tool)) return false
    const currentRot = this.overlay.itemPlacementPreview?.rotationDeg ?? this.placementRotationDeg
    this.placementRotationDeg = normalizeAngleDeg(currentRot + deltaDeg)
    this.placementManualRotated = true
    if (this.lastPlacementRawPos) {
      this.updateItemPlacementPreview(this.lastPlacementRawPos, this.lastPlacementShift)
    }
    return true
  }

  public clearDynamicOverlays(): void {
    const hadGuides = this.overlay.snapGuides.length > 0
    const hadRulers = this.overlay.clearanceRulers.length > 0
    const hadPreview = this.overlay.itemPlacementPreview !== null
    this.overlay.snapGuides = []
    this.overlay.clearanceRulers = []
    this.overlay.clearanceHeightCm = 0
    this.overlay.itemPlacementPreview = null
    if (hadPreview) this.callbacks.onItemPlacementPreviewChange?.(null)
    if (hadRulers) this.labels.emitClearanceLabels()
    if (hadGuides || hadRulers || hadPreview) {
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
    }
  }

  private castPointerForItemPlacement(e: PointerEvent, catalogId: string): Vec2 | null {
    const def = getCatalogItem(catalogId)
    if (!def) return this.castPointer(e)
    if (this.camera.mode === '3d') {
      if (def.placementType === 'surface' && this.scene.doc) {
        this.setRayFromEvent(e)
        const hit = this.scene.items.pickHit(this.raycaster)
        if (hit) {
          const item = this.scene.doc.items.find((i) => i.id === hit.id)
          if (item && isSurfaceHostItem(item)) {
            return { x: hit.point.x, y: hit.point.z }
          }
        }
        return this.castPointerAtY(e, 75) ?? this.castPointer(e)
      }
      if (def.placementType === 'wall_mounted') {
        return this.castPointerAtY(e, def.defaultElevation ?? 120) ?? this.castPointer(e)
      }
    }
    return this.castPointer(e)
  }

  private updateItemPlacementPreview(raw: Vec2, shiftKey: boolean): ItemPlacementPreview | null {
    const tool = this.overlay.tool
    if (!this.scene.doc || !isItemPlacementTool(tool)) return null
    const def = getCatalogItem(tool.catalogId)
    if (!def) return null
    const draft = createItemPreviewDraft(tool.catalogId, raw.x, raw.y, this.placementRotationDeg)
    if (!draft) return null

    this.lastPlacementRawPos = raw
    this.lastPlacementShift = shiftKey

    const disableSnap = !this.snappingEnabled || shiftKey
    const isWallType =
      def.placementType === 'wall_floor' ||
      def.placementType === 'wall_mounted' ||
      def.placementType === 'corner'
    const snapped = snapItemPlacement(this.scene.doc, draft, {
      disableSnap,
      autoRotateToWall: isWallType && !this.placementManualRotated && !disableSnap,
      wallSnapThresholdCm: isWallType ? 20 : 12,
      alignSnapThresholdCm: 6,
      preferredSurfaceHostId: tool.preferredSurfaceHostId,
      gridStepCm: disableSnap ? 1 : 5,
    })

    const preview: ItemPlacementPreview = {
      catalogId: def.id,
      name: def.name,
      x: snapped.x,
      y: snapped.y,
      z: snapped.z,
      rotationDeg: snapped.rotationDeg,
      dimensions: draft.dimensions,
      roomId: snapped.roomId,
      host: snapped.host,
      snappedWall: snapped.snappedWall,
      snappedCorner: snapped.snappedCorner,
      snappedAlign: snapped.snappedAlign,
      error: snapped.error,
      blockingError: snapped.blockingError,
    }

    const finalDraft: ItemPlacementDraft = {
      ...draft,
      x: snapped.x,
      y: snapped.y,
      z: snapped.z,
      rotationDeg: snapped.rotationDeg,
    }
    const surfaceHostId = snapped.host.type === 'item' ? snapped.host.itemId : undefined
    this.overlay.itemPlacementPreview = preview
    this.overlay.snapGuides = snapped.guides
    this.overlay.clearanceRulers =
      def.placementType === 'surface' && !surfaceHostId
        ? []
        : measureItemClearances(this.scene.doc, finalDraft, { surfaceHostId })
    this.overlay.clearanceHeightCm = snapped.z
    this.dom.style.cursor = preview.blockingError ? 'not-allowed' : 'crosshair'
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.callbacks.onItemPlacementPreviewChange?.(preview)
    this.labels.emitClearanceLabels()
    return preview
  }

  private updateMeasurePreview(pt: Vec2, shiftKey: boolean): void {
    if (!this.scene.doc || this.overlay.tool !== 'measure') return
    const anchor =
      this.overlay.measureStart && !this.overlay.measureLocked ? this.overlay.measureStart : null
    const snapRadius = Math.max(8, Math.min(20, 12 * this.camera.planCmPerPixel))
    const snapped = snapMeasurePoint(this.scene.doc, pt, anchor, shiftKey, snapRadius)
    this.overlay.measureSnapPoint = snapped.snapped ? snapped.point : null
    this.overlay.measureSnapKind = snapped.snapKind
    if (anchor) {
      this.overlay.measureEnd = snapped.point
    }
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitMeasureProjection()
  }

  private handleMeasureClick(pt: Vec2, shiftKey: boolean): void {
    if (!this.scene.doc || this.overlay.tool !== 'measure') return
    const anchor =
      this.overlay.measureStart && !this.overlay.measureLocked ? this.overlay.measureStart : null
    const snapRadius = Math.max(8, Math.min(20, 12 * this.camera.planCmPerPixel))
    const snapped = snapMeasurePoint(this.scene.doc, pt, anchor, shiftKey, snapRadius)
    this.overlay.measureSnapPoint = snapped.snapped ? snapped.point : null
    this.overlay.measureSnapKind = snapped.snapKind

    if (!this.overlay.measureStart || this.overlay.measureLocked) {
      this.overlay.measureStart = snapped.point
      this.overlay.measureEnd = snapped.point
      this.overlay.measureLocked = false
    } else if (dist(this.overlay.measureStart, snapped.point) >= 1) {
      this.overlay.measureEnd = snapped.point
      this.overlay.measureLocked = true
    } else {
      this.overlay.measureStart = null
      this.overlay.measureEnd = null
      this.overlay.measureLocked = false
    }
    this.overlay.rebuild(this.scene.doc, this.camera.mode)
    this.labels.emitMeasureProjection()
  }

  public cancelBoxSelection(): boolean {
    if (!this.boxStart) return false
    this.boxStart = null
    this.callbacks.onSelectionBoxChange?.(null)
    this.dom.style.cursor = 'default'
    return true
  }

  // Pure wall selections have their own corner/height handles in PlanEditor.
  // Delay narrowing a mixed selection until release so a drag keeps all members.
  private beginGroupDrag(e: PointerEvent, pt: Vec2): boolean {
    const { selectedWallIds, selectedItemIds, selectedOpeningIds } = this.overlay
    const count = selectedItemIds.length + selectedOpeningIds.length
    const doc = this.scene.doc
    if (!doc || !count || count + selectedWallIds.length < 2) return false
    const item = this.scene.items.pickHit(this.raycaster)
    let hit: NonNullable<typeof this.groupDrag>['hit'] | undefined
    let planeY = 0
    if (this.camera.mode === '3d') {
      const wall = this.scene.walls.pick3D(this.raycaster, doc.openings, pt)
      const picked =
        item && (!wall || item.distance <= wall.distance)
          ? { kind: 'item' as const, ...item }
          : wall
      if (!picked) return false
      hit = picked
      planeY = this.raycaster.ray.at(picked.distance, new THREE.Vector3()).y
    } else {
      const entries = this.scene.walls.entries
      const scale = this.camera.planCmPerPixel
      const op = pickOpening(entries, doc.openings, pt, scale)?.opening
      if (op) hit = { kind: 'opening', id: op.id }
      else if (item) hit = { kind: 'item', id: item.id }
      else {
        const wall = nearestWall(entries, pt, 4 * scale)?.geom.wall
        if (wall) hit = { kind: 'wall', id: wall.id }
      }
    }
    if (!hit) return false
    const ids =
      hit.kind === 'item'
        ? selectedItemIds
        : hit.kind === 'opening'
          ? selectedOpeningIds
          : selectedWallIds
    if (!ids.includes(hit.id)) return false
    const origin = planeY ? this.castPointerAtY(e, planeY) : pt
    if (!origin) return false
    this.groupDrag = {
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      origin,
      planeY,
      hit,
      moved: false,
      input: { selectedWallIds, selectedItemIds, selectedOpeningIds, translation: { x: 0, y: 0 } },
    }
    this.dom.style.cursor = 'grabbing'
    return true
  }

  private moveGroup(e: PointerEvent): void {
    const drag = this.groupDrag
    const doc = this.scene.doc
    if (!doc || !drag || drag.pointerId !== e.pointerId) return
    if (!drag.moved && Math.hypot(e.clientX - drag.clientX, e.clientY - drag.clientY) < 4) return
    const pt = this.castPointerAtY(e, drag.planeY)
    if (!pt) return
    drag.moved = true
    drag.input.translation = {
      x: quantize(pt.x - drag.origin.x, 0.5),
      y: quantize(pt.y - drag.origin.y, 0.5),
    }
    try {
      const { next, delta, wallIds } = previewSelectionMove(doc, drag.input)
      this.overlay.translation = delta
      this.overlay.wallPreview = next
      this.overlay.previewWallIds = wallIds
      this.overlay.wallError = null
      this.scene.items.previewTransforms(next)
    } catch (error) {
      this.overlay.translation = undefined
      this.overlay.wallPreview = null
      this.overlay.previewWallIds = null
      this.overlay.wallError = error instanceof Error ? error.message : '无法移动所选对象'
      this.scene.items.previewTransforms(doc)
    }
    this.dom.style.cursor = this.overlay.wallError ? 'not-allowed' : 'grabbing'
    this.overlay.rebuild(doc, this.camera.mode)
    this.labels.emitRoomLabels()
  }

  public cancelItemInteraction(): boolean {
    if (this.groupDrag) {
      this.groupDrag = null
      this.overlay.translation = undefined
      this.overlay.wallPreview = null
      this.overlay.previewWallIds = null
      this.overlay.wallError = null
      if (this.scene.doc) this.scene.items.previewTransforms(this.scene.doc)
      this.dom.style.cursor = 'default'
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
      this.labels.emitRoomLabels()
      return true
    }
    if (this.cancelBoxSelection()) return true
    this.pendingItemToggle = false
    const id = this.itemHeightDrag?.itemId ?? this.itemResizeDrag?.itemId ?? this.draggingItemId
    if (id) {
      this.itemHeightDrag = null
      this.itemResizeDrag = null
      this.draggingItemId = null
      this.dragMoved = false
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
      this.clearDynamicOverlays()
      this.resetPlacementRotation()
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
    this.lastWallClick3D = null
    this.plan.clearLastWallClick()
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
    this.lastWallClick3D = null
    this.plan.clearLastWallClick()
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
      this.groupDrag ||
      this.boxStart ||
      this.draggingItemId ||
      this.plan.activePointerId !== undefined ||
      this.itemHeightDrag !== null ||
      this.itemResizeDrag !== null
    )
      return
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
    if (isItemPlacementTool(this.overlay.tool)) {
      const placePt = this.castPointerForItemPlacement(e, this.overlay.tool.catalogId)
      if (!placePt) return
      const preview = this.updateItemPlacementPreview(placePt, e.shiftKey)
      if (preview && !preview.blockingError) {
        const input: PlaceAtPositionInput = {
          catalogId: preview.catalogId,
          ...(preview.roomId ? { roomId: preview.roomId } : {}),
          ...(preview.host.type === 'item' ? { surfaceHostId: preview.host.itemId } : {}),
          x: preview.x,
          y: preview.y,
          z: preview.z,
          rotationDeg: preview.rotationDeg,
          dimensions: preview.dimensions,
        }
        this.clearDynamicOverlays()
        this.resetPlacementRotation()
        this.callbacks.onPlaceItemCommit?.(input)
      }
      return
    }
    const pt = this.castPointer(e)
    if (this.overlay.tool === 'measure') {
      if (pt) this.handleMeasureClick(pt, e.shiftKey)
      return
    }
    if (isWallDrawTool(this.overlay.tool)) {
      if (pt) this.plan.drawPoint(pt, e.shiftKey)
      return
    }
    if (pt && !e.shiftKey && this.overlay.tool === 'select' && this.beginGroupDrag(e, pt)) return
    if (this.camera.mode === '2d') {
      const itemResizeHit = this.pickSelectedItemResizeHandle(e)
      if (itemResizeHit && this.beginItemResizeDrag(e, itemResizeHit.item, itemResizeHit.handle)) {
        return
      }
      const openingResizeHit = this.pickSelectedOpeningResizeHandle(e)
      if (openingResizeHit && this.beginOpeningResizeHandleDrag(e, openingResizeHit)) {
        return
      }
      if (!pt || this.plan.beginEdit(pt, e.pointerId, e.shiftKey)) return
    }

    if (this.camera.mode === '3d') {
      const wallHeightHit = this.pickSelectedWallHeightHandle3D(e)
      if (wallHeightHit) {
        const hitY = this.castPointerOnVerticalPlane(e, wallHeightHit.anchor)
        if (hitY !== null) {
          this.lastWallClick3D = null
          this.plan.beginWallHeightDrag3D(
            wallHeightHit.wallIds,
            wallHeightHit.anchor,
            hitY,
            wallHeightHit.originalHeight,
            e.pointerId,
          )
          return
        }
      }

      const handleHit = this.pickSelectedWallHandle3D(e)
      if (handleHit) {
        const pt3d = this.castPointerAtY(e, handleHit.planeY)
        if (pt3d) {
          this.lastWallClick3D = null
          this.plan.beginCornerDrag(
            handleHit.geom,
            handleHit.corner,
            pt3d,
            e.pointerId,
            handleHit.planeY,
          )
          return
        }
      }

      const openingHeightHit = this.pickSelectedOpeningHeightHandle3D(e)
      if (openingHeightHit) {
        const hitY = this.castPointerOnVerticalPlane(e, openingHeightHit.anchor)
        if (hitY !== null) {
          this.plan.beginOpeningHeightDrag3D(
            openingHeightHit.opening,
            openingHeightHit.geom,
            openingHeightHit.anchor,
            hitY,
            e.pointerId,
          )
          return
        }
      }

      const openingResizeHit = this.pickSelectedOpeningResizeHandle(e)
      if (openingResizeHit && this.beginOpeningResizeHandleDrag(e, openingResizeHit)) {
        return
      }

      const itemHeightHit = this.pickSelectedItemHeightHandle3D(e)
      if (itemHeightHit) {
        const hitY = this.castPointerOnVerticalPlane(e, itemHeightHit.anchor)
        if (hitY !== null) {
          this.itemHeightDrag = {
            ...itemHeightHit,
            originY: hitY,
            currentValue: itemHeightHit.originalValue,
            moved: false,
            pointerId: e.pointerId,
          }
          this.overlay.activeItemHandleId = 'vertical'
          dom.style.cursor = 'ns-resize'
          this.labels.emitItemSelection()
          return
        }
      }

      const itemResizeHit = this.pickSelectedItemResizeHandle(e)
      if (itemResizeHit && this.beginItemResizeDrag(e, itemResizeHit.item, itemResizeHit.handle)) {
        return
      }
    }

    const itemHit = this.scene.items.pickHit(this.raycaster)
    const wallOrOpeningHit =
      this.camera.mode === '3d'
        ? this.scene.walls.pick3D(this.raycaster, this.scene.doc?.openings ?? [], pt)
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
          const wallHit = this.castPointerOnWallPlane(e, geom)
          if (wallHit) {
            this.plan.beginOpeningWallPlaneDrag3D(op, geom, wallHit, e.pointerId)
            return
          }
        }
        const dragY = isCutaway ? CUTAWAY_HEIGHT / 2 : op.sillHeight + op.height / 2
        const pt3d = this.castPointerAtY(e, dragY)
        if (pt3d) {
          this.plan.beginOpeningDrag3D(op, geom, pt3d, e.pointerId, dragY)
          return
        }
      }
    }

    if (itemHit !== null && (!wallOrOpeningHit || itemHit.distance <= wallOrOpeningHit.distance)) {
      this.lastWallClick3D = null
      this.plan.clearLastWallClick()
      const itemId = itemHit.id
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
        dom.style.cursor = 'move'
      }
      return
    }

    if (this.camera.mode === '2d' && pt && this.plan.beginWall(pt, e.pointerId, e.shiftKey)) return

    const clickedRoomId = this.scene.floors.pickRoom(this.raycaster)
    if (this.camera.mode === '3d') {
      this.isOrbiting = true
      this.orbitMoved = false
      this.orbitStartClient.set(e.clientX, e.clientY)
      this.camera.startOrbit()
      this.pending3DPick = wallOrOpeningHit
        ? { kind: wallOrOpeningHit.kind, id: wallOrOpeningHit.id }
        : { kind: 'room', id: clickedRoomId }
      if (
        !e.shiftKey &&
        this.pending3DPick?.kind === 'wall' &&
        wallOrOpeningHit &&
        this.overlay.editableWallIds.includes(wallOrOpeningHit.id)
      ) {
        const geom = this.scene.walls.entries.find(
          (entry) => entry.wallId === wallOrOpeningHit.id,
        )?.geom
        // Keep the pointer on the picked horizontal plane so a tall wall
        // moves at the same screen speed as the pointer.
        const hit = this.raycaster.ray.at(wallOrOpeningHit.distance, new THREE.Vector3())
        if (geom) this.pending3DPick.drag = { geom, origin: { x: hit.x, y: hit.z }, planeY: hit.y }
      }
      dom.style.cursor = 'grab'
      return
    }
    if (this.callbacks.onSelectBox) {
      this.boxStart = {
        pointerId: e.pointerId,
        clientX: e.clientX,
        clientY: e.clientY,
        roomId: clickedRoomId,
        additive: e.shiftKey,
      }
    } else this.selectRoom(clickedRoomId)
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
    if (this.groupDrag) {
      this.moveGroup(e)
      return
    }
    if (this.boxStart) {
      const start = this.boxStart
      if (start.pointerId !== e.pointerId) return
      const width = Math.abs(start.clientX - e.clientX)
      const height = Math.abs(start.clientY - e.clientY)
      const rect = this.dom.getBoundingClientRect()
      this.callbacks.onSelectionBoxChange?.(
        Math.max(width, height) < 4
          ? null
          : {
              left: Math.min(start.clientX, e.clientX) - rect.left,
              top: Math.min(start.clientY, e.clientY) - rect.top,
              width,
              height,
            },
      )
      return
    }
    const owner =
      this.itemResizeDrag?.pointerId ?? this.itemHeightDrag?.pointerId ?? this.plan.activePointerId
    if (owner !== undefined && e.pointerId !== owner) return

    if (this.itemResizeDrag) {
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
        const hitY = this.castPointerOnVerticalPlane(e, drag.anchorVertical)
        if (hitY === null) return
        const deltaY = hitY - drag.originY
        if (!drag.moved && Math.abs(deltaY) < 2) return
        const topY = orig.transform.z + orig.dimensions.height
        const maxH = Math.min(drag.maxHeight, topY)
        nextH = clampValue(quantize(orig.dimensions.height - deltaY, step), drag.minHeight, maxH)
        nextZ = quantize(Math.max(0, topY - nextH), 0.1)
      } else {
        const local = this.castPointerForItemResize(e, orig, drag.planeY, drag.useWallFacePlane)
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
      return
    }

    if (this.itemHeightDrag) {
      const hitY = this.castPointerOnVerticalPlane(e, this.itemHeightDrag.anchor)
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
      return
    }

    if (this.plan.draggingWall) {
      if (this.plan.draggingWallHeight) {
        const anchor = this.plan.wallHeightAnchor
        if (anchor) {
          this.plan.moveWallHeightPreview(this.castPointerOnVerticalPlane(e, anchor), e.shiftKey)
        }
      } else {
        this.plan.moveWallPreview(this.castPointerAtY(e, this.plan.dragPlaneY), e.shiftKey)
      }
      return
    }

    if (this.plan.draggingOpening) {
      const mode = this.plan.openingDragMode
      if (mode === 'height') {
        const anchor = this.plan.openingHeightAnchor
        if (anchor) {
          this.plan.moveOpeningHeightPreview(this.castPointerOnVerticalPlane(e, anchor), e.shiftKey)
        }
      } else if (mode === 'bottom') {
        const anchor = this.plan.openingHeightAnchor
        if (anchor) {
          this.plan.moveOpeningBottomPreview(this.castPointerOnVerticalPlane(e, anchor), e.shiftKey)
        }
      } else if (mode === 'width') {
        const geom = this.plan.openingDragGeom
        if (geom) {
          this.plan.moveOpeningWidthPreview(
            this.castPointerAlongWall(
              e,
              geom,
              this.plan.dragPlaneY,
              this.plan.openingWidthUseWallPlane,
            ),
            e.shiftKey,
          )
        }
      } else if (mode === 'wall_plane') {
        const geom = this.plan.openingDragGeom
        if (geom) {
          this.plan.moveOpeningWallPlanePreview(this.castPointerOnWallPlane(e, geom), e.shiftKey)
        }
      } else {
        this.plan.moveOpeningPreview(this.castPointerAtY(e, this.plan.dragPlaneY))
      }
      return
    }

    if (this.isOrbiting && this.camera.mode === '3d') {
      const dx = e.clientX - this.orbitStartClient.x
      const dy = e.clientY - this.orbitStartClient.y
      if (this.pending3DPick?.kind === 'wall' && this.pending3DPick.drag) {
        if (Math.hypot(dx, dy) <= 3) return
        const { geom, origin, planeY } = this.pending3DPick.drag
        this.pending3DPick = null
        this.isOrbiting = false
        this.lastWallClick3D = null
        this.plan.beginWallDrag(geom, origin, e.pointerId, planeY)
        this.plan.moveWallPreview(this.castPointerAtY(e, planeY))
        return
      }
      if (Math.hypot(dx, dy) > 3) {
        this.orbitMoved = true
        this.lastWallClick3D = null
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

    if (isItemPlacementTool(this.overlay.tool)) {
      const placePt = this.castPointerForItemPlacement(e, this.overlay.tool.catalogId)
      if (placePt) this.updateItemPlacementPreview(placePt, e.shiftKey)
      return
    }

    if (this.overlay.tool === 'measure') {
      const pt = this.castPointer(e)
      if (pt) this.updateMeasurePreview(pt, e.shiftKey)
      return
    }

    if (this.camera.mode === '2d' && !isWallDrawTool(this.overlay.tool) && !this.draggingItemId) {
      const resizeHover = this.pickSelectedItemResizeHandle(e)
      if (resizeHover) {
        this.dom.style.cursor = resizeHover.handle.cursor
        return
      }
      const openingResizeHover = this.pickSelectedOpeningResizeHandle(e)
      if (openingResizeHover) {
        this.dom.style.cursor = openingResizeHover.handle.cursor
        return
      }
      const pt = this.castPointer(e)
      if (pt) this.plan.hover(pt)
      return
    }
    if (isWallDrawTool(this.overlay.tool) && this.overlay.drawWallStart) {
      const pt = this.castPointer(e)
      if (pt) this.plan.previewDraw(pt, e.shiftKey)
      return
    }

    if (this.draggingItemId && this.scene.doc) {
      const pt = this.castPointer(e)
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
      const disableSnap = !this.snappingEnabled || e.shiftKey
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
        !this.scene.items.previewMove(
          this.draggingItemId,
          snapped.x,
          snapped.y,
          snapped.rotationDeg,
        )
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
      return
    }

    if (this.camera.mode === '3d') {
      if (
        this.pickSelectedWallHeightHandle3D(e) ||
        this.pickSelectedOpeningHeightHandle3D(e) ||
        this.pickSelectedItemHeightHandle3D(e)
      ) {
        this.dom.style.cursor = 'ns-resize'
        return
      }
      const resizeHover = this.pickSelectedItemResizeHandle(e)
      if (resizeHover) {
        this.dom.style.cursor = resizeHover.handle.cursor
        return
      }
      const openingResizeHover = this.pickSelectedOpeningResizeHandle(e)
      if (openingResizeHover) {
        this.dom.style.cursor = openingResizeHover.handle.cursor
        return
      }
      if (this.pickSelectedWallHandle3D(e)) {
        this.dom.style.cursor = 'grab'
        return
      }
      const pt = this.castPointer(e)
      const hit = this.scene.walls.pick3D(this.raycaster, this.scene.doc?.openings ?? [], pt)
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

    if (this.groupDrag) {
      const drag = this.groupDrag
      if (drag.pointerId !== e.pointerId) return
      this.moveGroup(e)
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
    if (this.boxStart) {
      const start = this.boxStart
      if (start.pointerId !== e.pointerId) return
      this.cancelBoxSelection()
      if (Math.max(Math.abs(start.clientX - e.clientX), Math.abs(start.clientY - e.clientY)) < 4) {
        if (!start.additive) this.selectRoom(start.roomId)
        return
      }
      const a = this.castPointer(start)
      const b = this.castPointer(e)
      if (a && b && this.scene.doc) {
        this.callbacks.onSelectBox?.(
          objectsInBox(
            this.scene.doc,
            this.scene.walls.entries.map((w) => w.geom),
            a,
            b,
          ),
          start.additive,
        )
      }
      return
    }
    if (this.itemResizeDrag?.pointerId === e.pointerId) {
      const drag = this.itemResizeDrag
      this.itemResizeDrag = null
      this.overlay.activeItemHandleId = null
      this.overlay.clearanceRulers = []
      this.overlay.clearanceHeightCm = 0
      dom.style.cursor = 'default'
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
      return
    }

    if (this.itemHeightDrag?.pointerId === e.pointerId) {
      const drag = this.itemHeightDrag
      this.itemHeightDrag = null
      this.overlay.activeItemHandleId = null
      dom.style.cursor = 'default'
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
      return
    }

    if (this.plan.activePointerId === e.pointerId) {
      if (this.plan.draggingWallHeight) {
        const anchor = this.plan.wallHeightAnchor
        this.plan.finishWallHeightDrag(
          anchor ? this.castPointerOnVerticalPlane(e, anchor) : null,
          e.shiftKey,
        )
      } else if (this.plan.openingDragMode === 'height') {
        const anchor = this.plan.openingHeightAnchor
        this.plan.finishOpeningHeightDrag(
          anchor ? this.castPointerOnVerticalPlane(e, anchor) : null,
          e.shiftKey,
        )
      } else if (this.plan.openingDragMode === 'bottom') {
        const anchor = this.plan.openingHeightAnchor
        this.plan.finishOpeningBottomDrag(
          anchor ? this.castPointerOnVerticalPlane(e, anchor) : null,
          e.shiftKey,
        )
      } else if (this.plan.openingDragMode === 'width') {
        const geom = this.plan.openingDragGeom
        this.plan.finishOpeningWidthDrag(
          geom
            ? this.castPointerAlongWall(
                e,
                geom,
                this.plan.dragPlaneY,
                this.plan.openingWidthUseWallPlane,
              )
            : null,
          e.shiftKey,
        )
      } else if (this.plan.openingDragMode === 'wall_plane') {
        const geom = this.plan.openingDragGeom
        this.plan.finishOpeningWallPlaneDrag(
          geom ? this.castPointerOnWallPlane(e, geom) : null,
          e.shiftKey,
        )
      } else {
        this.plan.finishDrag(this.castPointerAtY(e, this.plan.dragPlaneY), e.shiftKey)
      }
      return
    }

    if (this.isOrbiting) {
      const wasClick = !this.orbitMoved
      const pick = this.pending3DPick
      this.isOrbiting = false
      this.orbitMoved = false
      this.pending3DPick = null
      dom.style.cursor = isWallDrawTool(this.overlay.tool) ? 'crosshair' : 'default'
      if (wasClick && pick) {
        if (pick.kind === 'opening') {
          this.lastWallClick3D = null
          if (e.shiftKey) this.callbacks.onSelectOpening?.(pick.id, true)
          else this.selectOpening(pick.id)
        } else if (pick.kind === 'wall') {
          if (e.shiftKey) {
            this.lastWallClick3D = null
            this.selectWall(pick.id, { toggle: true })
          } else {
            const now = Date.now()
            const prev = this.lastWallClick3D
            if (
              prev &&
              prev.id === pick.id &&
              now - prev.time <= 320 &&
              Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 8
            ) {
              this.lastWallClick3D = null
              this.selectWall(pick.id, { chain: true })
            } else {
              this.lastWallClick3D = { id: pick.id, time: now, x: e.clientX, y: e.clientY }
              this.selectWall(pick.id)
            }
          }
        } else {
          this.lastWallClick3D = null
          this.selectRoom(pick.id)
        }
      }
    }

    if (this.isPanning) {
      const wasRightClick = this.panButton === 2 && !this.panMoved
      this.isPanning = false
      this.panMoved = false
      this.panButton = -1
      dom.style.cursor = this.overlay.tool === 'select' ? 'default' : 'crosshair'
      if (wasRightClick) {
        if (this.plan.isDrawingChain) this.plan.finishDrawChain()
        else if (this.overlay.tool === 'measure') this.plan.clearMeasurement()
        else if (isItemPlacementTool(this.overlay.tool)) {
          this.clearDynamicOverlays()
          this.resetPlacementRotation()
          this.callbacks.onCancelTool?.()
        }
      }
    }

    if (this.draggingItemId) {
      const id = this.draggingItemId
      const entry = this.scene.items.entries.get(id)
      const rotated = Math.abs(this.dragCurrentRotation - this.dragOriginalRotation) > 0.1
      const finalRot = this.dragCurrentRotation
      this.draggingItemId = null
      this.overlay.snapGuides = []
      this.overlay.clearanceRulers = []
      this.overlay.clearanceHeightCm = 0
      dom.style.cursor = 'default'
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
    if (this.overlay.itemPlacementPreview) {
      this.clearDynamicOverlays()
    }
    if (this.overlay.tool === 'measure' && this.overlay.measureSnapPoint) {
      this.overlay.measureSnapPoint = null
      this.overlay.measureSnapKind = 'none'
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
    }
  }

  private onPointerCancel = (): void => {
    this.cancelItemInteraction()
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
