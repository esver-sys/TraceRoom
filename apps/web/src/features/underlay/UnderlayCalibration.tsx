import { cmToUnit, getUnitStep, unitToCm } from '@traceroom/core'
import type { TraceRoomViewport, UnderlayCalibrationProjection } from '@traceroom/renderer'
import type { Unit } from '@traceroom/schema'
import { useTranslation } from 'react-i18next'
import { useStudioStore } from '../../store/use-studio-store.js'
import { UnderlayPanel } from './UnderlayPanel.js'

export function UnderlayCalibration({
  viewportRef,
  calibrationProjection,
  calibrationDraft,
  setCalibrationDraft,
}: {
  viewportRef: React.RefObject<TraceRoomViewport | null>
  calibrationProjection: UnderlayCalibrationProjection | null
  calibrationDraft: { text: string; unit: Unit } | null
  setCalibrationDraft: (v: { text: string; unit: Unit } | null) => void
}) {
  const { t } = useTranslation()
  const { doc, tool, underlayPanelOpen, setTool, applyUnderlayCalibration } = useStudioStore()
  const unit = doc.meta.unit
  // Keep the original typed value so repeated unit changes never compound rounding.
  const calibrationInput = !calibrationDraft
    ? String(cmToUnit(calibrationProjection?.currentCm ?? 0, unit))
    : calibrationDraft.unit === unit || !calibrationDraft.text
      ? calibrationDraft.text
      : String(cmToUnit(unitToCm(Number(calibrationDraft.text), calibrationDraft.unit), unit))
  return (
    <>
      {/* Underlay Scale Calibration HUD */}
      {tool === 'calibrate_underlay' && (
        <>
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-lg border border-[#D96B27] bg-white/95 px-3 py-1.5 text-xs font-medium text-[#9A4210] whitespace-nowrap shadow-xs">
            {calibrationProjection?.locked ? (
              <>
                <label className="flex items-center gap-1.5">
                  {t('canvasStage.distance')}{' '}
                  <input
                    type="number"
                    aria-label={t('canvasStage.calibration')}
                    min={cmToUnit(10, unit)}
                    max={cmToUnit(10000, unit)}
                    step={getUnitStep(unit, 0.1)}
                    value={calibrationInput}
                    onChange={(e) => setCalibrationDraft({ text: e.target.value, unit })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        applyUnderlayCalibration(unitToCm(Number(calibrationInput), unit))
                      } else if (e.key === 'Escape') {
                        viewportRef.current?.clearUnderlayCalibration()
                        setTool('select')
                      }
                    }}
                    className="w-20 rounded border border-[#E5B08C] px-1.5 py-0.5 font-mono text-[#2A2723] tabular-nums focus:outline-[#D96B27]"
                  />
                  {unit}
                </label>
                <button
                  type="button"
                  onClick={() => applyUnderlayCalibration(unitToCm(Number(calibrationInput), unit))}
                  className="rounded bg-[#D96B27] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#B8571C]"
                >
                  {t('canvasStage.apply')}
                </button>
                <button
                  type="button"
                  onClick={() => viewportRef.current?.clearUnderlayCalibration()}
                  className="rounded border border-[#E5C5B0] px-2 py-1 text-[11px] text-[#7D4B2A] hover:bg-[#FDF3EC]"
                >
                  {t('canvasStage.reset')}
                </button>
              </>
            ) : (
              <span>{t('canvasStage.calibrate')}</span>
            )}
          </div>
          {calibrationProjection && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {(
                [
                  ['A', calibrationProjection.startScreen],
                  ['B', calibrationProjection.endScreen],
                ] as const
              ).map(([lbl, pt]) => (
                <span
                  key={lbl}
                  style={{ left: pt.x, top: pt.y }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 grid place-items-center size-5 rounded-full border-2 border-[#D96B27] bg-white font-mono text-[11px] font-semibold text-[#B55014] shadow-sm"
                >
                  {lbl}
                </span>
              ))}
            </div>
          )}
        </>
      )}

      {tool === 'move_underlay' && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 rounded-full border border-[#3D7A68] bg-white/95 px-3 py-1 text-xs font-medium text-[#2B6251] whitespace-nowrap shadow-xs">
          {t('canvasStage.dragUnderlay')}
        </div>
      )}

      {underlayPanelOpen && tool !== 'calibrate_underlay' && tool !== 'move_underlay' && (
        <UnderlayPanel />
      )}
    </>
  )
}
