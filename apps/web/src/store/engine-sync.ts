import type { SceneDocument } from '@traceroom/schema'
import { selection } from './selection.js'
import type { StudioContext } from './studio-state.js'

export function subscribeToEngine(
  { set, get, engine }: StudioContext,
  {
    isRestoring,
    scheduleAutosave,
    pushToBridgeIfConnected,
    notifyRemote,
  }: {
    isRestoring: () => boolean
    scheduleAutosave: () => void
    pushToBridgeIfConnected: (doc: SceneDocument, revision: number, label?: string) => void
    notifyRemote: (projectId: string) => void
  },
) {
  return engine.subscribe((doc, revision, label) => {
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
    const markDirty = !isRestoring()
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
    notifyRemote(doc.meta.id)
  })
}
