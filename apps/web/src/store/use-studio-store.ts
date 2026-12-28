import {
  type HistoryTimelineEntry,
  STARTER_TEMPLATES,
  type StarterTemplateId,
  TraceRoomEngine,
  type VariantSummary,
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
import { create } from 'zustand'
import { type RemoteState, createRemoteCanvas } from '../lib/remote-canvas.js'
import type { AutosaveDraftRecord, SavedProjectRecord } from '../lib/storage.js'
import { applyUnderlayScaleCalibration } from '../lib/underlay-image.js'

export type LeftTab = 'catalog' | 'rooms' | 'audit' | 'projects'
export type RightTab = 'inspector' | 'ai' | 'mcp'
export type BridgeStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

interface StudioState extends ObjectSelection {
  engine: TraceRoomEngine
  doc: SceneDocument
  revision: number
  issues: ValidationIssue[]
  bom: BomSummary
  variants: VariantSummary[]
  historyTimeline: HistoryTimelineEntry[]
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | undefined

  hasUnsavedChanges: boolean
  lastSavedAt: number | null
  autosavedAt: number | null
  recoverableDraft: AutosaveDraftRecord | null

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

  // Variants
  createVariant: (name: string, clearItems?: boolean) => boolean
  switchVariant: (variantId: string) => void
  renameVariant: (variantId: string, name: string) => void
  deleteVariant: (variantId: string) => void
  mergeVariantRoom: (sourceVariantId: string, roomId: string, includeRoomStyle?: boolean) => boolean

  // Projects & Auto-save
  loadTemplate: (kind: StarterTemplateId) => void
  importProjectDocument: (raw: unknown, fileName: string) => void
  saveCurrentProject: (thumbnail?: string) => Promise<void>
  saveProjectAsCopy: (newTitle?: string, thumbnail?: string) => Promise<void>
  refreshProjects: () => Promise<void>
  openSavedProject: (record: SavedProjectRecord) => void
  renameSavedProject: (id: string, newTitle: string) => Promise<void>
  duplicateSavedProject: (id: string) => Promise<void>
  removeSavedProject: (id: string) => Promise<void>
  checkRecoverableDraft: () => Promise<void>
  restoreRecoverableDraft: () => Promise<void>
  dismissRecoverableDraft: () => Promise<void>

  setBridgeUrl: (url: string) => void
  connectBridge: (url?: string) => void
  disconnectBridge: () => void
}

const AUTOSAVE_FLAG_KEY = 'traceroom:has_autosave_v1'
const AUTOSAVE_DEBOUNCE_MS = 900

const engine = new TraceRoomEngine(createStarterStudioDoc())
let bridgeSocket: WebSocket | null = null
let suppressBridgePush = false
let suppressAutosave = false
let toastTimer: ReturnType<typeof setTimeout> | null = null
let autosaveTimer: ReturnType<typeof setTimeout> | null = null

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
    if (state.status === 'conflict')
      get().showToast('两边都修改了画布，请在 MCP 桥接中选择要保留的版本')
    if (state.error) get().showToast(state.error)
  })

  const pushToBridgeIfConnected = (doc: SceneDocument, revision: number, label?: string) => {
    if (suppressBridgePush) return
    if (bridgeSocket && bridgeSocket.readyState === WebSocket.OPEN) {
      bridgeSocket.send(JSON.stringify({ type: 'push', revision, doc, label }))
    }
  }

  const scheduleAutosave = () => {
    if (typeof indexedDB === 'undefined') return
    cancelPendingAutosave()
    autosaveTimer = globalThis.setTimeout(() => {
      autosaveTimer = null
      const latestDoc = engine.getDocument()
      void import('../lib/storage.js')
        .then(({ saveAutosaveDraft }) => saveAutosaveDraft(latestDoc))
        .then((saved) => {
          if (get().hasUnsavedChanges) {
            set({ autosavedAt: saved.updatedAt })
          }
        })
        .catch(() => {
          // ignore background autosave failures
        })
    }, AUTOSAVE_DEBOUNCE_MS)
  }

  const clearAutosaveQuietly = () => {
    cancelPendingAutosave()
    if (typeof indexedDB === 'undefined') return
    void import('../lib/storage.js')
      .then(({ clearAutosaveDraft }) => clearAutosaveDraft())
      .catch(() => {
        // ignore
      })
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
      variants: engine.listVariants(),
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
    variants: engine.listVariants(),
    historyTimeline: engine.getHistoryTimeline(),
    canUndo: false,
    canRedo: false,
    undoLabel: undefined,

    hasUnsavedChanges: false,
    lastSavedAt: null,
    autosavedAt: null,
    recoverableDraft: null,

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
        doc: engine.getDocument(),
        revision: engine.getRevision(),
        issues: engine.validate(),
        bom: engine.getBom(),
        variants: engine.listVariants(),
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
        get().showToast('请先在底图上点击确定两点再输入实测长度')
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
          `已完成底图比例尺标定（实测 ${formatLength(realDistanceCm, get().doc.meta.unit)}）并锁定底图，可直接照图画墙`,
        )
        return true
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '标定底图比例尺失败')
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
      get().showToast('已清除当前项目的本地户型底图')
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
          return { tool, measureProjection: null, underlayCalibration: null }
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
        engine.runBatch(`删除 ${count} 个选中对象`, (e) => {
          for (const item of doc.items) {
            if (items.has(item.id) && !(item.host.type === 'item' && items.has(item.host.itemId)))
              e.removeItem(item.id)
          }
          for (const op of doc.openings) {
            if (openings.has(op.id) && !walls.has(op.wallId)) e.removeOpening(op.id)
          }
          for (const id of walls) e.removeWall(id)
        })
        showToast(`已删除 ${count} 个选中对象，可撤销`)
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
            showToast(count ? `已删除墙体和 ${count} 个门窗，可撤销` : '已删除墙体，可撤销')
        } else {
          let removed = 0
          engine.runBatch(`删除 ${ids.length} 段墙体`, (e) => {
            for (const wid of ids) {
              if (e.removeWall(wid)) removed++
            }
          })
          if (removed > 0) {
            showToast(
              count
                ? `已删除 ${removed} 段墙体和 ${count} 个门窗，可撤销`
                : `已删除 ${removed} 段墙体，可撤销`,
            )
          }
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '删除墙体失败')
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
          showToast('原台面没有合适的复制位置')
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
        engine.runBatch(`复制「${source.name}」`, (e) => {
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
          showToast(`已复制「${created.name}」`)
          return created
        }
        return null
      } catch (err) {
        showToast(err instanceof Error ? err.message : '复制家具失败')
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
    setLeftTab: (leftTab) => set({ leftTab, leftSidebarCollapsed: false }),
    setRightTab: (rightTab) => set({ rightTab, rightSidebarCollapsed: false }),

    showToast: (msg) => {
      if (toastTimer !== null) globalThis.clearTimeout(toastTimer)
      set({ toast: msg })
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
        get().showToast('已撤销上一步操作')
      }
    },

    redo: () => {
      if (engine.redo()) {
        get().showToast('已重做操作')
      }
    },

    jumpHistory: (delta) => {
      const steps = engine.jumpHistory(delta)
      if (steps > 0) {
        set({ highlightedAddedIds: [] })
        get().showToast(delta < 0 ? `已回退 ${steps} 步历史` : `已前进 ${steps} 步历史`)
      }
    },

    createVariant: (name, clearItems = false) => {
      try {
        const created = engine.createVariant({ name, clearItems })
        set({
          ...selection(),
        })
        get().showToast(`已新建并切换至分支「${created.name}」`)
        return true
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '新建方案分支失败')
        return false
      }
    },

    switchVariant: (variantId) => {
      try {
        const target = engine.switchVariant({ variantId })
        set({
          ...selection(),
          highlightedAddedIds: [],
        })
        get().showToast(`已切换至方案分支「${target.name}」`)
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '切换分支失败')
      }
    },

    renameVariant: (variantId, name) => {
      try {
        const updated = engine.renameVariant(variantId, name)
        get().showToast(`已将分支重命名为「${updated.name}」`)
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '重命名分支失败')
      }
    },

    deleteVariant: (variantId) => {
      try {
        if (engine.deleteVariant(variantId)) {
          get().showToast('已删除方案分支，可按 Ctrl+Z 撤销')
        }
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '删除分支失败')
      }
    },

    mergeVariantRoom: (sourceVariantId, roomId, includeRoomStyle = true) => {
      try {
        const res = engine.mergeVariantRoom({ sourceVariantId, roomId, includeRoomStyle })
        set({ ...selection(), highlightedAddedIds: [] })
        get().showToast(`已合并「${res.roomName}」布局（${res.mergedItemCount} 件家具），可撤销`)
        return true
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '局部合并失败')
        return false
      }
    },

    loadTemplate: (kind) => {
      void remote.stop()
      const meta = STARTER_TEMPLATES.find((t) => t.id === kind)
      const label = meta ? `加载 ${meta.name}` : '加载模板'
      const nextDoc = createStarterTemplateDoc(kind)
      suppressAutosave = true
      try {
        engine.loadDocument(nextDoc, label)
      } finally {
        suppressAutosave = false
      }
      clearAutosaveQuietly()
      set({
        ...selection(),
        highlightedAddedIds: [],
        hasUnsavedChanges: false,
        autosavedAt: null,
        recoverableDraft: null,
        underlay: null,
        underlayCalibration: null,
      })
      get().showToast(meta ? `已载入「${meta.name}」` : '已载入户型模板')
    },

    importProjectDocument: (raw, fileName) => {
      void remote.stop()
      suppressAutosave = true
      try {
        engine.loadDocument(raw, `导入 ${fileName}`)
      } finally {
        suppressAutosave = false
      }
      clearAutosaveQuietly()
      set({
        ...selection(),
        highlightedAddedIds: [],
        hasUnsavedChanges: false,
        autosavedAt: null,
        recoverableDraft: null,
        underlay: null,
        underlayCalibration: null,
      })
      void get().loadUnderlayForProject(engine.getDocument().meta.id)
      get().showToast(`已成功导入「${fileName}」`)
    },

    saveCurrentProject: async (thumbnail) => {
      cancelPendingAutosave()
      const doc = engine.getDocument()
      const { saveProjectToDb, listSavedProjects, clearAutosaveDraft, saveUnderlayToDb } =
        await import('../lib/storage.js')
      const saved = await saveProjectToDb(doc, thumbnail)
      const currentUnderlay = get().underlay
      if (currentUnderlay) {
        await saveUnderlayToDb(doc.meta.id, currentUnderlay)
      }
      await clearAutosaveDraft()
      const list = await listSavedProjects()
      set({
        savedProjects: list,
        hasUnsavedChanges: false,
        lastSavedAt: saved.updatedAt,
        autosavedAt: null,
        recoverableDraft: null,
      })
      get().showToast(`已保存「${doc.meta.title}」到本地 IndexedDB`)
    },

    saveProjectAsCopy: async (newTitle, thumbnail) => {
      cancelPendingAutosave()
      const doc = engine.getDocument()
      const targetTitle = newTitle?.trim() || `${doc.meta.title} 副本`
      const { saveProjectAsNewToDb, listSavedProjects, clearAutosaveDraft } = await import(
        '../lib/storage.js'
      )
      const saved = await saveProjectAsNewToDb(doc, targetTitle, thumbnail)
      await clearAutosaveDraft()
      void remote.stop()
      suppressAutosave = true
      try {
        engine.loadDocument(saved.document, `另存为「${saved.title}」`)
      } finally {
        suppressAutosave = false
      }
      const list = await listSavedProjects()
      set({
        savedProjects: list,
        hasUnsavedChanges: false,
        lastSavedAt: saved.updatedAt,
        autosavedAt: null,
        recoverableDraft: null,
      })
      get().showToast(`已另存为新方案「${saved.title}」`)
    },

    refreshProjects: async () => {
      const { listSavedProjects } = await import('../lib/storage.js')
      const list = await listSavedProjects()
      set({ savedProjects: list })
    },

    openSavedProject: (record) => {
      void remote.stop()
      suppressAutosave = true
      try {
        engine.loadDocument(record.document, `打开「${record.title}」`)
      } finally {
        suppressAutosave = false
      }
      clearAutosaveQuietly()
      set({
        ...selection(),
        highlightedAddedIds: [],
        hasUnsavedChanges: false,
        lastSavedAt: record.updatedAt,
        autosavedAt: null,
        recoverableDraft: null,
        underlay: null,
        underlayCalibration: null,
      })
      void get().loadUnderlayForProject(record.id)
      get().showToast(`已打开「${record.title}」`)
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
      get().showToast(`已重命名为「${trimmed}」`)
    },

    duplicateSavedProject: async (id) => {
      const { duplicateSavedProjectInDb, listSavedProjects } = await import('../lib/storage.js')
      const copy = await duplicateSavedProjectInDb(id)
      if (!copy) return
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast(`已复制方案「${copy.title}」`)
    },

    removeSavedProject: async (id) => {
      const { deleteSavedProject, listSavedProjects } = await import('../lib/storage.js')
      await deleteSavedProject(id)
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast('已删除本地方案')
    },

    checkRecoverableDraft: async () => {
      try {
        if (
          typeof indexedDB === 'undefined' ||
          typeof localStorage === 'undefined' ||
          localStorage.getItem(AUTOSAVE_FLAG_KEY) !== '1'
        ) {
          return
        }
      } catch {
        return
      }
      const { loadAutosaveDraft, clearAutosaveDraft } = await import('../lib/storage.js')
      const draft = await loadAutosaveDraft()
      if (!draft) {
        await clearAutosaveDraft()
        return
      }
      set({ recoverableDraft: draft })
    },

    restoreRecoverableDraft: async () => {
      const draft = get().recoverableDraft
      if (!draft) return
      const { clearAutosaveDraft } = await import('../lib/storage.js')
      void remote.stop()
      suppressAutosave = true
      try {
        engine.loadDocument(draft.document, `恢复草稿「${draft.title}」`)
      } finally {
        suppressAutosave = false
      }
      await clearAutosaveDraft()
      set({
        ...selection(),
        highlightedAddedIds: [],
        recoverableDraft: null,
        hasUnsavedChanges: true,
        autosavedAt: null,
        underlay: null,
        underlayCalibration: null,
      })
      void get().loadUnderlayForProject(draft.projectId)
      get().showToast(`已恢复未保存草稿「${draft.title}」`)
    },

    dismissRecoverableDraft: async () => {
      const { clearAutosaveDraft } = await import('../lib/storage.js')
      await clearAutosaveDraft()
      set({ recoverableDraft: null })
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
          get().showToast('已连接本地 MCP 实时画布桥接')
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
                engine.loadDocument(msg.doc, msg.label ?? 'MCP 同步')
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
            bridgeError: '连接失败，请确认 traceroom-mcp 桥接已启动且 Token 正确',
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
