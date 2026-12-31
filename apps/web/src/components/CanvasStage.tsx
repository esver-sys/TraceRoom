import { cmToUnit, formatLength, formatLengthValue, getUnitStep, unitToCm } from '@traceroom/core'
import {
  type AuditFrame,
  type ClearanceLabelProjection,
  type DrawWallPreview,
  type ItemPlacementPreview,
  type ItemSelectionProjection,
  type MeasureProjection,
  type OpeningPreview,
  type OpeningSelectionProjection,
  type RoomLabelProjection,
  type SelectionBox,
  TraceRoomViewport,
  type UnderlayCalibrationProjection,
  type WallSelectionProjection,
  isItemPlacementTool,
  isOpeningPlacementTool,
  isWallDrawTool,
} from '@traceroom/renderer'
import type { Unit } from '@traceroom/schema'
import {
  Image as ImageIcon,
  Magnet,
  Maximize2,
  PanelLeftOpen,
  PanelRightOpen,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { i18n } from '../i18n/index.js'
import { domainMessage, itemName, roomName } from '../i18n/scene.js'
import { useStudioStore } from '../store/use-studio-store.js'

import { AuditOverlay } from './AuditOverlay.js'
import { openingMeasurements } from './OpeningInspector.js'
import { MeasurementLabels, useMeasurements } from './SelectionMeasurements.js'
import { UnderlayPanel } from './UnderlayPanel.js'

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
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const viewportRef = useRef<TraceRoomViewport | null>(null)
  const [auditFrame, setAuditFrame] = useState<AuditFrame | null>(null)
  const [selectionBox, setSelectionBox] = useState<SelectionBox | null>(null)
  const [roomLabels, setRoomLabels] = useState<RoomLabelProjection[]>([])
  const [wallSelection, setWallSelection] = useState<WallSelectionProjection | null>(null)
  const [openingSelection, setOpeningSelection] = useState<OpeningSelectionProjection | null>(null)
  const [itemSelection, setItemSelection] = useState<ItemSelectionProjection | null>(null)
  const [openingPreview, setOpeningPreview] = useState<OpeningPreview | null>(null)
  const [itemPlacementPreview, setItemPlacementPreview] = useState<ItemPlacementPreview | null>(
    null,
  )
  const [clearanceLabels, setClearanceLabels] = useState<ClearanceLabelProjection[]>([])
  const [measureProjection, setMeasureProjectionLocal] = useState<MeasureProjection | null>(null)
  const [calibrationProjection, setCalibrationProjection] =
    useState<UnderlayCalibrationProjection | null>(null)
  const [calibrationDraft, setCalibrationDraft] = useState<{ text: string; unit: Unit } | null>(
    null,
  )
  const [drawPreview, setDrawPreview] = useState<DrawWallPreview | null>(null)

  const {
    audit,
    doc,
    viewMode,
    projectionMode,
    wallCutawayMode,
    tool,
    snappingEnabled,
    underlay,
    underlayPanelOpen,
    leftSidebarCollapsed,
    rightSidebarCollapsed,
    selectedItemIds,
    selectedOpeningIds,
    selectedWallIds,
    selectedRoomId,
    highlightedAddedIds,
    setSelectedItemId,
    setTool,
    setViewMode,
    toggleSnapping,
    toggleUnderlayPanel,
    applyUnderlayCalibration,
    toggleLeftSidebar,
    toggleRightSidebar,
    undo,
    redo,
  } = useStudioStore()

  const live = useMeasurements((s) => s.projection?.values)
  const unit = doc.meta.unit
  // Keep the original typed value so repeated unit changes never compound rounding.
  const calibrationInput = !calibrationDraft
    ? String(cmToUnit(calibrationProjection?.currentCm ?? 0, unit))
    : calibrationDraft.unit === unit || !calibrationDraft.text
      ? calibrationDraft.text
      : String(cmToUnit(unitToCm(Number(calibrationDraft.text), calibrationDraft.unit), unit))
  const [fixedLength, setFixedLength] = useState<number | null>(null)
  const measurements = openingPreview?.opening.wallId
    ? openingMeasurements(doc, openingPreview.opening, unit)
    : null

  useImperativeHandle(ref, () => ({
    rotateQuarter: (dir) => viewportRef.current?.rotateQuarter(dir),
    capturePng: () => viewportRef.current?.capturePng() ?? null,
    fitToScene: () => viewportRef.current?.fitToScene(),
    rotatePlacementPreview: (deltaDeg = 90) =>
      viewportRef.current?.rotatePlacementPreview(deltaDeg),
    clearMeasurement: () => viewportRef.current?.clearMeasurement(),
  }))

  // Mount Three.js TraceRoomViewport once
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const vp = new TraceRoomViewport(el, {
      onAuditFrame: setAuditFrame,
      onSelectionBoxChange: setSelectionBox,
      onSelectBox: (ids, additive) => useStudioStore.getState().selectBox(ids, additive),
      onSelectWall: (id, options) => useStudioStore.getState().selectWall(id, options),
      onWallSelectionChange: setWallSelection,
      onMeasurementsChange: (projection) => useMeasurements.setState({ projection }),
      onMoveSelectionCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.commitSelectionMove(input)
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.moveSelection'))
        }
      },
      onWallEditCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.commitWallEdit(input)
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.wallEdit'))
        }
      },
      onWallGroupEditCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.commitWallGroupEdit(input)
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.wallEdit'))
        }
      },
      onSelectOpening: (id, toggle) => useStudioStore.getState().setSelectedOpeningId(id, toggle),
      onOpeningSelectionChange: setOpeningSelection,
      onOpeningPreviewChange: setOpeningPreview,
      onAddOpeningCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.setSelectedOpeningId(s.engine.addOpening(input).id)
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.placeOpening'))
        }
      },
      onMoveOpeningCommit: (openingId, offsetCm) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyOpening({ openingId, offsetCm })
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.moveOpening'))
        }
      },
      onOpeningEditCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyOpening(input)
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.editOpening'))
        }
      },
      onSelectItem: (id, toggle) => useStudioStore.getState().setSelectedItemId(id, toggle),
      onItemSelectionChange: setItemSelection,
      onSelectRoom: (id) => useStudioStore.getState().setSelectedRoomId(id),
      onMoveItemCommit: (itemId, x, y) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyItem({ itemId, x, y })
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.move'))
        }
      },
      onModifyItemCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyItem(input)
        } catch (err) {
          viewportRef.current?.setDocument(s.doc)
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.editItem'))
        }
      },
      onPlaceItemCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          const added = s.engine.placeAtPosition(input)
          s.setSelectedItemId(added.id)
          if (added.host.type === 'item') {
            const hostItemId = added.host.itemId
            const parent = s.engine.getDocument().items.find((i) => i.id === hostItemId)
            s.showToast(
              parent
                ? i18n.t('canvasStage.placedOn', { name: itemName(added), name2: itemName(parent) })
                : i18n.t('canvasStage.placed', { name: itemName(added) }),
            )
          } else {
            s.showToast(i18n.t('canvasStage.placed', { name: itemName(added) }))
          }
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.placeItem'))
        }
      },
      onItemPlacementPreviewChange: setItemPlacementPreview,
      onClearanceLabelsChange: setClearanceLabels,
      onMeasureChange: (m) => {
        setMeasureProjectionLocal(m)
        useStudioStore.getState().setMeasureProjection(m)
      },
      onUnderlayCalibrationChange: (cal) => {
        setCalibrationProjection(cal)
        useStudioStore.getState().setUnderlayCalibration(cal)
        if (!cal?.locked) setCalibrationDraft(null)
      },
      onUnderlayMoveCommit: (offsetX, offsetY) => {
        useStudioStore.getState().updateUnderlay({ offsetX, offsetY })
      },
      onCancelTool: () => useStudioStore.getState().setTool('select'),
      onAddWallCommit: (x1, y1, x2, y2, precise = false, kind = 'wall') => {
        const s = useStudioStore.getState()
        try {
          s.engine.addWall(x1, y1, x2, y2, { precise, kind })
          s.showToast(
            kind === 'divider'
              ? i18n.t('canvasStage.dividerAdded')
              : i18n.t('canvasStage.wallAdded'),
          )
          return true
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : i18n.t('canvasStage.drawError'))
          return false
        }
      },
      onRoomLabelsChange: (labels) => setRoomLabels(labels),
      onDrawPreviewChange: (preview) => setDrawPreview(preview),
    })
    viewportRef.current = vp
    vp.setSnappingEnabled(useStudioStore.getState().snappingEnabled)
    vp.setProjectionMode(useStudioStore.getState().projectionMode)
    vp.setUnderlay(useStudioStore.getState().underlay)
    vp.setDocument(useStudioStore.getState().doc, true)
    return () => {
      vp.dispose()
      useMeasurements.setState({ projection: null })
      viewportRef.current = null
    }
  }, [])

  // Sync document updates
  useEffect(() => {
    viewportRef.current?.setDocument(doc, false)
  }, [doc])

  useEffect(() => {
    viewportRef.current?.setViewMode(viewMode)
  }, [viewMode])

  useEffect(() => {
    viewportRef.current?.setProjectionMode(projectionMode)
  }, [projectionMode])

  useEffect(() => {
    viewportRef.current?.setWallCutawayMode(wallCutawayMode)
  }, [wallCutawayMode])

  useEffect(() => {
    viewportRef.current?.setTool(tool)
    if (!isWallDrawTool(tool)) setFixedLength(null)
  }, [tool])

  useEffect(() => {
    viewportRef.current?.setSnappingEnabled(snappingEnabled)
  }, [snappingEnabled])

  useEffect(() => {
    viewportRef.current?.setUnderlay(underlay)
  }, [underlay])

  useEffect(() => {
    viewportRef.current?.setObjectSelection(
      { selectedItemIds, selectedOpeningIds, selectedWallIds },
      selectedRoomId,
    )
  }, [selectedItemIds, selectedOpeningIds, selectedRoomId, selectedWallIds])

  useEffect(() => {
    viewportRef.current?.setHighlightedAddedItems(highlightedAddedIds)
  }, [highlightedAddedIds])

  useEffect(() => {
    viewportRef.current?.setDrawLength(fixedLength)
  }, [fixedLength])

  // Global studio keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog:modal')) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        const curId = useStudioStore.getState().selectedItemId
        if (curId) {
          e.preventDefault()
          if (!e.repeat) useStudioStore.getState().duplicateSelectedItem()
        }
        return
      }
      if (e.key === 'Enter' && isWallDrawTool(useStudioStore.getState().tool)) {
        e.preventDefault()
        viewportRef.current?.finishWallDrawing()
        return
      }
      if (e.key === 'Escape') {
        const cancelledItem = viewportRef.current?.cancelItemInteraction() ?? false
        const cancelledOpening = viewportRef.current?.cancelOpeningInteraction() ?? false
        const cancelledWall = viewportRef.current?.cancelWallInteraction()
        viewportRef.current?.clearMeasurement()
        viewportRef.current?.clearUnderlayCalibration()
        const hadActiveTool = useStudioStore.getState().tool !== 'select'
        setTool('select')
        if (!cancelledItem && !cancelledOpening && !cancelledWall && !hadActiveTool)
          setSelectedItemId(null)
        return
      }
      if (e.key === '[') {
        useStudioStore.getState().toggleLeftSidebar()
        return
      }
      if (e.key === ']') {
        useStudioStore.getState().toggleRightSidebar()
        return
      }
      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const curTool = useStudioStore.getState().tool
        setTool(curTool === 'measure' ? 'select' : 'measure')
        return
      }
      if (e.key === '2') {
        setViewMode('2d')
        return
      }
      if (e.key === '3') {
        setViewMode('3d')
        return
      }
      if (e.key.toLowerCase() === 'r' && isItemPlacementTool(useStudioStore.getState().tool)) {
        viewportRef.current?.rotatePlacementPreview(90)
        return
      }
      const s = useStudioStore.getState()
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        (s.selectedItemIds.length || s.selectedWallIds.length || s.selectedOpeningIds.length)
      ) {
        e.preventDefault()
        if (!e.repeat) s.removeSelection()
        return
      }
      const curId = s.selectedItemId
      if (!curId) return
      if (e.key.toLowerCase() === 'r') {
        const curItem = useStudioStore.getState().doc.items.find((i) => i.id === curId)
        if (curItem && !curItem.locked) {
          useStudioStore.getState().editItem({
            itemId: curId,
            rotationDeg: (curItem.transform.rotationDeg + 90) % 360,
          })
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [redo, setSelectedItemId, setTool, setViewMode, undo])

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
    </div>
  )
}
