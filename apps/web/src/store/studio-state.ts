import type {
  HistoryTimelineEntry,
  RepairResult,
  StarterTemplateId,
  TraceRoomEngine,
} from '@traceroom/core'
import type {
  FloorplanUnderlay,
  InteractionTool,
  MeasureProjection,
  ObjectSelection,
  ProjectionMode,
  UnderlayCalibrationProjection,
  ViewMode,
  WallCutawayMode,
  WallSelectOptions,
} from '@traceroom/renderer'
import type {
  BomSummary,
  ModifyItemInput,
  ModifyWallGroupInput,
  ModifyWallInput,
  MoveSelectionInput,
  SceneDocument,
  SceneItem,
  ThemeId,
  Unit,
  ValidationIssue,
} from '@traceroom/schema'
import type { StoreApi } from 'zustand'
import type { RemoteState } from '../features/bridge/remote-canvas.js'
import type { SavedProjectRecord } from '../features/projects/storage.js'

export type LeftTab = 'catalog' | 'rooms' | 'audit' | 'projects'
export type RightTab = 'inspector' | 'ai' | 'mcp'
export type BridgeStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export interface StudioState extends ObjectSelection {
  engine: TraceRoomEngine
  doc: SceneDocument
  revision: number
  issues: ValidationIssue[]
  audit: { issue: ValidationIssue; repair?: RepairResult } | null
  inspectIssue: (issue: ValidationIssue | null, preview?: boolean) => void
  acceptRepair: () => void
  bom: BomSummary
  historyTimeline: HistoryTimelineEntry[]
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | undefined

  autoSaveEnabled: boolean
  isAutoSaving: boolean
  hasUnsavedChanges: boolean
  lastSavedAt: number | null
  autosavedAt: number | null

  viewMode: ViewMode
  projectionMode: ProjectionMode
  wallCutawayMode: WallCutawayMode
  tool: InteractionTool
  snappingEnabled: boolean
  leftSidebarCollapsed: boolean
  rightSidebarCollapsed: boolean
  measureProjection: MeasureProjection | null
  underlay: FloorplanUnderlay | null
  underlayPanelOpen: boolean
  underlayCalibration: UnderlayCalibrationProjection | null
  printPreviewOpen: boolean
  selectedWallId: string | null
  selectedOpeningId: string | null
  selectedItemId: string | null
  selectedRoomId: string | null
  highlightedAddedIds: string[]

  leftTab: LeftTab
  rightTab: RightTab
  savedProjects: SavedProjectRecord[]
  toast: string | null

  bridgeUrl: string
  bridgeStatus: BridgeStatus
  bridgeError: string | null
  remote: RemoteState
  startRemote: () => Promise<void>
  stopRemote: () => Promise<void>
  resolveRemoteConflict: (source: 'local' | 'remote') => void

  // Actions
  syncFromEngine: () => void
  setViewMode: (mode: ViewMode) => void
  setProjectionMode: (mode: ProjectionMode) => void
  setWallCutawayMode: (mode: WallCutawayMode) => void
  setTool: (tool: InteractionTool) => void
  setSnappingEnabled: (enabled: boolean) => void
  toggleSnapping: () => void
  setLeftSidebarCollapsed: (collapsed: boolean) => void
  toggleLeftSidebar: () => void
  setRightSidebarCollapsed: (collapsed: boolean) => void
  toggleRightSidebar: () => void
  setMeasureProjection: (measure: MeasureProjection | null) => void
  setUnderlayPanelOpen: (open: boolean) => void
  toggleUnderlayPanel: () => void
  setPrintPreviewOpen: (open: boolean) => void
  setUnderlayCalibration: (cal: UnderlayCalibrationProjection | null) => void
  setUnderlay: (underlay: FloorplanUnderlay | null) => void
  updateUnderlay: (patch: Partial<FloorplanUnderlay>) => void
  applyUnderlayCalibration: (realDistanceCm: number) => boolean
  clearUnderlay: () => void
  loadUnderlayForProject: (projectId: string) => Promise<void>
  removeSelectedWall: () => void
  removeSelection: () => void
  selectBox: (ids: ObjectSelection, additive: boolean) => void
  duplicateSelectedItem: () => SceneItem | null
  editItem: (input: ModifyItemInput) => void
  commitWallEdit: (input: ModifyWallInput) => void
  commitWallGroupEdit: (input: ModifyWallGroupInput) => void
  commitSelectionMove: (input: MoveSelectionInput) => void
  setSelectedWallId: (id: string) => void
  selectWall: (id: string, options?: WallSelectOptions) => void
  setSelectedWallIds: (ids: string[]) => void
  setSelectedOpeningId: (id: string | null, toggle?: boolean) => void
  setSelectedItemId: (id: string | null, toggle?: boolean) => void
  setSelectedRoomId: (id: string | null) => void
  setHighlightedAddedIds: (ids: string[]) => void
  setLeftTab: (tab: LeftTab) => void
  setRightTab: (tab: RightTab) => void
  showToast: (msg: string) => void

  setTheme: (theme: ThemeId) => void
  setUnit: (unit: Unit) => void
  setSketchyMode: (enabled: boolean) => void
  undo: () => void
  redo: () => void
  jumpHistory: (delta: number) => void

  // Projects & Auto-save
  setAutoSaveEnabled: (enabled: boolean) => void
  registerThumbnailCapturer: (capturer: (() => string | null) | null) => void
  hydrateLocalProjects: () => Promise<void>
  flushAutoSave: () => Promise<void>
  loadTemplate: (kind: StarterTemplateId) => void
  importProjectDocument: (raw: unknown, fileName: string) => Promise<void>
  saveCurrentProject: (thumbnail?: string) => Promise<void>
  saveProjectAsCopy: (newTitle?: string, thumbnail?: string) => Promise<void>
  refreshProjects: () => Promise<void>
  openSavedProject: (record: SavedProjectRecord) => void
  renameSavedProject: (id: string, newTitle: string) => Promise<void>
  duplicateSavedProject: (id: string) => Promise<void>
  removeSavedProject: (id: string) => Promise<void>

  setBridgeUrl: (url: string) => void
  connectBridge: (url?: string) => void
  disconnectBridge: () => void
}

export interface StudioContext {
  engine: TraceRoomEngine
  set: StoreApi<StudioState>['setState']
  get: StoreApi<StudioState>['getState']
}
