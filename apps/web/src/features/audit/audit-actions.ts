import { suggestRepair } from '@traceroom/core'
import { i18n } from '../../i18n/index.js'
import { selection } from '../../store/selection.js'
import type { StudioContext, StudioState } from '../../store/studio-state.js'

export function createAuditActions({ set, get, engine }: StudioContext) {
  return {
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
  } satisfies Partial<StudioState>
}
