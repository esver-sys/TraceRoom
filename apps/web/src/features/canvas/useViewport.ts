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
  isWallDrawTool,
} from '@traceroom/renderer'
import type { Unit } from '@traceroom/schema'
import { useEffect, useRef, useState } from 'react'
import { i18n } from '../../i18n/index.js'
import { itemName } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'
import { useMeasurements } from '../measurements/projection-store.js'

export function useViewport() {
  const {
    doc,
    viewMode,
    projectionMode,
    wallCutawayMode,
    tool,
    snappingEnabled,
    underlay,
    selectedItemIds,
    selectedOpeningIds,
    selectedWallIds,
    selectedRoomId,
    highlightedAddedIds,
  } = useStudioStore()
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

  const [fixedLength, setFixedLength] = useState<number | null>(null)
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
  return {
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
  }
}
