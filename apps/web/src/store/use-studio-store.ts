import {
  type HistoryTimelineEntry,
  type RepairResult,
  STARTER_TEMPLATES,
  type StarterTemplateId,
  TraceRoomEngine,
  createStarterStudioDoc,
  createStarterTemplateDoc,
  formatLength,
  getCollinearWallIds,
  getOrientedBoxCorners,
  getRoomPolygon,
  localToWorld2D,
  pointInPolygon,
  previewSelectionMove,
  previewWallEditResult,
  previewWallGroupEditResult,
  suggestRepair,
  surfaceOffset,
} from '@traceroom/core'
import {
  type FloorplanUnderlay,
  type InteractionTool,
  type MeasureProjection,
  type ObjectSelection,
  type ProjectionMode,
  type UnderlayCalibrationProjection,
  type ViewMode,
  type WallCutawayMode,
  type WallSelectOptions,
  isItemPlacementTool,
} from '@traceroom/renderer'
import {
  type BomSummary,
  type ModifyItemInput,
  type ModifyWallGroupInput,
  type ModifyWallInput,
  type MoveSelectionInput,
  type SceneDocument,
  type SceneItem,
  type ThemeId,
  type Unit,
  type ValidationIssue,
  parseSceneDocument,
} from '@traceroom/schema'
import { create } from 'zustand'
import { i18n } from '../i18n/index.js'
import { domainMessage, itemName, projectTitle } from '../i18n/scene.js'
import { type RemoteState, createRemoteCanvas } from '../lib/remote-canvas.js'
import type { SavedProjectRecord } from '../lib/storage.js'
import { applyUnderlayScaleCalibration } from '../lib/underlay-image.js'

export type LeftTab = 'catalog' | 'rooms' | 'audit' | 'projects'
export type RightTab = 'inspector' | 'ai' | 'mcp'
export type BridgeStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

interface StudioState extends ObjectSelection {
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

const AUTO_SAVE_PREF_KEY = 'traceroom:auto_save_v1'
const LAST_PROJECT_ID_KEY = 'traceroom:last_project_id_v1'
const AUTOSAVE_DEBOUNCE_MS = 800

const engine = new TraceRoomEngine(createStarterStudioDoc())
let bridgeSocket: WebSocket | null = null
let suppressBridgePush = false
let suppressAutosave = false
let toastTimer: ReturnType<typeof setTimeout> | null = null
let autosaveTimer: ReturnType<typeof setTimeout> | null = null
let thumbnailCapturer: (() => string | null) | null = null

function readAutoSavePref(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true
    return localStorage.getItem(AUTO_SAVE_PREF_KEY) !== '0'
  } catch {
    return true
  }
}

function writeAutoSavePref(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(AUTO_SAVE_PREF_KEY, enabled ? '1' : '0')
  } catch {
    // ignore storage errors
  }
}

function readLastProjectId(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const id = localStorage.getItem(LAST_PROJECT_ID_KEY)
    return id?.trim() ? id : null
  } catch {
    return null
  }
}

function writeLastProjectId(id: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (id) localStorage.setItem(LAST_PROJECT_ID_KEY, id)
    else localStorage.removeItem(LAST_PROJECT_ID_KEY)
  } catch {
    // ignore storage errors
  }
}

function createFreshProjectId(): string {
  const rand = Math.random().toString(36).slice(2, 6)
  return `proj_${Date.now()}_${rand}`
}

function toggleId(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]
}

// 单对象编辑只在唯一选中时开放，纯墙组选中仍可使用墙链编辑。
function selection(
  selectedWallIds: string[] = [],
  selectedOpeningIds: string[] = [],
  selectedItemIds: string[] = [],
  primaryWall?: string | null,
) {
  const count = selectedWallIds.length + selectedOpeningIds.length + selectedItemIds.length
  return {
    audit: null,
    selectedWallIds,
    selectedOpeningIds,
    selectedItemIds,
    selectedWallId:
      count === selectedWallIds.length
        ? primaryWall && selectedWallIds.includes(primaryWall)
          ? primaryWall
          : (selectedWallIds[0] ?? null)
        : null,
    selectedOpeningId: count === 1 ? (selectedOpeningIds[0] ?? null) : null,
    selectedItemId: count === 1 ? (selectedItemIds[0] ?? null) : null,
    selectedRoomId: null,
  }
}

function cancelPendingAutosave() {
  if (autosaveTimer !== null) {
    globalThis.clearTimeout(autosaveTimer)
    autosaveTimer = null
  }
}

