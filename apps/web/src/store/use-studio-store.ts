import {
  type LocalAiActionLog,
  TraceRoomEngine,
  createBlankRoomDoc,
  createStarterStudioDoc,
  runLocalSmartLayout,
} from '@traceroom/core'
import type { InteractionTool, ViewMode, WallCutawayMode } from '@traceroom/renderer'
import type { BomSummary, SceneDocument, ThemeId, ValidationIssue } from '@traceroom/schema'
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

  // Actions
  syncFromEngine: () => void
  setViewMode: (mode: ViewMode) => void
  setWallCutawayMode: (mode: WallCutawayMode) => void
  setTool: (tool: InteractionTool) => void
  removeSelectedWall: () => void
  setSelectedWallId: (id: string) => void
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
  runPresetLayout: (
    preset: 'cozy_living' | 'minimal_study_bedroom' | 'nordic_refresh',
  ) => LocalAiActionLog[]

  setBridgeUrl: (url: string) => void
  connectBridge: (url?: string) => void
  disconnectBridge: () => void
}

const engine = new TraceRoomEngine(createStarterStudioDoc())
let bridgeSocket: WebSocket | null = null
let suppressBridgePush = false
let toastTimer: number | null = null

export const useStudioStore = create<StudioState>((set, get) => {
  const pushToBridgeIfConnected = (doc: SceneDocument, revision: number, label?: string) => {
    if (suppressBridgePush) return
    if (bridgeSocket && bridgeSocket.readyState === WebSocket.OPEN) {
      bridgeSocket.send(JSON.stringify({ type: 'push', revision, doc, label }))
    }
  }

  engine.subscribe((doc, revision, label) => {
    const history = engine.getHistoryMeta()
    const { selectedWallId, selectedOpeningId, tool } = get()
    set({
      selectedWallId: doc.floorplan.walls.some((w) => w.id === selectedWallId)
        ? selectedWallId
        : null,
      selectedOpeningId: doc.openings.some((op) => op.id === selectedOpeningId)
        ? selectedOpeningId
        : null,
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
    selectedWallId: null,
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
      set(
        viewMode === '3d'
          ? { viewMode, tool: 'select', selectedWallId: null, selectedOpeningId: null }
          : { viewMode },
      ),
    setWallCutawayMode: (wallCutawayMode) => set({ wallCutawayMode }),
    setTool: (tool) =>
      set(
        tool === 'select'
          ? { tool }
          : {
              tool,
              viewMode: '2d',
              selectedWallId: null,
              selectedOpeningId: null,
              selectedItemId: null,
              selectedRoomId: null,
              rightTab: 'inspector',
            },
      ),
    removeSelectedWall: () => {
      const { selectedWallId, doc, showToast } = get()
      if (!selectedWallId) return
      const count = doc.openings.filter((op) => op.wallId === selectedWallId).length
      try {
        if (engine.removeWall(selectedWallId))
          showToast(count ? `已删除墙体和 ${count} 个门窗，可撤销` : '已删除墙体，可撤销')
      } catch (err) {
        showToast(err instanceof Error ? err.message : '删除墙体失败')
      }
    },
    setSelectedWallId: (selectedWallId) =>
      set({
        selectedWallId,
        selectedItemId: null,
        selectedOpeningId: null,
        selectedRoomId: null,
        rightTab: 'inspector',
        tool: 'select',
      }),
    setSelectedOpeningId: (selectedOpeningId) =>
      set({
        selectedWallId: null,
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
        selectedOpeningId: null,
        tool: typeof s.tool === 'object' ? 'select' : s.tool,
        rightTab: selectedItemId ? 'inspector' : s.rightTab,
      })),
    setSelectedRoomId: (selectedRoomId) =>
      set({ selectedRoomId, selectedWallId: null, selectedOpeningId: null }),
    setHighlightedAddedIds: (highlightedAddedIds) => set({ highlightedAddedIds }),
    setLeftTab: (leftTab) => set({ leftTab }),
    setRightTab: (rightTab) => set({ rightTab }),

    showToast: (msg) => {
      if (toastTimer !== null) window.clearTimeout(toastTimer)
      set({ toast: msg })
      toastTimer = window.setTimeout(() => {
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

    runPresetLayout: (preset) => {
      const beforeIds = new Set(engine.getDocument().items.map((i) => i.id))
      const logs = runLocalSmartLayout(engine, preset)
      const added = engine
        .getDocument()
        .items.filter((i) => !beforeIds.has(i.id))
        .map((i) => i.id)
      set({ highlightedAddedIds: added, selectedItemId: null })
      get().showToast('AI 语义规划已完成，可用右上角一键撤回')
      return logs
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
