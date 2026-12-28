import {
  type BatchDiff,
  TraceRoomEngine,
  computeItemDiff,
  runLocalSmartLayout,
} from '@traceroom/core'
import type { SceneDocument, SceneItem, ValidationIssue } from '@traceroom/schema'

export interface AiDraft {
  revision: number
  doc: SceneDocument
  diff: BatchDiff
  changes: string[]
  issues: ValidationIssue[]
  previewUrl: string
}

export type LayoutPreset = Parameters<typeof runLocalSmartLayout>[1]

function describeEdit(before: SceneItem, after: SceneItem) {
  const fields = []
  if (JSON.stringify(before.transform) !== JSON.stringify(after.transform))
    fields.push('位置或朝向')
  if (JSON.stringify(before.dimensions) !== JSON.stringify(after.dimensions)) fields.push('尺寸')
  if (JSON.stringify(before.colors) !== JSON.stringify(after.colors)) fields.push('配色')
  if (before.name !== after.name) fields.push('名称')
  return fields.length ? `${after.name}（${fields.join('、')}）` : after.name
}

// Keep the live engine (including redo, saved projects and bridge subscribers) untouched until approval.
export function startAiDraft(engine: TraceRoomEngine, label: string) {
  const revision = engine.getRevision()
  const draftEngine = new TraceRoomEngine(engine.getDocument())
  const before = draftEngine.getDocument()

  function finish(): AiDraft | null {
    if (engine.getRevision() !== revision) throw new Error('场景已更新，已放弃本次 AI 草稿，请重试')
    const doc = draftEngine.getDocument()
    if (JSON.stringify(before) === JSON.stringify(doc)) return null
    const diff = computeItemDiff(before, doc, label)
    const changes: string[] = []
    const originals = new Map(before.items.map((item) => [item.id, item]))
    for (const [action, ids, scene] of [
      ['新增', diff.addedItemIds, doc],
      ['调整', diff.modifiedItemIds, doc],
      ['移除', diff.removedItemIds, before],
    ] as const) {
      if (!ids.length) continue
      const selected = new Set(ids)
      const grouped = new Map<string, string[]>()
      for (const item of scene.items) {
        if (!selected.has(item.id)) continue
        const room = scene.floorplan.rooms.find((r) => r.id === item.roomId)?.name ?? '未归属房间'
        const names = grouped.get(room) ?? []
        const original = originals.get(item.id)
        names.push(action === '调整' && original ? describeEdit(original, item) : item.name)
        grouped.set(room, names)
      }
      for (const [room, names] of grouped) {
        changes.push(`${room} · ${action} ${names.length} 件 · ${names.join('、')}`)
      }
    }
    if (before.meta.theme !== doc.meta.theme) changes.push('切换纸张主题')
    if (before.meta.unit !== doc.meta.unit) changes.push('切换长度单位')
    if (before.meta.sketchyMode !== doc.meta.sketchyMode) changes.push('切换手绘笔触模式')
    if (JSON.stringify(before.floorplan) !== JSON.stringify(doc.floorplan))
      changes.push('调整房间或墙体')
    if (JSON.stringify(before.openings) !== JSON.stringify(doc.openings)) changes.push('调整门窗')
    return {
      revision,
      doc,
      diff,
      changes,
      issues: draftEngine.validate(),
      previewUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(draftEngine.toSvg({ preset: 'compact' }))}`,
    }
  }
  return { draftEngine, finish }
}

export function planPreset(engine: TraceRoomEngine, preset: LayoutPreset) {
  const { draftEngine, finish } = startAiDraft(engine, 'AI 布局')
  if (!draftEngine.getDocument().floorplan.rooms.length) throw new Error('请先绘制闭合房间')
  const logs = runLocalSmartLayout(draftEngine, preset)
  return { logs, draft: finish() }
}

export function acceptAiDraft(engine: TraceRoomEngine, draft: AiDraft) {
  if (engine.getRevision() !== draft.revision) throw new Error('场景已更新，请重新规划')
  engine.loadDocument(draft.doc, draft.diff.label)
}
