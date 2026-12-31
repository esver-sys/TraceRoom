import {
  type BatchDiff,
  TraceRoomEngine,
  computeItemDiff,
  runLocalSmartLayout,
} from '@traceroom/core'
import type { SceneDocument, SceneItem, ValidationIssue } from '@traceroom/schema'
import { i18n } from '../../i18n/index.js'
import { itemName, roomName } from '../../i18n/scene.js'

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
    fields.push(i18n.t('aiDraft.position'))
  if (JSON.stringify(before.dimensions) !== JSON.stringify(after.dimensions))
    fields.push(i18n.t('aiDraft.size'))
  if (JSON.stringify(before.colors) !== JSON.stringify(after.colors))
    fields.push(i18n.t('aiDraft.color'))
  if (before.name !== after.name) fields.push(i18n.t('blueprintPrintSheet.name'))
  return fields.length
    ? i18n.t('aiDraft.edit', { name: itemName(after), fields: fields.join(i18n.t('aiDraft.list')) })
    : itemName(after)
}

// Keep the live engine (including redo, saved projects and bridge subscribers) untouched until approval.
export function startAiDraft(engine: TraceRoomEngine, label: string) {
  const revision = engine.getRevision()
  const draftEngine = new TraceRoomEngine(engine.getDocument())
  const before = draftEngine.getDocument()

  function finish(): AiDraft | null {
    if (engine.getRevision() !== revision) throw new Error(i18n.t('aiDraft.stale'))
    const doc = draftEngine.getDocument()
    if (JSON.stringify(before) === JSON.stringify(doc)) return null
    const diff = computeItemDiff(before, doc, label)
    const changes: string[] = []
    const originals = new Map(before.items.map((item) => [item.id, item]))
    for (const [action, ids, scene] of [
      ['added', diff.addedItemIds, doc],
      ['edited', diff.modifiedItemIds, doc],
      ['removed', diff.removedItemIds, before],
    ] as const) {
      if (!ids.length) continue
      const selected = new Set(ids)
      const grouped = new Map<string, string[]>()
      for (const item of scene.items) {
        if (!selected.has(item.id)) continue
        const room =
          scene.floorplan.rooms.find((r) => r.id === item.roomId)?.name ?? i18n.t('aiDraft.outside')
        const names = grouped.get(room) ?? []
        const original = originals.get(item.id)
        names.push(action === 'edited' && original ? describeEdit(original, item) : itemName(item))
        grouped.set(room, names)
      }
      for (const [room, names] of grouped) {
        changes.push(
          i18n.t('aiDraft.changes', {
            room: roomName(room),
            action: i18n.t(`aiDraft.${action}`),
            total: names.length,
            name: names.join(i18n.t('aiDraft.list')),
          }),
        )
      }
    }
    if (before.meta.theme !== doc.meta.theme) changes.push(i18n.t('aiDraft.theme'))
    if (before.meta.unit !== doc.meta.unit) changes.push(i18n.t('aiDraft.unit'))
    if (before.meta.sketchyMode !== doc.meta.sketchyMode) changes.push(i18n.t('aiDraft.sketch'))
    if (JSON.stringify(before.floorplan) !== JSON.stringify(doc.floorplan))
      changes.push(i18n.t('aiDraft.plan'))
    if (JSON.stringify(before.openings) !== JSON.stringify(doc.openings))
      changes.push(i18n.t('aiDraft.openings'))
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
  const { draftEngine, finish } = startAiDraft(engine, i18n.t('aiDraft.label'))
  if (!draftEngine.getDocument().floorplan.rooms.length) throw new Error(i18n.t('aiDraft.draw'))
  const logs = runLocalSmartLayout(draftEngine, preset)
  const draft = finish()
  if (i18n.language !== 'zh') {
    const doc = draftEngine.getDocument()
    const total = (draft?.issues ?? draftEngine.validate()).length
    for (const log of logs) {
      const room = doc.floorplan.rooms.find((entry) => entry.id === log.args.roomId)
      log.result = i18n.t(`preset.${log.tool}`, {
        defaultValue: log.result,
        room: room && roomName(room.name),
        name: log.args.catalogId && i18n.t(`catalog.${log.args.catalogId}.name`),
        total,
      })
    }
  }
  return { logs, draft }
}

export function acceptAiDraft(engine: TraceRoomEngine, draft: AiDraft) {
  if (engine.getRevision() !== draft.revision) throw new Error(i18n.t('aiDraft.retry'))
  engine.loadDocument(draft.doc, draft.diff.label)
}
