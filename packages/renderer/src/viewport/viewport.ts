import type { Vec2 } from '@traceroom/core'
import type { SceneDocument } from '@traceroom/schema'
import * as THREE from 'three'
import { PlanEditor } from '../interaction/plan-editor.js'
import { ViewportPointer } from '../interaction/pointer.js'
import { ViewportCamera } from './camera.js'
import { ViewportLabels } from './labels.js'
import { ViewportScene } from './scene.js'
import type {
  FloorplanUnderlay,
  InteractionTool,
  ObjectSelection,
  ProjectionMode,
  ViewMode,
  ViewportCallbacks,
  WallCutawayMode,
} from './types.js'

export {
  isItemPlacementTool,
  isOpeningPlacementTool,
  isWallDrawTool,
  wallSideLabel,
} from './types.js'
export type {
  AuditFrame,
  ClearanceLabelProjection,
  DrawWallPreview,
  FloorplanUnderlay,
  InteractionTool,
  ItemPlacementPreview,
  ItemPlacementTool,
  ItemResizeHandleId,
  ItemResizeHandleProjection,
  ItemSelectionProjection,
  MeasureProjection,
  MeasurementProjection,
  SelectionMeasurements,
  ObjectSelection,
  SelectionBox,
  OpeningPlacementTool,
  OpeningPreview,
  OpeningResizeHandleId,
  OpeningResizeHandleProjection,
  OpeningSelectionProjection,
  ProjectionMode,
  RoomLabelProjection,
  UnderlayCalibrationProjection,
  ViewMode,
  ViewportCallbacks,
  WallCutawayMode,
  WallSelectOptions,
  WallSelectionProjection,
} from './types.js'
export { getWallRoomSide, pointInPolygon, pointToSegmentDistance } from '@traceroom/core'

export class TraceRoomViewport {
  private readonly container: HTMLElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly resolution = new THREE.Vector2(800, 600)
  private readonly camera = new ViewportCamera(this.resolution)
  private readonly layers = new ViewportScene(this.resolution)
  private readonly labels: ViewportLabels
  private readonly plan: PlanEditor
  private readonly pointer: ViewportPointer
  private rafId = 0
  private readonly resizeObserver: ResizeObserver
  private disposed = false

  constructor(container: HTMLElement, callbacks: ViewportCallbacks = {}) {
    this.container = container
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.container.appendChild(this.renderer.domElement)
    const dom = this.renderer.domElement
    this.labels = new ViewportLabels(this.layers, this.camera, this.resolution, callbacks)
    this.plan = new PlanEditor(dom, this.layers, this.camera, callbacks, this.labels)
    this.pointer = new ViewportPointer(
      dom,
      this.layers,
      this.camera,
      this.plan,
      this.labels,
      callbacks,
    )
    this.updateSize()
    this.pointer.bindEvents()

    this.resizeObserver = new ResizeObserver(() => this.updateSize())
    this.resizeObserver.observe(this.container)

    this.tick()
  }

  public setDocument(doc: SceneDocument, fitCamera = false): void {
    // Calibration points belong to the project's image, independent of display units.
    if (
      this.layers.overlay.tool !== 'calibrate_underlay' ||
      this.layers.doc?.meta.id !== doc.meta.id
    ) {
      this.pointer.cancelItemInteraction()
    }
    this.cancelWallInteraction()
    this.cancelOpeningInteraction()
    this.layers.build(doc, this.camera.mode)
    if (fitCamera) this.fitToScene()
    this.refreshView()
  }

  public setViewMode(mode: ViewMode): void {
    if (this.camera.mode === mode) return
    this.pointer.cancelItemInteraction()
    this.cancelWallInteraction()
    this.cancelOpeningInteraction()
    this.plan.drawing.finishDrawChain()
    this.camera.setViewMode(mode)
    this.refreshView()
    this.layers.overlay.rebuild(this.layers.doc, mode)
  }

  public setProjectionMode(mode: ProjectionMode): void {
    if (this.camera.projection === mode) return
    this.camera.setProjectionMode(mode)
    this.refreshView()
  }

  public rotateQuarter(deltaSteps: 1 | -1): void {
    this.camera.rotateQuarter(deltaSteps)
  }

  public setWallCutawayMode(mode: WallCutawayMode): void {
    this.layers.wallCutawayMode = mode
    this.layers.updateWallCutaway(this.camera.mode, this.camera.active.position)
    this.labels.emitWallSelection()
    this.labels.emitOpeningSelection()
    this.labels.emitItemSelection()
  }