export const useStudioStore = create<StudioState>((set, get) => {
  const remote = createRemoteCanvas(engine, (state) => {
    set({ remote: state })
    if (state.status === 'conflict') get().showToast(i18n.t('useStudioStore.conflict'))
    if (state.error) get().showToast(state.error)
  })

  const pushToBridgeIfConnected = (doc: SceneDocument, revision: number, label?: string) => {
    if (suppressBridgePush) return
    if (bridgeSocket && bridgeSocket.readyState === WebSocket.OPEN) {
      bridgeSocket.send(JSON.stringify({ type: 'push', revision, doc, label }))
    }
  }

  const persistSnapshotToProjects = async (
    docSnapshot: SceneDocument,
    snapshotRevision: number,
    underlaySnapshot: FloorplanUnderlay | null,
    isAuto: boolean,
    explicitThumb?: string,
  ) => {
    if (typeof indexedDB === 'undefined') return null
    if (isAuto) set({ isAutoSaving: true })
    try {
      const thumb = explicitThumb ?? thumbnailCapturer?.() ?? undefined
      const { saveProjectToDb, saveUnderlayToDb, listSavedProjects } = await import(
        '../lib/storage.js'
      )
      const saved = await saveProjectToDb(docSnapshot, thumb)
      if (underlaySnapshot) {
        await saveUnderlayToDb(docSnapshot.meta.id, underlaySnapshot)
      }
      const list = await listSavedProjects()
      const stillCurrent =
        engine.getDocument().meta.id === docSnapshot.meta.id &&
        engine.getRevision() === snapshotRevision
      if (stillCurrent) {
        writeLastProjectId(docSnapshot.meta.id)
      }
      set((s) => ({
        savedProjects: list,
        isAutoSaving: false,
        ...(stillCurrent
          ? {
              hasUnsavedChanges: false,
              lastSavedAt: saved.updatedAt,
              autosavedAt: isAuto ? saved.updatedAt : null,
            }
          : {
              hasUnsavedChanges: s.hasUnsavedChanges,
            }),
      }))
      return saved
    } catch {
      if (isAuto) set({ isAutoSaving: false })
      return null
    }
  }

  const flushPendingSnapshotBeforeSwitch = () => {
    cancelPendingAutosave()
    const s = get()
    if (!s.autoSaveEnabled || !s.hasUnsavedChanges || typeof indexedDB === 'undefined') return
    const pendingDoc = engine.getDocument()
    const pendingRev = engine.getRevision()
    const pendingUnderlay = s.underlay
    const thumb = thumbnailCapturer?.() ?? undefined
    void import('../lib/storage.js')
      .then(async ({ saveProjectToDb, saveUnderlayToDb, listSavedProjects }) => {
        await saveProjectToDb(pendingDoc, thumb)
        if (pendingUnderlay) {
          await saveUnderlayToDb(pendingDoc.meta.id, pendingUnderlay)
        }
        const list = await listSavedProjects()
        if (
          engine.getRevision() !== pendingRev ||
          engine.getDocument().meta.id !== pendingDoc.meta.id
        ) {
          set({ savedProjects: list })
        }
      })
      .catch(() => {
        // ignore background flush errors
      })
  }

  const scheduleAutosave = () => {
    if (!get().autoSaveEnabled || typeof indexedDB === 'undefined') return
    cancelPendingAutosave()
    autosaveTimer = globalThis.setTimeout(() => {
      autosaveTimer = null
      if (!get().autoSaveEnabled || !get().hasUnsavedChanges) return
      const latestDoc = engine.getDocument()
      const latestRev = engine.getRevision()
      const latestUnderlay = get().underlay
      void persistSnapshotToProjects(latestDoc, latestRev, latestUnderlay, true)
    }, AUTOSAVE_DEBOUNCE_MS)
  }

  const persistUnderlayQuietly = (projectId: string, underlay: FloorplanUnderlay | null) => {
    if (typeof indexedDB === 'undefined') return
    void import('../lib/storage.js')
      .then(async ({ saveUnderlayToDb, deleteUnderlayFromDb }) => {
        if (underlay) await saveUnderlayToDb(projectId, underlay)
        else await deleteUnderlayFromDb(projectId)
      })
      .catch(() => {
        // ignore IndexedDB errors in restricted environments
      })
  }

  engine.subscribe((doc, revision, label) => {
    const history = engine.getHistoryMeta()
    const {
      selectedWallId,
      selectedWallIds,
      selectedOpeningIds,
      selectedItemIds,
      selectedRoomId,
      highlightedAddedIds,
      tool,
    } = get()
    const itemIds = new Set(doc.items.map((item) => item.id))
    const wallSet = new Set(doc.floorplan.walls.map((w) => w.id))
    const nextWallIds = selectedWallIds.filter((id) => wallSet.has(id))
    const openingIds = new Set(doc.openings.map((op) => op.id))
    const nextHighlighted =
      highlightedAddedIds.length > 0
        ? highlightedAddedIds.filter((id) => itemIds.has(id))
        : highlightedAddedIds
    const markDirty = !suppressAutosave
    set({
      ...selection(
        nextWallIds,
        selectedOpeningIds.filter((id) => openingIds.has(id)),
        selectedItemIds.filter((id) => itemIds.has(id)),
        selectedWallId,
      ),
      selectedRoomId: doc.floorplan.rooms.some((r) => r.id === selectedRoomId)
        ? selectedRoomId
        : null,
      highlightedAddedIds: nextHighlighted,
      tool: typeof tool === 'object' ? 'select' : tool,
      doc,
      revision,
      issues: engine.validate(),
      bom: engine.getBom(),
      historyTimeline: engine.getHistoryTimeline(),
      canUndo: engine.canUndo(),
      canRedo: engine.canRedo(),
      undoLabel: history.undoLabel,
      ...(markDirty ? { hasUnsavedChanges: true } : {}),
    })
    if (markDirty) {
      scheduleAutosave()
    }
    pushToBridgeIfConnected(doc, revision, label)
    remote.changed(doc.meta.id)
  })

  return {
    engine,
    doc: engine.getDocument(),
    revision: engine.getRevision(),
    issues: engine.validate(),
    bom: engine.getBom(),
    historyTimeline: engine.getHistoryTimeline(),
    canUndo: false,
    canRedo: false,
    undoLabel: undefined,

    autoSaveEnabled: readAutoSavePref(),
    isAutoSaving: false,
    hasUnsavedChanges: false,
    lastSavedAt: null,
    autosavedAt: null,

    viewMode: '3d',
    projectionMode: 'perspective',
    wallCutawayMode: 'auto',
    tool: 'select',
    snappingEnabled: true,
    leftSidebarCollapsed: false,
    rightSidebarCollapsed: false,
    measureProjection: null,
    underlay: null,
    underlayPanelOpen: false,
    underlayCalibration: null,
    printPreviewOpen: false,
    ...selection(),
    highlightedAddedIds: [],

    leftTab: 'catalog',
    rightTab: 'inspector',
    savedProjects: [],
    toast: null,

    bridgeUrl: 'ws://127.0.0.1:4789?token=',
    bridgeStatus: 'disconnected',
    bridgeError: null,
    remote: { status: 'idle' },
    startRemote: async () => {
      if (bridgeSocket) get().disconnectBridge()
      await remote.start()
    },
    stopRemote: remote.stop,
    resolveRemoteConflict: remote.resolveConflict,

    syncFromEngine: () => {
      const history = engine.getHistoryMeta()
      set({
        audit: null,
        doc: engine.getDocument(),
        revision: engine.getRevision(),
        issues: engine.validate(),
        bom: engine.getBom(),
        historyTimeline: engine.getHistoryTimeline(),
        canUndo: engine.canUndo(),
        canRedo: engine.canRedo(),
        undoLabel: history.undoLabel,
      })
    },

    setViewMode: (viewMode) =>
      set((s) =>
        viewMode === '3d'
          ? {
              audit: null,
              viewMode,
              tool: isItemPlacementTool(s.tool) ? s.tool : 'select',
              measureProjection: null,
              underlayCalibration: null,
            }
          : { viewMode },
      ),
    setProjectionMode: (projectionMode) => set({ projectionMode }),
    setWallCutawayMode: (wallCutawayMode) => set({ wallCutawayMode }),
    setSnappingEnabled: (snappingEnabled) => set({ snappingEnabled }),
    toggleSnapping: () => set((s) => ({ snappingEnabled: !s.snappingEnabled })),
    setLeftSidebarCollapsed: (leftSidebarCollapsed) => set({ leftSidebarCollapsed }),
    toggleLeftSidebar: () => set((s) => ({ leftSidebarCollapsed: !s.leftSidebarCollapsed })),
    setRightSidebarCollapsed: (rightSidebarCollapsed) => set({ rightSidebarCollapsed }),
    toggleRightSidebar: () => set((s) => ({ rightSidebarCollapsed: !s.rightSidebarCollapsed })),
    setMeasureProjection: (measureProjection) => set({ measureProjection }),
    setUnderlayPanelOpen: (underlayPanelOpen) => set({ underlayPanelOpen }),
    toggleUnderlayPanel: () => set((s) => ({ underlayPanelOpen: !s.underlayPanelOpen })),
    setPrintPreviewOpen: (printPreviewOpen) => set({ printPreviewOpen }),
    setUnderlayCalibration: (underlayCalibration) => set({ underlayCalibration }),
    setUnderlay: (underlay) => {
      const projectId = get().doc.meta.id
      persistUnderlayQuietly(projectId, underlay)
      set((s) => ({
        underlay,
        underlayCalibration: null,
        viewMode: underlay ? '2d' : s.viewMode,
        tool:
          !underlay && (s.tool === 'calibrate_underlay' || s.tool === 'move_underlay')
            ? 'select'
            : s.tool,
      }))
    },
    updateUnderlay: (patch) => {
      const current = get().underlay
      if (!current) return
      const next: FloorplanUnderlay = { ...current, ...patch }
      persistUnderlayQuietly(get().doc.meta.id, next)
      set((s) => ({
        underlay: next,
        tool:
          s.tool === 'move_underlay' && (next.locked || !next.visible)
            ? 'select'
            : s.tool === 'calibrate_underlay' && !next.visible
              ? 'select'
              : s.tool,
      }))
    },
    applyUnderlayCalibration: (realDistanceCm) => {
      const { underlay, underlayCalibration } = get()
      if (!underlay || !underlayCalibration || !underlayCalibration.locked) {
        get().showToast(i18n.t('useStudioStore.points'))
        return false
      }
      try {
        const calibrated = applyUnderlayScaleCalibration(
          underlay,
          underlayCalibration,
          realDistanceCm,
        )
        persistUnderlayQuietly(get().doc.meta.id, calibrated)
        set({
          underlay: calibrated,
          underlayCalibration: null,
          tool: 'select',
        })
        get().showToast(
          i18n.t('useStudioStore.calibrated', {
            size: formatLength(realDistanceCm, get().doc.meta.unit),
          }),
        )
        return true
      } catch (err) {
        get().showToast(
          err instanceof Error ? err.message : i18n.t('useStudioStore.calibrationFailed'),
        )
        return false
      }
    },
    clearUnderlay: () => {
      persistUnderlayQuietly(get().doc.meta.id, null)
      set((s) => ({
        underlay: null,
        underlayCalibration: null,
        tool: s.tool === 'calibrate_underlay' || s.tool === 'move_underlay' ? 'select' : s.tool,
      }))
      get().showToast(i18n.t('useStudioStore.cleared'))
    },
    loadUnderlayForProject: async (projectId) => {
      if (typeof indexedDB === 'undefined') return
      try {
        const { loadUnderlayFromDb } = await import('../lib/storage.js')
        const loaded = await loadUnderlayFromDb(projectId)
        if (get().doc.meta.id === projectId) {
          set({ underlay: loaded, underlayCalibration: null })
        }
      } catch {
        // ignore read failures
      }
    },
    setTool: (tool) =>
      set((s) => {
        if (tool === 'select') {
          return { tool, audit: null, measureProjection: null, underlayCalibration: null }
        }
        if (isItemPlacementTool(tool)) {
          return {
            tool,
            ...selection(),
            measureProjection: null,
            underlayCalibration: null,
            rightTab: 'inspector',
          }
        }
        return {
          tool,
          viewMode: '2d',
          ...selection(),
          measureProjection: tool === 'measure' ? s.measureProjection : null,
          underlayCalibration: tool === 'calibrate_underlay' ? s.underlayCalibration : null,
          rightTab:
            tool === 'calibrate_underlay' || tool === 'move_underlay' ? s.rightTab : 'inspector',
        }
      }),
    removeSelection: () => {
      const s = get()
      if (s.selectedWallId) return s.removeSelectedWall()
      const { selectedWallIds, selectedOpeningIds, selectedItemIds, doc, showToast } = s
      const count = selectedWallIds.length + selectedOpeningIds.length + selectedItemIds.length
      if (!count) return
      try {
        if (s.selectedOpeningId) {
          engine.removeOpening(s.selectedOpeningId)
          return
        }
        if (s.selectedItemId) {
          engine.removeItem(s.selectedItemId)
          return
        }
        const walls = new Set(selectedWallIds)
        const items = new Set(selectedItemIds)
        const openings = new Set(selectedOpeningIds)
        // 内核删除墙体和台面宿主时已连带删除其门窗和台面物品。
        engine.runBatch(i18n.t('useStudioStore.deleteSelection', { total: count }), (e) => {
          for (const item of doc.items) {
            if (items.has(item.id) && !(item.host.type === 'item' && items.has(item.host.itemId)))
              e.removeItem(item.id)
          }
          for (const op of doc.openings) {
            if (openings.has(op.id) && !walls.has(op.wallId)) e.removeOpening(op.id)
          }
          for (const id of walls) e.removeWall(id)
        })
        showToast(i18n.t('useStudioStore.deleted', { total: count }))
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error))
      }
    },
    removeSelectedWall: () => {
      const { selectedWallId, selectedWallIds, doc, showToast } = get()
      const ids =
        selectedWallIds.length > 0 ? selectedWallIds : selectedWallId ? [selectedWallId] : []
      if (ids.length === 0) return
      const idSet = new Set(ids)
      const count = doc.openings.filter((op) => idSet.has(op.wallId)).length
      try {
        if (ids.length === 1 && ids[0]) {
          if (engine.removeWall(ids[0]))
            showToast(
              count
                ? i18n.t('useStudioStore.removedWall', { total: count })
                : i18n.t('useStudioStore.wallDeleted'),
            )
        } else {
          let removed = 0
          engine.runBatch(i18n.t('useStudioStore.deleteWalls', { total: ids.length }), (e) => {
            for (const wid of ids) {
              if (e.removeWall(wid)) removed++
            }
          })
          if (removed > 0) {
            showToast(
              count
                ? i18n.t('useStudioStore.wallsAndOpenings', { removed, total: count })
                : i18n.t('useStudioStore.wallsDeleted', { removed }),
            )
          }
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : i18n.t('useStudioStore.deleteFailed'))
      }
    },
    editItem: (input) => {
      try {
        engine.modifyItem(input)
      } catch (error) {
        get().showToast(error instanceof Error ? error.message : String(error))
      }
    },
    commitWallEdit: (input) => {
      const { doc: before, selectedWallIds } = get()
      const tracked = selectedWallIds.length > 0 ? selectedWallIds : [input.wallId]
      engine.modifyWall(input)
      if (get().doc === before) return
      const { wallIds } = previewWallEditResult(before, input, tracked)
      if (wallIds.length > 0 && wallIds.join('|') !== get().selectedWallIds.join('|')) {
        get().setSelectedWallIds(wallIds)
      }
    },
    commitWallGroupEdit: (input) => {
      const { doc: before, selectedWallIds } = get()
      const tracked = selectedWallIds.length > 0 ? selectedWallIds : input.wallIds
      engine.modifyWalls(input)
      if (get().doc === before) return
      const { wallIds } = previewWallGroupEditResult(before, input, tracked)
      if (wallIds.length > 0 && wallIds.join('|') !== get().selectedWallIds.join('|')) {
        get().setSelectedWallIds(wallIds)
      }
    },
    commitSelectionMove: (input) => {
      const { doc: before } = get()
      engine.moveSelection(input)
      if (get().doc === before || input.selectedWallIds.length === 0) return
      const { wallIds } = previewSelectionMove(before, input)
      if (wallIds.length > 0) {
        const latest = get()
        if (wallIds.join('|') !== latest.selectedWallIds.join('|')) {
          latest.selectBox(
            {
              selectedWallIds: wallIds,
              selectedOpeningIds: latest.selectedOpeningIds,
              selectedItemIds: latest.selectedItemIds,
            },
            false,
          )
        }
      }
    },
    duplicateSelectedItem: () => {
      const { selectedItemId, doc, setSelectedItemId, showToast } = get()
      if (!selectedItemId) return null
      const source = doc.items.find((item) => item.id === selectedItemId)
      if (!source) return null

      const offsets: ReadonlyArray<readonly [number, number]> = [
        [25, 25],
        [-25, 25],
        [25, -25],
        [-25, -25],
        [0, 25],
        [25, 0],
        [-25, 0],
        [0, -25],
      ]
      const room = source.roomId
        ? doc.floorplan.rooms.find((r) => r.id === source.roomId)
        : undefined
      const poly = room ? getRoomPolygon(doc, room) : []
      let chosen: readonly [number, number] = [25, 25]
      const host = source.host
      if (host.type === 'item') {
        const target = doc.items.find((i) => i.id === host.itemId)
        const { width, depth } = source.dimensions
        const fit =
          target &&
          (
            [
              [width + 1, 0],
              [-width - 1, 0],
              [0, depth + 1],
              [0, -depth - 1],
            ] as const
          )
            .map(([x, y]) => localToWorld2D({ x: 0, y: 0 }, source.transform.rotationDeg, x, y))
            .find((delta) =>
              surfaceOffset(
                target,
                { x: source.transform.x + delta.x, y: source.transform.y + delta.y },
                source.dimensions,
                source.transform.rotationDeg,
              ),
            )
        if (!fit) {
          showToast(i18n.t('useStudioStore.noSpace'))
          return null
        }
        chosen = [fit.x, fit.y]
      } else if (poly.length >= 3) {
        const fit = offsets.find(([dx, dy]) => {
          const corners = getOrientedBoxCorners(
            { x: source.transform.x + dx, y: source.transform.y + dy },
            source.dimensions.width,
            source.dimensions.depth,
            source.transform.rotationDeg,
            0.5,
          )
          return corners.every((pt) => pointInPolygon(pt, poly, 3.5))
        })
        if (fit) chosen = fit
      }

      try {
        let duplicated: SceneItem | null = null
        engine.runBatch(i18n.t('useStudioStore.duplicate', { name: itemName(source) }), (e) => {
          duplicated = e.placeAtPosition({
            catalogId: source.catalogId,
            ...(host.type === 'item' ? { surfaceHostId: host.itemId } : {}),
            name: source.name,
            ...(source.roomId !== undefined ? { roomId: source.roomId } : {}),
            x: source.transform.x + chosen[0],
            y: source.transform.y + chosen[1],
            z: source.transform.z,
            rotationDeg: source.transform.rotationDeg,
            dimensions: source.dimensions,
            colors: source.colors,
          })
        })
        if (duplicated) {
          const created = duplicated as SceneItem
          setSelectedItemId(created.id)
          showToast(i18n.t('useStudioStore.duplicated', { name: itemName(created) }))
          return created
        }
        return null
      } catch (err) {
        showToast(err instanceof Error ? err.message : i18n.t('useStudioStore.copyFailed'))
        return null
      }
    },
    setSelectedWallId: (id) => get().selectWall(id),
    selectWall: (id, options) => {
      const s = get()
      if (!s.doc.floorplan.walls.some((w) => w.id === id)) return
      const ids = options?.chain ? getCollinearWallIds(s.doc, id) : [id]
      set({
        ...(options?.toggle
          ? selection(
              toggleId(s.selectedWallIds, id),
              s.selectedOpeningIds,
              s.selectedItemIds,
              s.selectedWallId,
            )
          : selection(ids.length ? ids : [id], [], [], id)),
        rightTab: 'inspector',
        tool: 'select',
      })
    },
    setSelectedWallIds: (ids) => {
      const { doc, selectedWallId } = get()
      const wallSet = new Set(doc.floorplan.walls.map((w) => w.id))
      const valid = Array.from(new Set(ids)).filter((id) => wallSet.has(id))
      set({ ...selection(valid, [], [], selectedWallId), rightTab: 'inspector', tool: 'select' })
    },
    setSelectedOpeningId: (id, toggle) =>
      set((s) => ({
        ...(id && toggle
          ? selection(s.selectedWallIds, toggleId(s.selectedOpeningIds, id), s.selectedItemIds)
          : selection([], id ? [id] : [])),
        rightTab: 'inspector',
        tool: 'select',
      })),
    setSelectedItemId: (id, toggle) =>
      set((s) => ({
        ...(id && toggle
          ? selection(s.selectedWallIds, s.selectedOpeningIds, toggleId(s.selectedItemIds, id))
          : selection([], [], id ? [id] : [])),
        audit: id && !toggle && s.audit?.issue.itemIds.includes(id) ? s.audit : null,
        tool: typeof s.tool === 'object' ? 'select' : s.tool,
        rightTab: id ? 'inspector' : s.rightTab,
      })),
    setSelectedRoomId: (selectedRoomId) => set({ ...selection(), selectedRoomId }),
    selectBox: (ids, additive) => {
      const s = get()
      const merge = (prev: string[], next: string[]) =>
        additive ? [...new Set([...prev, ...next])] : next
      set({
        ...selection(
          merge(s.selectedWallIds, ids.selectedWallIds),
          merge(s.selectedOpeningIds, ids.selectedOpeningIds),
          merge(s.selectedItemIds, ids.selectedItemIds),
          additive ? s.selectedWallId : null,
        ),
        rightTab: 'inspector',
      })
    },
    setHighlightedAddedIds: (highlightedAddedIds) => set({ highlightedAddedIds }),
    setLeftTab: (leftTab) => set({ leftTab, leftSidebarCollapsed: false, audit: null }),
    inspectIssue: (issue, preview) => {
      if (!issue) return set({ audit: null })
      const { doc, issues } = get()
      if (!issues.includes(issue)) return
      const repair = preview ? suggestRepair(doc, issue) : undefined
      const id = repair && 'move' in repair ? repair.move.itemId : issue.itemIds[0]
      set({
        ...selection([], !id && issue.openingId ? [issue.openingId] : [], id ? [id] : []),
        selectedRoomId: !id && !issue.openingId ? (issue.roomId ?? null) : null,
        tool: 'select',
        viewMode: '2d',
        rightTab: 'inspector',
        underlayCalibration: null,
        measureProjection: null,
        audit: repair ? { issue, repair } : { issue },
      })
    },
    acceptRepair: () => {
      // Every engine revision clears the inspection via selection(), including remote edits.
      const { audit, revision, showToast } = get()
      const repair = audit?.repair
      if (!repair || !('move' in repair) || engine.getRevision() !== revision) return
      try {
        engine.modifyItem(repair.move)
        showToast(i18n.t('audit.applied'))
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error))
      }
    },
    setRightTab: (rightTab) => set({ rightTab, rightSidebarCollapsed: false }),

    showToast: (msg) => {
      if (toastTimer !== null) globalThis.clearTimeout(toastTimer)
      set({ toast: domainMessage(msg) })
      toastTimer = globalThis.setTimeout(() => {
        set({ toast: null })
      }, 2600)
    },

    setTheme: (theme) => {
      engine.setTheme(theme)
    },

    setUnit: (unit) => {
      engine.setUnit(unit)
    },

    setSketchyMode: (enabled) => {
      engine.setSketchyMode(enabled)
    },

    undo: () => {
      if (engine.undo()) {
        set({ highlightedAddedIds: [] })
        get().showToast(i18n.t('useStudioStore.undo'))
      }
    },

    redo: () => {
      if (engine.redo()) {
        get().showToast(i18n.t('useStudioStore.redo'))
      }
    },

    jumpHistory: (delta) => {
      const steps = engine.jumpHistory(delta)
      if (steps > 0) {
        set({ highlightedAddedIds: [] })
        get().showToast(
          delta < 0
            ? i18n.t('useStudioStore.back', { steps })
            : i18n.t('useStudioStore.forward', { steps }),
        )
      }
    },

    setAutoSaveEnabled: (enabled) => {
      writeAutoSavePref(enabled)
      if (!enabled) {
        cancelPendingAutosave()
        set({ autoSaveEnabled: false, isAutoSaving: false })
        get().showToast(i18n.t('useStudioStore.paused'))
        return
      }
      set({ autoSaveEnabled: true })
      if (get().hasUnsavedChanges) {
        void get().flushAutoSave()
      }
      get().showToast(i18n.t('useStudioStore.enabled'))
    },

    registerThumbnailCapturer: (capturer) => {
      thumbnailCapturer = capturer
    },

    hydrateLocalProjects: async () => {
      if (typeof indexedDB === 'undefined') return
      try {
        const {
          consumeLegacyAutosaveDraft,
          listSavedProjects,
          loadSavedProjectFromDb,
          saveProjectToDb,
        } = await import('../lib/storage.js')

        let restoreId = readLastProjectId()
        const legacyDraft = await consumeLegacyAutosaveDraft()
        if (legacyDraft) {
          const migrated = parseSceneDocument(legacyDraft.document)
          await saveProjectToDb(migrated)
          restoreId = migrated.meta.id
          writeLastProjectId(restoreId)
        }

        const list = await listSavedProjects()
        set({ savedProjects: list })

        if (restoreId) {
          const record = await loadSavedProjectFromDb(restoreId)
          if (record) {
            suppressAutosave = true
            try {
              engine.loadDocument(
                record.document,
                i18n.t('useStudioStore.restore', { title: record.title }),
              )
            } finally {
              suppressAutosave = false
            }
            set({
              ...selection(),
              highlightedAddedIds: [],
              hasUnsavedChanges: false,
              lastSavedAt: record.updatedAt,
              autosavedAt: null,
              underlay: null,
              underlayCalibration: null,
            })
            await get().loadUnderlayForProject(record.id)
            return
          }
          writeLastProjectId(null)
        }

        await get().loadUnderlayForProject(get().doc.meta.id)
      } catch {
        // ignore startup hydration errors in restricted environments
      }
    },

    flushAutoSave: async () => {
      cancelPendingAutosave()
      const s = get()
      if (!s.autoSaveEnabled || !s.hasUnsavedChanges || typeof indexedDB === 'undefined') return
      await persistSnapshotToProjects(engine.getDocument(), engine.getRevision(), s.underlay, true)
    },

    loadTemplate: (kind) => {
      flushPendingSnapshotBeforeSwitch()
      void remote.stop()
      const meta = STARTER_TEMPLATES.find((t) => t.id === kind)
      const label = meta
        ? i18n.t('useStudioStore.load', { name: i18n.t(`template.${meta.id}.name`) })
        : i18n.t('useStudioStore.template')
      const nextDoc = createStarterTemplateDoc(kind)
      suppressAutosave = true
      try {
        engine.loadDocument(nextDoc, label)
      } finally {
        suppressAutosave = false
      }
      writeLastProjectId(null)
      set({
        ...selection(),
        highlightedAddedIds: [],
        hasUnsavedChanges: false,
        lastSavedAt: null,
        autosavedAt: null,
        underlay: null,
        underlayCalibration: null,
      })
      get().showToast(
        meta
          ? i18n.t('useStudioStore.loaded', { name: i18n.t(`template.${meta.id}.name`) })
          : i18n.t('useStudioStore.templateLoaded'),
      )
    },

    importProjectDocument: async (raw, fileName) => {
      const parsed = parseSceneDocument(raw)
      flushPendingSnapshotBeforeSwitch()
      void remote.stop()

      const fallbackTitle =
        fileName.replace(/(\.traceroom)?\.json$/i, '').trim() ||
        i18n.t('useStudioStore.importTitle')
      const freshDoc = structuredClone(parsed)
      freshDoc.meta.id = createFreshProjectId()
      freshDoc.meta.title = freshDoc.meta.title.trim() || fallbackTitle

      suppressAutosave = true
      try {
        engine.loadDocument(
          freshDoc,
          i18n.t('useStudioStore.import', { title: freshDoc.meta.title }),
        )
      } finally {
        suppressAutosave = false
      }

      const loadedDoc = engine.getDocument()
      set({
        ...selection(),
        highlightedAddedIds: [],
        hasUnsavedChanges: false,
        autosavedAt: null,
        underlay: null,
        underlayCalibration: null,
      })

      if (typeof indexedDB !== 'undefined') {
        const { saveProjectToDb, listSavedProjects } = await import('../lib/storage.js')
        const saved = await saveProjectToDb(loadedDoc)
        writeLastProjectId(saved.id)
        const list = await listSavedProjects()
        set({
          savedProjects: list,
          lastSavedAt: saved.updatedAt,
          hasUnsavedChanges: false,
        })
      }
      get().showToast(i18n.t('useStudioStore.imported', { title: loadedDoc.meta.title }))
    },

    saveCurrentProject: async (thumbnail) => {
      cancelPendingAutosave()
      const doc = engine.getDocument()
      const saved = await persistSnapshotToProjects(
        doc,
        engine.getRevision(),
        get().underlay,
        false,
        thumbnail,
      )
      if (saved) {
        get().showToast(i18n.t('useStudioStore.saved', { title: projectTitle(doc.meta.title) }))
      }
    },

    saveProjectAsCopy: async (newTitle, thumbnail) => {
      cancelPendingAutosave()
      const doc = engine.getDocument()
      const targetTitle =
        newTitle?.trim() || i18n.t('projectsPanel.copyTitle', { title: doc.meta.title })
      const { saveProjectAsNewToDb, listSavedProjects } = await import('../lib/storage.js')
      const saved = await saveProjectAsNewToDb(doc, targetTitle, thumbnail)
      writeLastProjectId(saved.id)
      void remote.stop()
      suppressAutosave = true
      try {
        engine.loadDocument(saved.document, i18n.t('useStudioStore.saveAs', { title: saved.title }))
      } finally {
        suppressAutosave = false
      }
      const list = await listSavedProjects()
      set({
        savedProjects: list,
        hasUnsavedChanges: false,
        lastSavedAt: saved.updatedAt,
        autosavedAt: null,
      })
      get().showToast(i18n.t('useStudioStore.savedAs', { title: saved.title }))
    },

    refreshProjects: async () => {
      const { listSavedProjects } = await import('../lib/storage.js')
      const list = await listSavedProjects()
      set({ savedProjects: list })
    },

    openSavedProject: (record) => {
      flushPendingSnapshotBeforeSwitch()
      void remote.stop()
      suppressAutosave = true
      try {
        engine.loadDocument(record.document, i18n.t('useStudioStore.open', { title: record.title }))
      } finally {
        suppressAutosave = false
      }
      writeLastProjectId(record.id)
      set({
        ...selection(),
        highlightedAddedIds: [],
        hasUnsavedChanges: false,
        lastSavedAt: record.updatedAt,
        autosavedAt: null,
        underlay: null,
        underlayCalibration: null,
      })
      void get().loadUnderlayForProject(record.id)
      get().showToast(i18n.t('useStudioStore.opened', { title: record.title }))
    },

    renameSavedProject: async (id, newTitle) => {
      const trimmed = newTitle.trim()
      if (!trimmed) return
      const { renameSavedProjectInDb, listSavedProjects } = await import('../lib/storage.js')
      const updated = await renameSavedProjectInDb(id, trimmed)
      if (!updated) return
      if (get().doc.meta.id === id && get().doc.meta.title !== trimmed) {
        suppressAutosave = true
        try {
          engine.setTitle(trimmed)
        } finally {
          suppressAutosave = false
        }
      }
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast(i18n.t('useStudioStore.renamed', { trimmed }))
    },

    duplicateSavedProject: async (id) => {
      const { duplicateSavedProjectInDb, listSavedProjects } = await import('../lib/storage.js')
      const copy = await duplicateSavedProjectInDb(id)
      if (!copy) return
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast(i18n.t('useStudioStore.copied', { title: copy.title }))
    },

    removeSavedProject: async (id) => {
      const { deleteSavedProject, listSavedProjects } = await import('../lib/storage.js')
      await deleteSavedProject(id)
      if (get().doc.meta.id === id) {
        writeLastProjectId(null)
      }
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast(i18n.t('useStudioStore.removed'))
    },

    setBridgeUrl: (bridgeUrl) => set({ bridgeUrl }),

    connectBridge: (overrideUrl) => {
      if (get().remote.status !== 'idle') return
      const url = (overrideUrl ?? get().bridgeUrl).trim()
      if (!url) return
      get().disconnectBridge()
      set({ bridgeUrl: url, bridgeStatus: 'connecting', bridgeError: null })
      try {
        const ws = new WebSocket(url)
        bridgeSocket = ws
        ws.onopen = () => {
          set({ bridgeStatus: 'connected', bridgeError: null })
          get().showToast(i18n.t('useStudioStore.connected'))
        }
        ws.onmessage = (evt) => {
          if (bridgeSocket !== ws) return
          try {
            const msg = JSON.parse(String(evt.data)) as {
              type?: string
              doc?: SceneDocument
              label?: string
            }
            if (msg.type === 'sync' && msg.doc) {
              suppressBridgePush = true
              try {
                engine.loadDocument(msg.doc, msg.label ?? i18n.t('useStudioStore.sync'))
              } finally {
                suppressBridgePush = false
              }
            }
          } catch {
            // ignore bad message
          }
        }
        ws.onerror = () => {
          set({
            bridgeStatus: 'error',
            bridgeError: i18n.t('useStudioStore.failed'),
          })
        }
        ws.onclose = () => {
          if (bridgeSocket === ws) {
            bridgeSocket = null
            set((s) => ({
              bridgeStatus: s.bridgeStatus === 'error' ? 'error' : 'disconnected',
            }))
          }
        }
      } catch (err) {
        set({
          bridgeStatus: 'error',
          bridgeError: err instanceof Error ? err.message : String(err),
        })
      }
    },

    disconnectBridge: () => {
      if (bridgeSocket) {
        bridgeSocket.close()
        bridgeSocket = null
      }
      set({ bridgeStatus: 'disconnected', bridgeError: null })
    },
  }
})
