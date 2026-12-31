import { formatLength, formatLengthValue } from '@traceroom/core'
import { useTranslation } from 'react-i18next'
import { roomName } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'
import { displacement, useMeasurements } from './projection-store.js'

export function ItemDistances({ id }: { id: string }) {
  const { t } = useTranslation()
  const values = useMeasurements((s) => s.projection?.values)
  const unit = useStudioStore((s) => s.doc.meta.unit)
  if (!values?.item || values.item.id !== id) return null
  const { room } = values.item
  const move = displacement(values, unit)
  return (
    <section
      aria-label={t('selectionMeasurements.clearances')}
      className="space-y-2 rounded-lg border border-[#B6D5C8] bg-[#F4FAF7] p-2.5 text-[11px] text-[#2B6251]"
    >
      <div className="flex justify-between gap-2 font-medium">
        <span>{t('selectionMeasurements.distance', { unit })}</span>
        <span className="truncate">
          {room ? roomName(room.roomName) : t('selectionMeasurements.outside')}
        </span>
      </div>
      {room && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          {room.rulers.map(({ wallId, direction, distanceCm }) => (
            <div key={wallId} className="flex justify-between gap-1">
              <span>
                {t(`direction.${direction}`)} <small className="text-[#637F75]">{wallId}</small>
              </span>
              <strong className="tabular-nums">{formatLengthValue(distanceCm, unit)}</strong>
            </div>
          ))}
        </div>
      )}
      {move && <div className="font-medium tabular-nums">{move}</div>}
    </section>
  )
}

export function WallDistances() {
  const { t } = useTranslation()
  const values = useMeasurements((s) => s.projection?.values)
  const unit = useStudioStore((s) => s.doc.meta.unit)
  if (!values?.walls.length) return null
  return (
    <section
      aria-label={t('selectionMeasurements.wallGaps')}
      className="space-y-2 rounded-lg border border-[#B6D5C8] bg-[#F4FAF7] p-2.5 text-[11px] text-[#2B6251] tabular-nums"
    >
      <div className="flex justify-between gap-2 font-medium">
        <span>{t('selectionMeasurements.summary')}</span>
        <strong>{displacement(values, unit)}</strong>
      </div>
      {values.walls.map((wall) => (
        <div key={wall.wallId} className="space-y-1 border-t border-[#D4E6DF] pt-1.5">
          <div className="flex justify-between">
            <span>{wall.wallId}</span>
            <strong>
              {t('selectionMeasurements.size', {
                size: formatLengthValue(wall.lengthCm, unit),
                size2: formatLength(wall.heightCm, unit),
              })}
            </strong>
          </div>
          {wall.sides.map((side) => (
            <div key={side.roomId}>
              <div className="font-medium">
                {roomName(side.roomName)} · {t(`direction.${side.direction}`)}
              </div>
              {side.opposite.map((gap) => (
                <div key={gap.wallId} className="flex justify-between">
                  <span>
                    {t('selectionMeasurements.to')}
                    {t(`direction.${gap.direction}`)} {gap.wallId} {t('selectionMeasurements.gap')}
                  </span>
                  <strong>{formatLength(gap.distanceCm, unit)}</strong>
                </div>
              ))}
            </div>
          ))}
          {wall.angles.length > 0 && (
            <div className="flex flex-wrap gap-x-2 gap-y-1 text-[#825923]">
              <span>{t('selectionMeasurements.angle')}</span>
              {wall.angles.map((a) => (
                <span key={a.otherId}>
                  {a.end} · {a.otherId} {a.angleDeg}°
                </span>
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  )
}
