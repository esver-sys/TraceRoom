import { formatLength, formatLengthValue, getWallGeometry, quantize } from '@traceroom/core'
import type { Opening, SceneDocument, Unit } from '@traceroom/schema'
import { i18n } from '../../i18n/index.js'

// Use the same screen directions for the dimensions, the hinge and the offset origin.
export function openingMeasurements(
  doc: SceneDocument,
  opening: Opening,
  unit: Unit = doc.meta.unit,
) {
  const geom = getWallGeometry(doc, opening.wallId)
  if (!geom) return null
  const { x, y } = geom.tangent
  const horizontal = Math.abs(x) >= Math.abs(y)
  const forward = (horizontal ? x : y) > 0
  const first = horizontal ? i18n.t('openingInspector.left') : i18n.t('openingInspector.top')
  const last = horizontal ? i18n.t('openingInspector.right') : i18n.t('openingInspector.bottom')
  const fromStart = quantize(opening.offsetCm - opening.width / 2)
  const fromEnd = quantize(geom.length - opening.offsetCm - opening.width / 2)
  const d1 = forward ? fromStart : fromEnd
  const d2 = forward ? fromEnd : fromStart
  return {
    start: forward ? first : last,
    end: forward ? last : first,
    label: i18n.t('openingInspector.distances', {
      first,
      size: formatLengthValue(d1, unit),
      last,
      size4: formatLength(d2, unit),
    }),
  }
}
