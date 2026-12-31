import { getCatalogItem } from '@traceroom/catalog'
import {
  type ItemPlacementDraft,
  type Vec2,
  createItemPreviewDraft,
  isSurfaceHostItem,
  measureItemClearances,
  normalizeAngleDeg,
  snapItemPlacement,
} from '@traceroom/core'
import type { PlaceAtPositionInput } from '@traceroom/schema'
import * as THREE from 'three'
import type { ViewportCamera } from '../../viewport/camera.js'
import type { ViewportLabels } from '../../viewport/labels.js'
import type { ViewportScene } from '../../viewport/scene.js'
import {
  type ItemPlacementPreview,
  type ViewportCallbacks,
  isItemPlacementTool,
} from '../../viewport/types.js'
import type { ViewportRaycaster } from '../raycast.js'

export class ItemPlacement {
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
  private snappingEnabled = true
  private placementRotationDeg = 0
  private placementManualRotated = false
  private lastPlacementRawPos: Vec2 | null = null
  private lastPlacementShift = false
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
    if (!def) return this.ray.castGround(e)
    if (this.camera.mode === '3d') {
      if (def.placementType === 'surface' && this.scene.doc) {
        this.ray.setFromEvent(e)
        const hit = this.scene.items.pickHit(this.ray.raycaster)
        if (hit) {
          const item = this.scene.doc.items.find((i) => i.id === hit.id)
          if (item && isSurfaceHostItem(item)) {
            return { x: hit.point.x, y: hit.point.z }
          }
        }
        return this.ray.castAtY(e, 75) ?? this.ray.castGround(e)
      }
      if (def.placementType === 'wall_mounted') {
        return this.ray.castAtY(e, def.defaultElevation ?? 120) ?? this.ray.castGround(e)
      }
    }
    return this.ray.castGround(e)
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

  commit(e: PointerEvent, catalogId: string) {
    const placePt = this.castPointerForItemPlacement(e, catalogId)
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
  }
  move(e: PointerEvent, catalogId: string) {
    const placePt = this.castPointerForItemPlacement(e, catalogId)
    if (placePt) this.updateItemPlacementPreview(placePt, e.shiftKey)
  }
  get enabled() {
    return this.snappingEnabled
  }
}
