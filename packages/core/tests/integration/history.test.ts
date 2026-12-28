import { describe, expect, it, vi } from 'vitest'
import { TraceRoomEngine, createStarterStudioDoc } from '../../src/index.js'

describe('Engine history and notifications', () => {
  it('reports a change of catalog under a reused short ID as replacement', () => {
    const engine = new TraceRoomEngine()
    const old = engine.placeAtPosition({ catalogId: 'desk', x: 100, y: 200 })
    const diff = engine.runBatch('replace', (draft) => {
      draft.removeItem(old.id)
      draft.placeAtPosition({ catalogId: 'armchair', x: 100, y: 200 })
    })
    expect(diff).toEqual({
      label: 'replace',
      addedItemIds: [old.id],
      removedItemIds: [old.id],
      modifiedItemIds: [],
    })
  })

  it('returns nested item diffs but records and publishes only the outer transaction', () => {
    const engine = new TraceRoomEngine()
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 200, y: 200 })
    const rug = engine.placeAtPosition({ catalogId: 'rug', x: 150, y: 200 })
    const before = engine.getDocument()
    const revision = engine.getRevision()
    const notify = vi.fn()
    engine.subscribe(notify)
    const diff = engine.runBatch('arrange', (outer) => {
      expect(outer).toBe(engine)
      outer.modifyItem({ itemId: desk.id, x: 210 })
      const inner = outer.runBatch('decorate', (nested) => {
        nested.placeRelativeTo({
          catalogId: 'lamp_table',
          targetItemId: desk.id,
          relation: 'on_top_of',
        })
        nested.removeItem(rug.id)
      })
      expect(inner).toEqual({
        label: 'decorate',
        addedItemIds: ['it3'],
        modifiedItemIds: [],
        removedItemIds: [rug.id],
      })
      expect(notify).not.toHaveBeenCalled()
    })
    const after = engine.getDocument()
    expect(diff).toEqual({
      label: 'arrange',
      addedItemIds: ['it3'],
      modifiedItemIds: [desk.id],
      removedItemIds: [rug.id],
    })
    expect(engine.getHistoryMeta()).toMatchObject({ count: 3, undoLabel: 'arrange' })
    expect(notify).toHaveBeenCalledExactlyOnceWith(after, revision + 3, 'arrange')
    expect(engine.undo()).toBe(true)
    expect(notify).toHaveBeenLastCalledWith(before, revision + 4, '撤销：arrange')
    expect(engine.getHistoryMeta()).toMatchObject({ count: 2, redoLabel: 'arrange' })
    expect(engine.redo()).toBe(true)
    expect(notify).toHaveBeenLastCalledWith(after, revision + 5, '重做：arrange')
  })

  it('restores a failed outer batch without rewinding revisions or disturbing redo', () => {
    const engine = new TraceRoomEngine()
    engine.setTitle('redo target')
    engine.undo()
    const before = engine.getDocument()
    const meta = engine.getHistoryMeta()
    const revision = engine.getRevision()
    const notify = vi.fn()
    engine.subscribe(notify)
    const error = new Error('abort')
    expect(() =>
      engine.runBatch('outer', (outer) => {
        outer.setTitle('temporary')
        outer.runBatch('inner', (inner) => {
          inner.setTheme('blueprint')
          throw error
        })
      }),
    ).toThrow(error)
    expect(engine.getDocument()).toEqual(before)
    expect(engine.getRevision()).toBe(revision + 2)
    expect(engine.getHistoryMeta()).toEqual(meta)
    expect(notify).not.toHaveBeenCalled()
    expect(engine.redo()).toBe(true)
    expect(engine.getDocument().meta.title).toBe('redo target')
    engine.setTitle('new edit')
    expect(notify).toHaveBeenCalledTimes(2)
  })

  it('caps history at 100 entries across commands and batches and clears stale redo', () => {
    const engine = new TraceRoomEngine()
    expect(engine.undo()).toBe(false)
    expect(engine.redo()).toBe(false)
    for (let i = 1; i <= 101; i++) engine.setTitle(String(i))
    engine.runBatch('last', (e) => e.setTitle('102'))
    expect(engine.getHistoryMeta()).toMatchObject({ count: 100, undoLabel: 'last' })
    for (let i = 0; i < 100; i++) expect(engine.undo()).toBe(true)
    expect(engine.getDocument().meta.title).toBe('2')
    expect(engine.canUndo()).toBe(false)
    expect(engine.canRedo()).toBe(true)
    engine.setTitle('branch')
    expect(engine.redo()).toBe(false)
  })

  it('keeps empty batches as a single undo point without advancing the revision', () => {
    const engine = new TraceRoomEngine()
    const notify = vi.fn()
    engine.subscribe(notify)
    const diff = engine.runBatch('empty', (e) => e.setTitle('  '))
    expect(diff).toEqual({
      label: 'empty',
      addedItemIds: [],
      modifiedItemIds: [],
      removedItemIds: [],
    })
    expect(engine.getHistoryMeta()).toMatchObject({ count: 1, undoLabel: 'empty' })
    expect(notify).toHaveBeenCalledExactlyOnceWith(engine.getDocument(), 1, 'empty')
  })

  it('exposes history timeline entries and jumps multiple steps cleanly', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    engine.setTitle('第一步')
    engine.setTheme('blueprint')
    engine.setTitle('第三步')

    const timeline = engine.getHistoryTimeline()
    expect(timeline.map((e) => [e.delta, e.kind, e.label])).toEqual([
      [-1, 'undo', '重命名方案'],
      [-2, 'undo', '切换主题为 blueprint'],
      [-3, 'undo', '重命名方案'],
    ])

    expect(engine.jumpHistory(-2)).toBe(2)
    expect(engine.getDocument().meta.title).toBe('第一步')
    expect(engine.getDocument().meta.theme).toBe('paper_oak')

    const afterJump = engine.getHistoryTimeline()
    expect(afterJump.filter((e) => e.kind === 'redo')).toHaveLength(2)
    expect(engine.jumpHistory(2)).toBe(2)
    expect(engine.getDocument().meta.title).toBe('第三步')
    expect(engine.getDocument().meta.theme).toBe('blueprint')
  })

  it('loads legacy scene JSON containing obsolete variant fields cleanly', () => {
    const base = createStarterStudioDoc()
    const legacyRaw = {
      ...base,
      activeVariantId: 'v1',
      variants: [
        {
          id: 'v1',
          name: '主方案',
          theme: 'paper_oak',
          roomStyles: [],
          items: base.items,
          createdAt: 1,
          updatedAt: 2,
        },
      ],
    }
    const engine = new TraceRoomEngine()
    const loaded = engine.loadDocument(legacyRaw, '导入旧版方案')
    expect(loaded.meta.title).toBe(base.meta.title)
    expect(loaded.items).toHaveLength(base.items.length)
    expect('variants' in loaded).toBe(false)
    expect('activeVariantId' in loaded).toBe(false)
  })
})
