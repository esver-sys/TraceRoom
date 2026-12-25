import {
  TraceRoomEngine,
  createBlankRoomDoc,
  createStarterStudioDoc,
  getCollinearWallIds,
  getOrientedBoxCorners,
  getRoomPolygon,
  localToWorld2D,
  pointInPolygon,
  surfaceOffset,
} from '@traceroom/core'
import {
  type InteractionTool,
  type MeasureProjection,
  type ViewMode,
  type WallCutawayMode,
  type WallSelectOptions,
  isItemPlacementTool,
} from '@traceroom/renderer'
import type {
  BomSummary,
  ModifyItemInput,
  SceneDocument,
  SceneItem,
  ThemeId,
  ValidationIssue,
} from '@traceroom/schema'
import { create } from 'zustand'
import type { SavedProjectRecord } from '../lib/storage.js'

export type LeftTab = 'catalog' | 'rooms' | 'audit' | 'projects'
export type RightTab = 'inspector' | 'ai' | 'mcp'
export type BridgeStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

interface StudioState {
  engine: TraceRoomEngine
  doc: SceneDocument
  revision: number
  issues: ValidationIssue[]
  bom: BomSummary
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | undefined

  viewMode: ViewMode
  wallCutawayMode: WallCutawayMode
  tool: InteractionTool
  snappingEnabled: boolean
  leftSidebarCollapsed: boolean
  rightSidebarCollapsed: boolean
  measureProjection: MeasureProjection | null
  selectedWallId: string | null
  selectedWallIds: string[]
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

  // Actions
  syncFromEngine: () => void
  setViewMode: (mode: ViewMode) => void
  setWallCutawayMode: (mode: WallCutawayMode) => void
  setTool: (tool: InteractionTool) => void
  setSnappingEnabled: (enabled: boolean) => void
  toggleSnapping: () => void
  setLeftSidebarCollapsed: (collapsed: boolean) => void
  toggleLeftSidebar: () => void
  setRightSidebarCollapsed: (collapsed: boolean) => void
  toggleRightSidebar: () => void
  setMeasureProjection: (measure: MeasureProjection | null) => void
  removeSelectedWall: () => void
  duplicateSelectedItem: () => SceneItem | null
  editItem: (input: ModifyItemInput) => void
  setSelectedWallId: (id: string) => void
  selectWall: (id: string, options?: WallSelectOptions) => void
  setSelectedWallIds: (ids: string[]) => void
  setSelectedOpeningId: (id: string | null) => void
  setSelectedItemId: (id: string | null) => void
  setSelectedRoomId: (id: string | null) => void
  setHighlightedAddedIds: (ids: string[]) => void
  setLeftTab: (tab: LeftTab) => void
  setRightTab: (tab: RightTab) => void
  showToast: (msg: string) => void

  setTheme: (theme: ThemeId) => void
  undo: () => void
  redo: () => void
  loadTemplate: (kind: 'studio' | 'blank') => void
  saveCurrentProject: (thumbnail?: string) => Promise<void>
  refreshProjects: () => Promise<void>
  openSavedProject: (record: SavedProjectRecord) => void
  removeSavedProject: (id: string) => Promise<void>

  setBridgeUrl: (url: string) => void
  connectBridge: (url?: string) => void
  disconnectBridge: () => void
}

const engine = new TraceRoomEngine(createStarterStudioDoc())
let bridgeSocket: WebSocket | null = null
let suppressBridgePush = false
let toastTimer: ReturnType<typeof setTimeout> | null = null

