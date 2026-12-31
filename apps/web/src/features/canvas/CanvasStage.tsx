import { formatLength, formatLengthValue } from '@traceroom/core'
import { PanelLeftOpen, PanelRightOpen } from 'lucide-react'
import { useImperativeHandle } from 'react'
import { useTranslation } from 'react-i18next'
import { domainMessage } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'
import { AuditOverlay } from '../audit/AuditOverlay.js'
import { MeasureOverlay } from '../measurements/MeasureOverlay.js'
import { UnderlayCalibration } from '../underlay/UnderlayCalibration.js'
import { CanvasControls } from './CanvasControls.js'
import { PreviewLabels } from './PreviewLabels.js'
import { useCanvasShortcuts } from './useCanvasShortcuts.js'
import { useViewport } from './useViewport.js'

export interface CanvasStageHandle {
  rotateQuarter: (dir: 1 | -1) => void
  capturePng: () => string | null
  fitToScene: () => void
  rotatePlacementPreview: (deltaDeg?: number) => void
  clearMeasurement: () => void
}

interface CanvasStageProps {
  ref?: React.Ref<CanvasStageHandle>
}

export function CanvasStage({ ref }: CanvasStageProps) {
  const {
    containerRef,
    viewportRef,
    auditFrame,
    selectionBox,
    roomLabels,
    wallSelection,
    openingSelection,
    itemSelection,
    openingPreview,
    itemPlacementPreview,
    clearanceLabels,
    measureProjection,
    calibrationProjection,
    calibrationDraft,
    setCalibrationDraft,
    drawPreview,
    fixedLength,
    setFixedLength,
  } = useViewport()
  useCanvasShortcuts(viewportRef)
  const { t } = useTranslation()
  const {
    audit,
    doc,
    viewMode,
    leftSidebarCollapsed,
    rightSidebarCollapsed,
    toggleLeftSidebar,
    toggleRightSidebar,
  } = useStudioStore()
  const unit = doc.meta.unit
  useImperativeHandle(ref, () => ({
    rotateQuarter: (dir) => viewportRef.current?.rotateQuarter(dir),
    capturePng: () => viewportRef.current?.capturePng() ?? null,
    fitToScene: () => viewportRef.current?.fitToScene(),
    rotatePlacementPreview: (deltaDeg = 90) =>
      viewportRef.current?.rotatePlacementPreview(deltaDeg),
    clearMeasurement: () => viewportRef.current?.clearMeasurement(),
  }))

  return (
    <div className="relative flex-1 h-full overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
      {audit && viewMode === '2d' && (
        <AuditOverlay viewport={viewportRef} frame={auditFrame} audit={audit} doc={doc} />
      )}

      {selectionBox && (
        <div
          aria-label={t('canvasStage.selection')}
          className="pointer-events-none absolute z-20 border border-[#30745E] bg-[#398869]/15"
          style={selectionBox}
        />
      )}
      {/* Sidebar expand handles when collapsed */}
      {leftSidebarCollapsed && (
        <button
          type="button"
          onClick={toggleLeftSidebar}
          aria-label={t('canvasStage.openLeft')}
          title={t('canvasStage.openLeftKey')}
          className="absolute top-3 left-3 z-10 flex items-center gap-1 rounded-md border border-[#D8D0C0] bg-[#FBF9F4]/95 px-2 py-1.5 text-xs font-medium text-[#4C4740] shadow-xs hover:bg-[#EFEAE0]"
        >
          <PanelLeftOpen className="h-3.5 w-3.5" />
          <span>{t('canvasStage.tools')}</span>
        </button>
      )}
      {rightSidebarCollapsed && (
        <button
          type="button"
          onClick={toggleRightSidebar}
          aria-label={t('canvasStage.openRight')}
          title={t('canvasStage.openRightKey')}
          className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-md border border-[#D8D0C0] bg-[#FBF9F4]/95 px-2 py-1.5 text-xs font-medium text-[#4C4740] shadow-xs hover:bg-[#EFEAE0]"
        >
          <span>{t('canvasStage.properties')}</span>
          <PanelRightOpen className="h-3.5 w-3.5" />
        </button>
      )}

      <PreviewLabels
        roomLabels={roomLabels}
        openingPreview={openingPreview}
        itemPlacementPreview={itemPlacementPreview}
        clearanceLabels={clearanceLabels}
      />
      <UnderlayCalibration
        viewportRef={viewportRef}
        calibrationProjection={calibrationProjection}
        calibrationDraft={calibrationDraft}
        setCalibrationDraft={setCalibrationDraft}
      />
      <MeasureOverlay viewportRef={viewportRef} measureProjection={measureProjection} />
      {wallSelection && (
        <div className="pointer-events-none absolute inset-0 text-center">
          {wallSelection.corners?.map(({ id, pos }) => (
            <span
              key={id}
              aria-label={t('canvasStage.corner', { id })}
              style={{ left: pos.x, top: pos.y }}
              className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[#347862] bg-white shadow-sm"
            />
          ))}
          {wallSelection.start &&
            wallSelection.end &&
            (
              [
                ['A', wallSelection.start],
                ['B', wallSelection.end],
              ] as const
            ).map(([label, pt]) => (
              <span
                key={label}
                style={{ left: pt.x, top: pt.y }}
                className="absolute -translate-x-1/2 -translate-y-1/2 grid place-items-center size-5 rounded-full border-2 border-[#347862] bg-white font-mono text-[11px] font-semibold text-[#24654F] shadow-sm"
              >
                {label}
              </span>
            ))}
          {wallSelection.heightHandle && (
            <span
              aria-label={t('canvasStage.resizeWall')}
              style={{
                left: wallSelection.heightHandle.pos.x,
                top: wallSelection.heightHandle.pos.y,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold shadow-sm whitespace-nowrap ${
                wallSelection.error
                  ? 'border-[#C44938] text-[#A83838]'
                  : 'border-[#347862] text-[#24654F]'
              }`}
            >
              {t('canvasStage.wallHeight', {
                size: formatLength(wallSelection.heightHandle.heightCm, unit),
              })}
            </span>
          )}
          {wallSelection.angleDeg !== undefined && (
            <div
              style={{ left: wallSelection.label.x, top: wallSelection.label.y }}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded bg-[#2B6251] px-2 py-1 text-white font-mono text-xs shadow-sm whitespace-nowrap"
            >
              {wallSelection.start && `${formatLength(wallSelection.lengthCm, unit)} · `}
              {wallSelection.angleDeg}°{wallSelection.snapped ? t('canvasStage.snapped') : ''}
            </div>
          )}
          {wallSelection.error && (
            <div className="inline-block mt-3 rounded-lg border border-[#C44938] bg-white/95 px-3 py-2 text-xs text-[#A83838]">
              {domainMessage(wallSelection.error)}
            </div>
          )}
        </div>
      )}

      {openingSelection && (
        <div className="pointer-events-none absolute inset-0">
          {openingSelection.resizeHandles.map((h) => (
            <span
              key={h.id}
              aria-label={t(`openingHandle.${h.id}`)}
              style={{
                left: h.pos.x,
                top: h.pos.y,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 size-2.5 rounded-[2px] border-2 shadow-sm transition-transform ${
                openingSelection.error
                  ? 'border-[#C44938] bg-[#FDF2F2]'
                  : h.active
                    ? 'scale-125 border-[#347862] bg-[#347862]'
                    : 'border-[#347862] bg-white'
              }`}
            />
          ))}
          {openingSelection.heightHandle && (
            <span
              aria-label={t('canvasStage.resizeOpening')}
              style={{
                left: openingSelection.heightHandle.pos.x,
                top: openingSelection.heightHandle.pos.y,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 px-2 py-0.5 font-mono text-[11px] font-semibold shadow-sm whitespace-nowrap ${
                openingSelection.error
                  ? 'border-[#C44938] bg-white text-[#A83838]'
                  : openingSelection.activeHandleId === 'height'
                    ? 'border-[#347862] bg-[#347862] text-white'
                    : 'border-[#347862] bg-white text-[#24654F]'
              }`}
            >
              {t('canvasStage.heightHandle')}{' '}
              {formatLength(openingSelection.heightHandle.heightCm, unit)}
              {openingSelection.isWindow
                ? t('canvasStage.sill', {
                    size: formatLengthValue(openingSelection.sillHeightCm, unit),
                  })
                : ''}
            </span>
          )}
        </div>
      )}

      {itemSelection && (
        <div className="pointer-events-none absolute inset-0">
          {itemSelection.resizeHandles.map((h) => (
            <span
              key={h.id}
              aria-label={t(`itemHandle.${h.id}`)}
              style={{
                left: h.pos.x,
                top: h.pos.y,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 border-2 border-[#347862] shadow-sm transition-transform ${
                h.kind === 'corner' ? 'size-2.5 rounded-full' : 'size-2.5 rounded-[2px]'
              } ${h.active ? 'scale-125 bg-[#347862]' : 'bg-white'}`}
            />
          ))}
          {itemSelection.handle && itemSelection.mode && (
            <span
              aria-label={
                itemSelection.mode === 'elevation'
                  ? t('canvasStage.adjustElevation')
                  : t('canvasStage.resizeItem')
              }
              style={{
                left: itemSelection.handle.pos.x,
                top: itemSelection.handle.pos.y,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#347862] px-2 py-0.5 font-mono text-[11px] font-semibold shadow-sm whitespace-nowrap ${
                itemSelection.activeHandleId === 'vertical'
                  ? 'bg-[#347862] text-white'
                  : 'bg-white text-[#24654F]'
              }`}
            >
              ↕{' '}
              {itemSelection.mode === 'elevation'
                ? t('canvasStage.elevation')
                : t('canvasStage.shortHeight')}{' '}
              {formatLength(itemSelection.handle.valueCm, unit)}
            </span>
          )}
          {itemSelection.resizing && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-[#3D7A68] bg-white/95 px-3 py-1 font-mono text-xs font-medium text-[#2B6251] whitespace-nowrap shadow-xs">
              {t('canvasStage.shortWidth')}{' '}
              {formatLengthValue(itemSelection.dimensions.width, unit)}{' '}
              {t('canvasStage.shortDepth')}{' '}
              {formatLengthValue(itemSelection.dimensions.depth, unit)}{' '}
              {t('canvasStage.timesHeight')} {formatLength(itemSelection.dimensions.height, unit)}
              {itemSelection.elevationCm > 0 &&
                t('canvasStage.offset', { size: formatLength(itemSelection.elevationCm, unit) })}
              <span className="ml-1.5 font-sans text-[11px] text-[#5B7A6F]">
                {t('canvasStage.fine', { size: formatLength(1, unit) })}
              </span>
            </div>
          )}
        </div>
      )}

      <CanvasControls
        viewportRef={viewportRef}
        drawPreview={drawPreview}
        fixedLength={fixedLength}
        setFixedLength={setFixedLength}
      />
    </div>
  )
}
