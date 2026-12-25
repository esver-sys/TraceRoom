import type { SceneDocument } from '@traceroom/schema'

export interface HistoryEntry {
  label: string
  before: SceneDocument
  after: SceneDocument
  timestamp: number
}

export interface BatchDiff {
  label: string
  addedItemIds: string[]
  modifiedItemIds: string[]
  removedItemIds: string[]
}

export interface HistoryTimelineEntry {
  /** Signed delta relative to current state: negative = undo steps, positive = redo steps */
  delta: number
  label: string
  timestamp: number
  kind: 'undo' | 'redo'
}

const HISTORY_LIMIT = 100

export class EngineHistory {
  private readonly undoStack: HistoryEntry[] = []
  private readonly redoStack: HistoryEntry[] = []

  record(label: string, before: SceneDocument, after: SceneDocument): void {
    // The caller already owns the before snapshot. Keep the new live document out of the stack.
    this.undoStack.push({ label, before, after: structuredClone(after), timestamp: Date.now() })
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift()
    this.redoStack.length = 0
  }

  canUndo(): boolean {
    return this.undoStack.length > 0
  }

  canRedo(): boolean {
    return this.redoStack.length > 0
  }

  getHistoryMeta() {
    const lastUndo = this.undoStack[this.undoStack.length - 1]
    const lastRedo = this.redoStack[this.redoStack.length - 1]
    return {
      undoLabel: lastUndo?.label,
      redoLabel: lastRedo?.label,
      count: this.undoStack.length,
    }
  }

  getTimeline(): HistoryTimelineEntry[] {
    const entries: HistoryTimelineEntry[] = []
    // Newest undoable actions first (delta -1, -2, ...), followed by redoable actions (delta +1, +2, ...)
    for (let i = this.undoStack.length - 1; i >= 0; i--) {
      const e = this.undoStack[i]
      if (!e) continue
      entries.push({
        delta: i - this.undoStack.length,
        label: e.label,
        timestamp: e.timestamp,
        kind: 'undo',
      })
    }
    for (let i = this.redoStack.length - 1; i >= 0; i--) {
      const e = this.redoStack[i]
      if (!e) continue
      entries.push({
        delta: this.redoStack.length - i,
        label: e.label,
        timestamp: e.timestamp,
        kind: 'redo',
      })
    }
    return entries
  }

  undo(): HistoryEntry | undefined {
    const entry = this.undoStack.pop()
    if (entry) this.redoStack.push(entry)
    return entry
  }

  redo(): HistoryEntry | undefined {
    const entry = this.redoStack.pop()
    if (entry) this.undoStack.push(entry)
    return entry
  }
}

export function computeItemDiff(
  before: SceneDocument,
  after: SceneDocument,
  label: string,
): BatchDiff {
  const beforeMap = new Map(before.items.map((i) => [i.id, i]))
  const afterMap = new Map(after.items.map((i) => [i.id, i]))
  const addedItemIds: string[] = []
  const modifiedItemIds: string[] = []
  const removedItemIds: string[] = []

  // A cleared room can reuse short IDs for entirely different furniture in one batch.
  for (const [id, item] of afterMap) {
    const prev = beforeMap.get(id)
    if (prev?.catalogId !== item.catalogId) addedItemIds.push(id)
    else if (JSON.stringify(prev) !== JSON.stringify(item)) modifiedItemIds.push(id)
  }
  for (const [id, item] of beforeMap) {
    if (afterMap.get(id)?.catalogId !== item.catalogId) removedItemIds.push(id)
  }

  return { label, addedItemIds, modifiedItemIds, removedItemIds }
}
