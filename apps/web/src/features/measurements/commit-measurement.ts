import {
  formatLength,
  quantize,
  resolveItemGapEdit,
  resolveWallAngleEdit,
  resolveWallGapEdit,
} from '@traceroom/core'
import type { MeasurementProjection } from '@traceroom/renderer'
import { i18n } from '../../i18n/index.js'
import { useStudioStore } from '../../store/use-studio-store.js'

type Label = MeasurementProjection['labels'][number]

export function commit(target: Label['target'], value: number) {
  const { doc, engine, commitWallEdit, commitWallGroupEdit, selectedWallIds, showToast } =
    useStudioStore.getState()
  try {
    if (target.kind === 'length') {
      if (!Number.isFinite(value) || value < 10 || quantize(value) !== value)
        throw new Error(
          i18n.t('selectionMeasurements.minimum', { size: formatLength(10, doc.meta.unit) }),
        )
      commitWallGroupEdit({ wallIds: target.wallIds, lengthCm: value })
    }
    if (target.kind === 'itemGap')
      engine.modifyItem(resolveItemGapEdit(doc, target.itemId, target.wallId, value))
    if (target.kind === 'wallGap')
      commitWallGroupEdit(
        resolveWallGapEdit(doc, selectedWallIds, target.wallId, target.oppositeId, value),
      )
    if (target.kind === 'angle')
      commitWallEdit(
        resolveWallAngleEdit(doc, target.wallId, target.otherId, target.cornerId, value),
      )
  } catch (err) {
    showToast(err instanceof Error ? err.message : i18n.t('selectionMeasurements.failed'))
  }
}
