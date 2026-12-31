import { formatSignedLengthValue } from '@traceroom/core'
import type { MeasurementProjection, SelectionMeasurements } from '@traceroom/renderer'
import type { Unit } from '@traceroom/schema'
import { create } from 'zustand'
import { i18n } from '../../i18n/index.js'

// Camera movement changes screen coordinates only. Keep the transient
// measurements outside the document and subscribe the inspector to values.
export const useMeasurements = create<{ projection: MeasurementProjection | null }>(() => ({
  projection: null,
}))

export function displacement(values: SelectionMeasurements, unit: Unit) {
  if (values.shiftCm !== undefined)
    return i18n.t('selectionMeasurements.shift', {
      size: formatSignedLengthValue(values.shiftCm, unit),
      unit,
    })
  const delta = values.translation ?? values.item?.delta
  if (delta && (delta.x || delta.y))
    return `ΔX ${formatSignedLengthValue(delta.x, unit)} · ΔY ${formatSignedLengthValue(delta.y, unit)} ${unit}`
  return null
}
