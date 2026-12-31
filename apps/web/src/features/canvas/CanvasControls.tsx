import { cmToUnit, formatLength, getUnitStep, unitToCm } from '@traceroom/core'
import { type DrawWallPreview, type TraceRoomViewport, isWallDrawTool } from '@traceroom/renderer'
import { Image as ImageIcon, Magnet, Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useStudioStore } from '../../store/use-studio-store.js'

export function CanvasControls({
  viewportRef,
  drawPreview,
  fixedLength,
  setFixedLength,
}: {
  viewportRef: React.RefObject<TraceRoomViewport | null>
  drawPreview: DrawWallPreview | null
  fixedLength: number | null
  setFixedLength: (v: number | null) => void
}) {
  const { t } = useTranslation()
  const {
    doc,
    viewMode,
    tool,
    snappingEnabled,
    underlay,
    underlayPanelOpen,
    setTool,
    toggleSnapping,
    toggleUnderlayPanel,
  } = useStudioStore()
  const unit = doc.meta.unit
  return (
    <>
      {isWallDrawTool(tool) && (
        <div className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-lg border border-[#9DC6B6] bg-white/95 px-3 py-1.5 text-xs text-[#2B6251] shadow-xs">
          <div className="flex items-center rounded border border-[#CBE0D6] bg-[#F4F9F6] p-0.5 text-[11px]">
            <button
              type="button"
              aria-pressed={tool === 'draw_wall'}
              onClick={() => setTool('draw_wall')}
              className={`rounded px-2 py-0.5 transition ${
                tool === 'draw_wall'
                  ? 'bg-[#3D7A68] text-white font-medium'
                  : 'text-[#4C655C] hover:text-[#2B6251]'
              }`}
            >
              {t('canvasStage.wall')}
            </button>
            <button
              type="button"
              aria-pressed={tool === 'draw_divider'}
              onClick={() => setTool('draw_divider')}
              className={`rounded px-2 py-0.5 transition ${
                tool === 'draw_divider'
                  ? 'bg-[#3D7A68] text-white font-medium'
                  : 'text-[#4C655C] hover:text-[#2B6251]'
              }`}
            >
              {t('canvasStage.divider')}
            </button>
          </div>
          <label className="flex items-center gap-1 border-l border-[#D8E7E0] pl-2">
            {t('canvasStage.length')}{' '}
            <input
              key={`${unit}:${fixedLength ?? 'free'}`}
              aria-label={t('canvasStage.length')}
              type="number"
              min={cmToUnit(10, unit)}
              step={getUnitStep(unit, 0.1)}
              placeholder={t('canvasStage.free')}
              defaultValue={fixedLength === null ? '' : cmToUnit(fixedLength, unit)}
              className="w-20 rounded border border-[#B6D5C8] px-1.5 py-1 tabular-nums focus:outline-[#3D7A68]"
              onKeyDown={(e) => {
                if (e.key === 'Escape')
                  e.currentTarget.value =
                    fixedLength === null ? '' : String(cmToUnit(fixedLength, unit))
                if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
              }}
              onBlur={(e) => {
                const field = e.currentTarget
                if (!field.checkValidity()) {
                  useStudioStore
                    .getState()
                    .showToast(t('canvasStage.minLength', { size: formatLength(10, unit) }))
                  field.value = fixedLength === null ? '' : String(cmToUnit(fixedLength, unit))
                  return
                }
                setFixedLength(field.value ? unitToCm(field.valueAsNumber, unit) : null)
              }}
            />{' '}
            {unit}
          </label>
          {fixedLength !== null ? (
            <button
              type="button"
              className="border-l pl-2 hover:underline"
              onClick={() => setFixedLength(null)}
            >
              {t('canvasStage.clearLength')}
            </button>
          ) : (
            <span className="text-[#787066]">{t('canvasStage.freeHint')}</span>
          )}
        </div>
      )}
      {/* Live Wall Draw Length HUD */}
      {drawPreview && (
        <div
          className={`pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 rounded-full border bg-white/95 px-3 py-1 text-xs font-mono font-medium shadow-xs ${
            drawPreview.closing
              ? 'border-[#2F6F5B] text-[#225846]'
              : 'border-[#3D7A68] text-[#2B6251]'
          }`}
        >
          {drawPreview.angleDeg !== undefined &&
            t('canvasStage.angle', { angleDeg: drawPreview.angleDeg })}
          {drawPreview.closing
            ? t('canvasStage.closeRoom', { size: formatLength(drawPreview.lengthCm, unit) })
            : drawPreview.chained
              ? t('canvasStage.continue', { size: formatLength(drawPreview.lengthCm, unit) })
              : t('canvasStage.draw', { size: formatLength(drawPreview.lengthCm, unit) })}
        </div>
      )}

      {/* Bottom-left Quick Zoom, Snap Toggle & Help */}
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
        <div className="flex items-center rounded-md border border-[#D8D0C0] bg-[#FBF9F4]/92 shadow-xs">
          <button
            type="button"
            onClick={() => viewportRef.current?.zoomBy(1.18)}
            title={t('canvasStage.zoomIn')}
            className="p-1.5 text-[#4C4740] hover:bg-[#EFEAE0] rounded-l-md"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => viewportRef.current?.zoomBy(0.84)}
            title={t('canvasStage.zoomOut')}
            className="p-1.5 text-[#4C4740] hover:bg-[#EFEAE0] border-l border-[#E6DFD1]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => viewportRef.current?.fitToScene()}
            title={t('canvasStage.fit')}
            className="p-1.5 text-[#4C4740] hover:bg-[#EFEAE0] rounded-r-md border-l border-[#E6DFD1]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={toggleSnapping}
          aria-pressed={snappingEnabled}
          title={t('canvasStage.snapHint')}
          className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium shadow-xs transition ${
            snappingEnabled
              ? 'border-[#3D7A68] bg-[#EDF6F2]/95 text-[#2B6251]'
              : 'border-[#D8D0C0] bg-[#FBF9F4]/92 text-[#7A7368] hover:bg-[#EFEAE0]'
          }`}
        >
          <Magnet className="h-3 w-3" />
          <span>{t('canvasStage.snap')}</span>
        </button>

        <button
          type="button"
          onClick={toggleUnderlayPanel}
          aria-pressed={underlayPanelOpen}
          title={t('canvasStage.underlayHint')}
          className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium shadow-xs transition ${
            underlayPanelOpen || underlay
              ? 'border-[#3D7A68] bg-[#EDF6F2]/95 text-[#2B6251]'
              : 'border-[#D8D0C0] bg-[#FBF9F4]/92 text-[#544E46] hover:bg-[#EFEAE0]'
          }`}
        >
          <ImageIcon className="h-3 w-3" />
          <span>{underlay ? t('canvasStage.loaded') : t('canvasStage.underlay')}</span>
        </button>

        <span className="hidden md:inline-block rounded-md border border-[#DED7C8]/80 bg-[#FBF9F4]/85 px-2.5 py-1 text-[11px] text-[#7A7368]">
          {viewMode === '2d' ? t('canvasStage.planHint') : t('canvasStage.viewHint')}{' '}
          {t('canvasStage.keys')}
        </span>
      </div>
    </>
  )
}
