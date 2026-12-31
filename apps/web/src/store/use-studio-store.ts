import { TraceRoomEngine, createStarterStudioDoc, getCollinearWallIds } from '@traceroom/core'
import { isItemPlacementTool } from '@traceroom/renderer'
import { create } from 'zustand'
import { createAuditActions } from '../features/audit/audit-actions.js'
import { createLocalBridge } from '../features/bridge/local-bridge.js'
import { createRemoteCanvas } from '../features/bridge/remote-canvas.js'
import { createAutosave } from '../features/projects/autosave.js'
import { createProjectActions } from '../features/projects/project-actions.js'
import { loadAutoSaveEnabled } from '../features/projects/project-metadata.js'
import { createUnderlayActions } from '../features/underlay/underlay-actions.js'
import { i18n } from '../i18n/index.js'
import { domainMessage } from '../i18n/scene.js'
import { createEditActions } from './edit-actions.js'
import { subscribeToEngine } from './engine-sync.js'
import { selection, toggleId } from './selection.js'
import type { StudioState } from './studio-state.js'

export type { LeftTab, RightTab, BridgeStatus } from './studio-state.js'
const engine = new TraceRoomEngine(createStarterStudioDoc())
let toastTimer: ReturnType<typeof setTimeout> | null = null
export const useStudioStore = create<StudioState>((set, get) => {
  const remote = createRemoteCanvas(engine, (state) => {
    set({ remote: state })
    if (state.status === 'conflict') get().showToast(i18n.t('useStudioStore.conflict'))
    if (state.error) get().showToast(state.error)
  })

  const ctx = { engine, set, get }
  const local = createLocalBridge(ctx)
  const autosave = createAutosave(ctx)
  const projects = createProjectActions(ctx, autosave, remote.stop)
  subscribeToEngine(ctx, {
    isRestoring: projects.isRestoring,
    scheduleAutosave: autosave.scheduleAutosave,
    pushToBridgeIfConnected: local.pushToBridgeIfConnected,
    notifyRemote: remote.changed,
  })
  return {
    ...local.actions,
    ...autosave.actions,
    ...projects.actions,
    ...createUnderlayActions(ctx),
    ...createEditActions(ctx),
    ...createAuditActions(ctx),
    engine,
    doc: engine.getDocument(),
    revision: engine.getRevision(),
    issues: engine.validate(),
    bom: engine.getBom(),
    historyTimeline: engine.getHistoryTimeline(),
    canUndo: false,
    canRedo: false,
    undoLabel: undefined,

    autoSaveEnabled: loadAutoSaveEnabled(),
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
      if (local.hasSocket()) get().disconnectBridge()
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
  }
})