  public setTool(tool: InteractionTool): void {
    this.pointer.cancelItemInteraction()
    this.pointer.placement.resetPlacementRotation()
    this.pointer.placement.clearDynamicOverlays()
    this.plan.setTool(tool)
  }

  public setSnappingEnabled(enabled: boolean): void {
    this.pointer.setSnappingEnabled(enabled)
  }

  public rotatePlacementPreview(deltaDeg = 90): boolean {
    return this.pointer.placement.rotatePlacementPreview(deltaDeg)
  }

  public clearMeasurement(): void {
    this.plan.clearMeasurement()
  }

  public setUnderlay(underlay: FloorplanUnderlay | null): void {
    if (this.layers.underlay.underlay?.imageDataUrl !== underlay?.imageDataUrl) {
      this.pointer.clearUnderlayCalibration()
    }
    this.layers.underlay.setUnderlay(underlay, () => {
      if (!this.disposed) this.renderer.render(this.layers.scene, this.camera.active)
    })
    this.layers.underlay.updateVisibility(this.camera.mode)
    this.labels.emitUnderlayCalibration()
  }

  public clearUnderlayCalibration(): void {
    this.pointer.clearUnderlayCalibration()
  }

  public setSelection(
    itemId: string | null,
    roomId: string | null = null,
    openingId: string | null = null,
    wallId: string | null = null,
    wallIds?: readonly string[],
  ): void {
    this.setObjectSelection(
      {
        selectedWallIds: wallIds ? [...wallIds] : wallId ? [wallId] : [],
        selectedOpeningIds: openingId ? [openingId] : [],
        selectedItemIds: itemId ? [itemId] : [],
      },
      roomId,
    )
  }

  public setObjectSelection(ids: ObjectSelection, roomId: string | null = null): void {
    this.layers.overlay.selectedWallIds = ids.selectedWallIds
    this.layers.overlay.selectedOpeningIds = ids.selectedOpeningIds
    this.layers.overlay.selectedItemIds = ids.selectedItemIds
    this.layers.overlay.selectedRoomId = roomId
    this.layers.overlay.rebuild(this.layers.doc, this.camera.mode)
    this.labels.emitWallSelection()
    this.labels.emitOpeningSelection()
    this.labels.emitItemSelection()
  }

  public setHighlightedAddedItems(ids: readonly string[]): void {
    this.layers.overlay.highlightedAddedIds = new Set(ids)
    this.layers.overlay.rebuild(this.layers.doc, this.camera.mode)
  }

  public cancelWallInteraction(): boolean {
    const cancelled = this.plan.walls.draggingWall
    this.plan.walls.cancelWallInteraction()
    return cancelled
  }

  public cancelOpeningInteraction(): boolean {
    return this.plan.openings.cancelOpeningInteraction()
  }

  public cancelItemInteraction(): boolean {
    return this.pointer.cancelItemInteraction()
  }

  public setDrawLength(lengthCm: number | null): void {
    this.plan.drawing.setDrawLength(lengthCm)
  }

  public finishWallDrawing(): void {
    this.plan.drawing.finishDrawChain()
  }

  public focusAudit(points: readonly Vec2[] | null): void {
    this.labels.auditActive = points !== null
    if (!points) return
    // Switching from 3D derives a new zoom. Apply the audit framing afterwards.
    this.setViewMode('2d')
    this.camera.focusPlan(points)
    this.labels.emitItemSelection()
  }

  public fitToScene(): void {
    this.camera.fitToScene(this.layers.doc)
  }

  public zoomBy(factor: number): void {
    this.camera.zoomBy(factor)
  }

  public capturePng(): string {
    this.renderer.render(this.layers.scene, this.camera.active)
    return this.renderer.domElement.toDataURL('image/png')
  }

  public getMemoryStats(): { geometries: number; textures: number } {
    return {
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    }
  }

  public dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.resizeObserver.disconnect()
    this.pointer.unbindEvents()
    this.layers.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private updateSize(): void {
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    this.resolution.set(width, height)
    this.renderer.setSize(width, height, false)
    this.camera.resize(width, height)
    this.labels.emitRoomLabels()
    this.layers.resizeLines(width, height)
  }

  private syncView(): void {
    this.layers.updateWallCutaway(this.camera.mode, this.camera.active.position)
    this.labels.emitRoomLabels()
  }

  private refreshView(): void {
    this.camera.update(true)
    this.syncView()
    // Preserve the second projection callback on document and mode changes.
    this.labels.emitRoomLabels()
  }

  private tick = (): void => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.tick)
    if (this.camera.update()) this.syncView()
    this.renderer.render(this.layers.scene, this.camera.active)
  }
}
