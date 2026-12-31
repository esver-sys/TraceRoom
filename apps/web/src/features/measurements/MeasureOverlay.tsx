import { formatLength, formatLengthValue } from '@traceroom/core'
import type { MeasureProjection, TraceRoomViewport } from '@traceroom/renderer'
import { useTranslation } from 'react-i18next'
import { useStudioStore } from '../../store/use-studio-store.js'

export function MeasureOverlay({
  viewportRef,
  measureProjection,
}: {
  viewportRef: React.RefObject<TraceRoomViewport | null>
  measureProjection: MeasureProjection | null
}) {
  const { t } = useTranslation()
  const { doc, tool } = useStudioStore()
  const unit = doc.meta.unit
  return (
    <>
      {/* Measure tool HUD & projected distance badge */}
      {tool === 'measure' && (
        <>
          <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full border border-[#3D7A68] bg-white/95 px-3 py-1 text-xs font-medium text-[#2B6251] whitespace-nowrap shadow-xs">
            {measureProjection ? (
              <>
                <span className="font-mono font-semibold">
                  {formatLength(measureProjection.distanceCm, unit)} (
                  {unit === 'm'
                    ? `${Math.round(measureProjection.distanceCm)} cm`
                    : `${(measureProjection.distanceCm / 100).toFixed(2)} m`}
                  )
                </span>
                <span className="font-mono text-[11px] text-[#5B7A6F]">
                  ΔX {formatLengthValue(measureProjection.dxCm, unit)} · ΔY{' '}
                  {formatLength(measureProjection.dyCm, unit)}
                </span>
                <button
                  type="button"
                  onClick={() => viewportRef.current?.clearMeasurement()}
                  className="pointer-events-auto rounded bg-[#EDF6F2] px-1.5 py-0.5 text-[11px] text-[#2B6251] hover:bg-[#DCEEE6]"
                >
                  {t('canvasStage.clear')}
                </button>
              </>
            ) : (
              <span>{t('canvasStage.measure')}</span>
            )}
          </div>
          {measureProjection && measureProjection.distanceCm >= 1 && (
            <div
              aria-label={t('canvasStage.reading')}
              style={{
                left: `${measureProjection.midScreen.x}px`,
                top: `${measureProjection.midScreen.y - 16}px`,
                transform: 'translate(-50%, -50%)',
              }}
              className="pointer-events-none absolute rounded bg-[#2B6251] px-2 py-0.5 font-mono text-xs font-semibold text-white tabular-nums whitespace-nowrap shadow-sm"
            >
              {formatLength(measureProjection.distanceCm, unit)}
            </div>
          )}
        </>
      )}
    </>
  )
}