export const useStudioStore = create<StudioState>((set, get) => {
  const pushToBridgeIfConnected = (doc: SceneDocument, revision: number, label?: string) => {
    if (suppressBridgePush) return
    if (bridgeSocket && bridgeSocket.readyState === WebSocket.OPEN) {
      bridgeSocket.send(JSON.stringify({ type: 'push', revision, doc, label }))
    }
  }

  engine.subscribe((doc, revision, label) => {
    const history = engine.getHistoryMeta()
    const {
      selectedWallId,
      selectedWallIds,
      selectedOpeningId,
      selectedItemId,
      selectedRoomId,
      highlightedAddedIds,
      tool,
    } = get()
    const itemIds = new Set(doc.items.map((item) => item.id))
    const wallSet = new Set(doc.floorplan.walls.map((w) => w.id))
    const nextWallIds = selectedWallIds.filter((id) => wallSet.has(id))
    if (nextWallIds.length === 0 && selectedWallId && wallSet.has(selectedWallId)) {
      nextWallIds.push(selectedWallId)
    }
    const nextWallId =
      selectedWallId && nextWallIds.includes(selectedWallId)
        ? selectedWallId
        : (nextWallIds[0] ?? null)
    const nextHighlighted =
      highlightedAddedIds.length > 0
        ? highlightedAddedIds.filter((id) => itemIds.has(id))
        : highlightedAddedIds
    set({
      selectedWallId: nextWallId,
      selectedWallIds: nextWallIds,
      selectedOpeningId: doc.openings.some((op) => op.id === selectedOpeningId)
        ? selectedOpeningId
        : null,
      selectedItemId: selectedItemId && itemIds.has(selectedItemId) ? selectedItemId : null,
      selectedRoomId: doc.floorplan.rooms.some((r) => r.id === selectedRoomId)
        ? selectedRoomId
        : null,
      highlightedAddedIds: nextHighlighted,
      tool: typeof tool === 'object' ? 'select' : tool,
      doc,
      revision,
      issues: engine.validate(),
      bom: engine.getBom(),
      canUndo: engine.canUndo(),
      canRedo: engine.canRedo(),
      undoLabel: history.undoLabel,
    })
    pushToBridgeIfConnected(doc, revision, label)
  })

  return {
    engine,
    doc: engine.getDocument(),
    revision: engine.getRevision(),
    issues: engine.validate(),
    bom: engine.getBom(),
    canUndo: false,
    canRedo: false,
    undoLabel: undefined,

    viewMode: '3d',
    wallCutawayMode: 'auto',
    tool: 'select',
    snappingEnabled: true,
    leftSidebarCollapsed: false,
    rightSidebarCollapsed: false,
    measureProjection: null,
    selectedWallId: null,
    selectedWallIds: [],
    selectedOpeningId: null,
    selectedItemId: null,
    selectedRoomId: null,
    highlightedAddedIds: [],

    leftTab: 'catalog',
    rightTab: 'inspector',
    savedProjects: [],
    toast: null,

    bridgeUrl: 'ws://127.0.0.1:4789?token=',
    bridgeStatus: 'disconnected',
    bridgeError: null,

    syncFromEngine: () => {
      const history = engine.getHistoryMeta()
      set({
        doc: engine.getDocument(),
        revision: engine.getRevision(),
        issues: engine.validate(),
        bom: engine.getBom(),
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
            }
          : { viewMode },
      ),
    setWallCutawayMode: (wallCutawayMode) => set({ wallCutawayMode }),
    setSnappingEnabled: (snappingEnabled) => set({ snappingEnabled }),
    toggleSnapping: () => set((s) => ({ snappingEnabled: !s.snappingEnabled })),
    setLeftSidebarCollapsed: (leftSidebarCollapsed) => set({ leftSidebarCollapsed }),
    toggleLeftSidebar: () => set((s) => ({ leftSidebarCollapsed: !s.leftSidebarCollapsed })),
    setRightSidebarCollapsed: (rightSidebarCollapsed) => set({ rightSidebarCollapsed }),
    toggleRightSidebar: () => set((s) => ({ rightSidebarCollapsed: !s.rightSidebarCollapsed })),
    setMeasureProjection: (measureProjection) => set({ measureProjection }),
    setTool: (tool) =>
      set((s) => {
        if (tool === 'select') {
          return { tool, measureProjection: null }
        }
        if (isItemPlacementTool(tool)) {
          return {
            tool,
            selectedWallId: null,
            selectedWallIds: [],
            selectedOpeningId: null,
            selectedItemId: null,
            selectedRoomId: null,
            measureProjection: null,
            rightTab: 'inspector',
          }
        }
        return {
          tool,
          viewMode: '2d',
          selectedWallId: null,
          selectedWallIds: [],
          selectedOpeningId: null,
          selectedItemId: null,
          selectedRoomId: null,
          measureProjection: tool === 'measure' ? s.measureProjection : null,
          rightTab: 'inspector',
        }
      }),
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
        // Step along the object's own axes so the copy clears the original.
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
    setSelectedWallId: (selectedWallId) =>
      set({
        selectedWallId,
        selectedWallIds: [selectedWallId],
        selectedItemId: null,
        selectedOpeningId: null,
        selectedRoomId: null,
        rightTab: 'inspector',
        tool: 'select',
      }),
    selectWall: (id, options) => {
      const { doc, selectedWallId, selectedWallIds } = get()
      if (!doc.floorplan.walls.some((w) => w.id === id)) return
      let nextIds: string[]
      let nextPrimary: string = id
      if (options?.chain) {
        const chain = getCollinearWallIds(doc, id)
        nextIds = chain.length > 0 ? chain : [id]
        nextPrimary = id
      } else if (options?.toggle) {
        if (selectedWallIds.includes(id)) {
          nextIds = selectedWallIds.length > 1 ? selectedWallIds.filter((w) => w !== id) : [id]
          nextPrimary =
            selectedWallId && nextIds.includes(selectedWallId) ? selectedWallId : (nextIds[0] ?? id)
        } else {
          nextIds = [...selectedWallIds, id]
          nextPrimary = selectedWallId && nextIds.includes(selectedWallId) ? selectedWallId : id
        }
      } else {
        nextIds = [id]
        nextPrimary = id
      }
      set({
        selectedWallId: nextPrimary,
        selectedWallIds: nextIds,
        selectedItemId: null,
        selectedOpeningId: null,
        selectedRoomId: null,
        rightTab: 'inspector',
        tool: 'select',
      })
    },
    setSelectedWallIds: (ids) => {
      const { doc, selectedWallId } = get()
      const wallSet = new Set(doc.floorplan.walls.map((w) => w.id))
      const valid = Array.from(new Set(ids)).filter((id) => wallSet.has(id))
      if (valid.length === 0) {
        set({ selectedWallId: null, selectedWallIds: [] })
        return
      }
      const nextPrimary =
        selectedWallId && valid.includes(selectedWallId) ? selectedWallId : (valid[0] ?? null)
      set({
        selectedWallId: nextPrimary,
        selectedWallIds: valid,
        selectedItemId: null,
        selectedOpeningId: null,
        selectedRoomId: null,
        rightTab: 'inspector',
        tool: 'select',
      })
    },
    setSelectedOpeningId: (selectedOpeningId) =>
      set({
        selectedWallId: null,
        selectedWallIds: [],
        selectedOpeningId,
        selectedItemId: null,
        selectedRoomId: null,
        rightTab: 'inspector',
        tool: 'select',
      }),
    setSelectedItemId: (selectedItemId) =>
      set((s) => ({
        selectedItemId,
        selectedWallId: null,
        selectedWallIds: [],
        selectedOpeningId: null,
        tool: typeof s.tool === 'object' ? 'select' : s.tool,
        rightTab: selectedItemId ? 'inspector' : s.rightTab,
      })),
    setSelectedRoomId: (selectedRoomId) =>
      set({ selectedRoomId, selectedWallId: null, selectedWallIds: [], selectedOpeningId: null }),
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

    loadTemplate: (kind) => {
      const nextDoc = kind === 'studio' ? createStarterStudioDoc() : createBlankRoomDoc()
      engine.loadDocument(nextDoc, kind === 'studio' ? '加载 45㎡ 示范户型' : '新建空白房间')
      set({
        selectedItemId: null,
        selectedRoomId: null,
        selectedWallId: null,
        selectedWallIds: [],
        selectedOpeningId: null,
        highlightedAddedIds: [],
      })
      get().showToast(kind === 'studio' ? '已载入 45㎡ 示范户型' : '已新建空白白描房间')
    },

    saveCurrentProject: async (thumbnail) => {
      const doc = engine.getDocument()
      const { saveProjectToDb, listSavedProjects } = await import('../lib/storage.js')
      await saveProjectToDb(doc, thumbnail)
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast(`已保存「${doc.meta.title}」到本地 IndexedDB`)
    },

    refreshProjects: async () => {
      const { listSavedProjects } = await import('../lib/storage.js')
      const list = await listSavedProjects()
      set({ savedProjects: list })
    },

    openSavedProject: (record) => {
      engine.loadDocument(record.document, `打开「${record.title}」`)
      set({
        selectedItemId: null,
        selectedRoomId: null,
        selectedWallId: null,
        selectedWallIds: [],
        selectedOpeningId: null,
        highlightedAddedIds: [],
      })
      get().showToast(`已打开「${record.title}」`)
    },

    removeSavedProject: async (id) => {
      const { deleteSavedProject, listSavedProjects } = await import('../lib/storage.js')
      await deleteSavedProject(id)
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast('已删除本地方案')
    },

    setBridgeUrl: (bridgeUrl) => set({ bridgeUrl }),

    connectBridge: (overrideUrl) => {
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
