import { formatLength } from '@traceroom/core'
import {
  type ClearanceLabelProjection,
  type ItemPlacementPreview,
  type OpeningPreview,
  type RoomLabelProjection,
  isItemPlacementTool,
  isOpeningPlacementTool,
} from '@traceroom/renderer'
import { useTranslation } from 'react-i18next'
import { domainMessage, roomName } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'
import { MeasurementLabels } from '../measurements/MeasurementLabels.js'
import { openingMeasurements } from '../measurements/opening-measurements.js'
import { useMeasurements } from '../measurements/projection-store.js'

export function PreviewLabels({
  roomLabels,
  openingPreview,
  itemPlacementPreview,
  clearanceLabels,
}: {
  roomLabels: RoomLabelProjection[]
  openingPreview: OpeningPreview | null
  itemPlacementPreview: ItemPlacementPreview | null
  clearanceLabels: ClearanceLabelProjection[]
}) {
  const { t } = useTranslation()
  const { doc, viewMode, tool } = useStudioStore()
  const unit = doc.meta.unit
  const live = useMeasurements((s) => s.projection?.values)
  const measurements = openingPreview?.opening.wallId
    ? openingMeasurements(doc, openingPreview.opening, unit)
    : null

  const snapBadge = itemPlacementPreview
    ? itemPlacementPreview.snappedCorner
      ? t('canvasStage.cornerSnap')
      : itemPlacementPreview.snappedWall
        ? t('canvasStage.wallSnap')
        : itemPlacementPreview.host.type === 'item'
          ? t('canvasStage.surfaceSnap')
          : itemPlacementPreview.snappedAlign
            ? t('canvasStage.alignSnap')
            : null
    : null

  return (
    <>
      {/* Projected Architectural Room Labels */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {roomLabels.map((lbl) => (
          <div
            key={lbl.roomId}
            style={{
              left: `${lbl.screenX}px`,
              top: `${lbl.screenY}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute rounded px-1.5 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap ${
              doc.meta.theme === 'blueprint'
                ? 'bg-[#162F4D]/70 text-[#CFE6FF] border border-[#4E7FAD]/40'
                : 'bg-[#FAF7F0]/75 text-[#585148] border border-[#D8D0C0]/70'
            }`}
          >
            {roomName(lbl.name)} · <span className="font-mono">{lbl.areaSqm.toFixed(1)}㎡</span>
          </div>
        ))}
      </div>

      {/* Real-time Four-Direction Clearance Labels */}
      {clearanceLabels.length > 0 && (
        <div
          aria-label={t('canvasStage.clearances')}
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {clearanceLabels
            .filter((lbl) => !live?.item?.room || lbl.targetKind !== 'wall')
            .map((lbl) => (
              <div
                key={lbl.direction}
                style={{
                  left: `${lbl.screenX}px`,
                  top: `${lbl.screenY}px`,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`absolute rounded-sm px-1 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                  lbl.tight ? 'bg-[#FFF8EB]/95 text-[#9C6112]' : 'bg-white/90 text-[#24654F]'
                }`}
              >
                {formatLength(lbl.distanceCm, unit)}
              </div>
            ))}
        </div>
      )}

      <MeasurementLabels />
      {/* Opening placement / drag HUD */}
      {(isOpeningPlacementTool(tool) || openingPreview) && (
        <div
          className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-lg border bg-white/95 px-3 py-2 text-xs font-medium tabular-nums text-center whitespace-nowrap shadow-xs ${openingPreview?.error ? 'border-[#C44938] text-[#A83838]' : 'border-[#3D7A68] text-[#2B6251]'}`}
        >
          {measurements
            ? t('canvasStage.width', {
                label: measurements.label,
                size: formatLength(openingPreview?.opening.width ?? 0, unit),
                size3:
                  viewMode === '3d' && openingPreview
                    ? t('canvasStage.height', {
                        size: formatLength(openingPreview.opening.height, unit),
                        size2:
                          openingPreview.opening.placementType === 'in_wall'
                            ? t('canvasStage.sill', {
                                size: formatLength(openingPreview.opening.sillHeight, unit),
                              })
                            : '',
                      })
                    : '',
              })
            : isOpeningPlacementTool(tool) && tool.wallId
              ? t('canvasStage.approach')
              : t('canvasStage.snapToWall')}
          {openingPreview?.error ? (
            <div className="mt-1">{domainMessage(openingPreview.error)}</div>
          ) : (
            <span>
              {' '}
              · {isOpeningPlacementTool(tool) ? t('canvasStage.place') : t('canvasStage.release')}{' '}
              {t('canvasStage.cancel')}
            </span>
          )}
        </div>
      )}

      {/* Item placement preview HUD */}
      {isItemPlacementTool(tool) && (
        <div
          className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-lg border bg-white/95 px-3 py-1.5 text-xs font-medium tabular-nums text-center whitespace-nowrap shadow-xs ${
            itemPlacementPreview?.error
              ? 'border-[#C44938] text-[#A83838]'
              : 'border-[#3D7A68] text-[#2B6251]'
          }`}
        >
          {itemPlacementPreview ? (
            <>
              <span>
                {t('canvasStage.preview', {
                  name: t(`catalog.${itemPlacementPreview.catalogId}.name`),
                  rotationDeg: itemPlacementPreview.rotationDeg,
                })}
              </span>
              {snapBadge && (
                <span className="ml-1.5 rounded bg-[#EDF6F2] px-1.5 py-0.5 text-[10px] text-[#24654F]">
                  {snapBadge}
                </span>
              )}
              {itemPlacementPreview.error ? (
                <div className="mt-0.5 text-[11px]">
                  {domainMessage(itemPlacementPreview.error)}
                </div>
              ) : (
                <span className="ml-1.5 font-normal text-[#5B7A6F]">
                  {t('canvasStage.placementKeys')}
                </span>
              )}
            </>
          ) : (
            <span>{t('canvasStage.movePreview')}</span>
          )}
        </div>
      )}
    </>
  )
}
