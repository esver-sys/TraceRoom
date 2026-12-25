import {
  type DrawWallPreview,
  type ItemSelectionProjection,
  type OpeningPreview,
  type OpeningSelectionProjection,
  type RoomLabelProjection,
  TraceRoomViewport,
  type WallSelectionProjection,
} from '@traceroom/renderer'
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'

import { openingMeasurements } from './OpeningInspector.js'

export interface CanvasStageHandle {
  rotateQuarter: (dir: 1 | -1) => void
  capturePng: () => string | null
  fitToScene: () => void
}

interface CanvasStageProps {
  ref?: React.Ref<CanvasStageHandle>
}

export function CanvasStage({ ref }: CanvasStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const viewportRef = useRef<TraceRoomViewport | null>(null)
  const [roomLabels, setRoomLabels] = useState<RoomLabelProjection[]>([])
  const [wallSelection, setWallSelection] = useState<WallSelectionProjection | null>(null)
  const [openingSelection, setOpeningSelection] = useState<OpeningSelectionProjection | null>(null)
  const [itemSelection, setItemSelection] = useState<ItemSelectionProjection | null>(null)
  const [openingPreview, setOpeningPreview] = useState<OpeningPreview | null>(null)
  const [drawPreview, setDrawPreview] = useState<DrawWallPreview | null>(null)

  const {
    engine,
    doc,
    viewMode,
    wallCutawayMode,
    tool,
    selectedItemId,
    selectedOpeningId,
    selectedWallId,
    selectedWallIds,
    selectedRoomId,
    highlightedAddedIds,
    setSelectedItemId,
    setTool,
    setViewMode,
    undo,
    redo,
  } = useStudioStore()

  const measurements = openingPreview?.opening.wallId
    ? openingMeasurements(doc, openingPreview.opening)
    : null

  useImperativeHandle(ref, () => ({
    rotateQuarter: (dir) => viewportRef.current?.rotateQuarter(dir),
    capturePng: () => viewportRef.current?.capturePng() ?? null,
    fitToScene: () => viewportRef.current?.fitToScene(),
  }))

  // Mount Three.js TraceRoomViewport once
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const vp = new TraceRoomViewport(el, {
      onSelectWall: (id, options) => useStudioStore.getState().selectWall(id, options),
      onWallSelectionChange: setWallSelection,
      onWallEditCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyWall(input)
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : '墙体编辑失败')
        }
      },
      onWallGroupEditCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyWalls(input)
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : '墙体编辑失败')
        }
      },
      onSelectOpening: (id) => useStudioStore.getState().setSelectedOpeningId(id),
      onOpeningSelectionChange: setOpeningSelection,
      onOpeningPreviewChange: setOpeningPreview,
      onAddOpeningCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.setSelectedOpeningId(s.engine.addOpening(input).id)
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : '门窗放置失败')
        }
      },
      onMoveOpeningCommit: (openingId, offsetCm) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyOpening({ openingId, offsetCm })
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : '门窗移动失败')
        }
      },
      onOpeningEditCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyOpening(input)
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : '门窗调整失败')
        }
      },
      onSelectItem: (id) => useStudioStore.getState().setSelectedItemId(id),
      onItemSelectionChange: setItemSelection,
      onSelectRoom: (id) => useStudioStore.getState().setSelectedRoomId(id),
      onMoveItemCommit: (itemId, x, y) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyItem({ itemId, x, y })
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : '移动失败')
        }
      },
      onModifyItemCommit: (input) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyItem(input)
        } catch (err) {
          viewportRef.current?.setDocument(s.doc)
          s.showToast(err instanceof Error ? err.message : '家具尺寸调整失败')
        }
      },
      onAddWallCommit: (x1, y1, x2, y2) => {
        const s = useStudioStore.getState()
        try {
          s.engine.addWall(x1, y1, x2, y2)
          s.showToast('已绘制新墙体并自动更新闭合空间')
          return true
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : '绘制墙体失败')
          return false
        }
      },
      onRoomLabelsChange: (labels) => setRoomLabels(labels),
      onDrawPreviewChange: (preview) => setDrawPreview(preview),
    })
    viewportRef.current = vp
    vp.setDocument(useStudioStore.getState().doc, true)
    return () => {
      vp.dispose()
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
    viewportRef.current?.setWallCutawayMode(wallCutawayMode)
  }, [wallCutawayMode])

  useEffect(() => {
    viewportRef.current?.setTool(tool)
  }, [tool])

  useEffect(() => {
    viewportRef.current?.setSelection(
      selectedItemId,
      selectedRoomId,
      selectedOpeningId,
      selectedWallId,
      selectedWallIds,
    )
  }, [selectedItemId, selectedRoomId, selectedOpeningId, selectedWallId, selectedWallIds])

  useEffect(() => {
    viewportRef.current?.setHighlightedAddedItems(highlightedAddedIds)
  }, [highlightedAddedIds])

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
      if (e.key === 'Enter' && useStudioStore.getState().tool === 'draw_wall') {
        e.preventDefault()
        viewportRef.current?.finishWallDrawing()
        return
      }
      if (e.key === 'Escape') {
        const cancelledItem = viewportRef.current?.cancelItemInteraction() ?? false
        const cancelledOpening = viewportRef.current?.cancelOpeningInteraction() ?? false
        viewportRef.current?.cancelWallInteraction()
        setTool('select')
        if (!cancelledItem && !cancelledOpening) setSelectedItemId(null)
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
      const { selectedWallId, selectedOpeningId, selectedItemId: curId } = useStudioStore.getState()
      if (selectedWallId && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        if (!e.repeat) useStudioStore.getState().removeSelectedWall()
        return
      }
      if (selectedOpeningId && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        engine.removeOpening(selectedOpeningId)
        return
      }
      if (!curId) return
      if (e.key.toLowerCase() === 'r') {
        const curItem = useStudioStore.getState().doc.items.find((i) => i.id === curId)
        if (curItem && !curItem.locked) {
          useStudioStore.getState().editItem({
            itemId: curId,
            rotationDeg: (curItem.transform.rotationDeg + 90) % 360,
          })
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        engine.removeItem(curId)
        setSelectedItemId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [engine, redo, setSelectedItemId, setTool, setViewMode, undo])

  return (
    <div className="relative flex-1 h-full overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />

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
            {lbl.name} · <span className="font-mono">{lbl.areaSqm.toFixed(1)}㎡</span>
          </div>
        ))}
      </div>

      {(typeof tool === 'object' || openingPreview) && (
        <div
          className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-lg border bg-white/95 px-3 py-2 text-xs font-medium tabular-nums text-center whitespace-nowrap shadow-xs ${openingPreview?.error ? 'border-[#C44938] text-[#A83838]' : 'border-[#3D7A68] text-[#2B6251]'}`}
        >
          {measurements
            ? `${measurements.label} · 宽 ${openingPreview?.opening.width} cm${
                viewMode === '3d' && openingPreview
                  ? ` · 高 ${openingPreview.opening.height} cm${
                      openingPreview.opening.placementType === 'in_wall'
                        ? ` · 窗台 ${openingPreview.opening.sillHeight} cm`
                        : ''
                    }`
                  : ''
              }`
            : typeof tool === 'object' && tool.wallId
              ? '靠近高亮墙体'
              : '靠近墙体吸附'}
          {openingPreview?.error ? (
            <div className="mt-1">{openingPreview.error}</div>
          ) : (
            <span> · {typeof tool === 'object' ? '点击放置' : '松手确认'} · Esc 取消</span>
          )}
        </div>
      )}

      {wallSelection && (
        <div className="pointer-events-none absolute inset-0 text-center">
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
              aria-label="调整墙体高度"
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
              ↕ 墙高 {wallSelection.heightHandle.heightCm} cm
            </span>
          )}
          <div
            style={{ left: wallSelection.label.x, top: wallSelection.label.y }}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded bg-[#2B6251] px-2 py-1 text-white font-mono text-xs shadow-sm whitespace-nowrap"
          >
            {(wallSelection.segmentCount ?? 1) > 1 && (
              <span className="mr-1.5 opacity-90">{wallSelection.segmentCount} 段 ·</span>
            )}
            {wallSelection.lengthCm} cm
            {wallSelection.angleDeg !== undefined && (
              <span className="ml-1.5 opacity-90">
                · {wallSelection.angleDeg}°{wallSelection.snapped ? ' 吸附' : ''}
              </span>
            )}
          </div>
          {wallSelection.error && (
            <div className="inline-block mt-3 rounded-lg border border-[#C44938] bg-white/95 px-3 py-2 text-xs text-[#A83838]">
              {wallSelection.error}
            </div>
          )}
        </div>
      )}

      {openingSelection && (
        <div className="pointer-events-none absolute inset-0">
          {openingSelection.resizeHandles.map((h) => (
            <span
              key={h.id}
              aria-label={h.label}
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
              aria-label="调整门窗高度"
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
              ↕ 高 {openingSelection.heightHandle.heightCm} cm
              {openingSelection.isWindow ? ` · 窗台 ${openingSelection.sillHeightCm}` : ''}
            </span>
          )}
        </div>
      )}

      {itemSelection && (
        <div className="pointer-events-none absolute inset-0">
          {itemSelection.resizeHandles.map((h) => (
            <span
              key={h.id}
              aria-label={h.label}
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
              aria-label={itemSelection.mode === 'elevation' ? '调整离地高度' : '调整家具高度'}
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
              ↕ {itemSelection.mode === 'elevation' ? '离地' : '高'} {itemSelection.handle.valueCm}{' '}
              cm
            </span>
          )}
          {itemSelection.resizing && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-[#3D7A68] bg-white/95 px-3 py-1 font-mono text-xs font-medium text-[#2B6251] whitespace-nowrap shadow-xs">
              宽 {itemSelection.dimensions.width} × 深 {itemSelection.dimensions.depth} × 高{' '}
              {itemSelection.dimensions.height} cm
              {itemSelection.elevationCm > 0 && ` · 离地 ${itemSelection.elevationCm} cm`}
              <span className="ml-1.5 font-sans text-[11px] text-[#5B7A6F]">
                · Shift 1 cm 微调 · Esc 取消
              </span>
            </div>
          )}
        </div>
      )}

      {/* Live Wall Draw Length HUD */}
      {drawPreview && (
        <div
          className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border bg-white/95 px-3 py-1 text-xs font-mono font-medium shadow-xs ${
            drawPreview.closing
              ? 'border-[#2F6F5B] text-[#225846]'
              : 'border-[#3D7A68] text-[#2B6251]'
          }`}
        >
          {drawPreview.closing
            ? `点击闭合空间 · 墙体长度：${drawPreview.lengthCm} cm（Esc 退出）`
            : drawPreview.chained
              ? `连续画墙 · 长度：${drawPreview.lengthCm} cm（双击终点 / 右键 / Enter 结束 · Shift 自由角度）`
              : `墙体长度：${drawPreview.lengthCm} cm（0°/45°/90° 吸附 · 按住 Shift 自由角度 / Esc 取消）`}
        </div>
      )}

      {/* Bottom-left Quick Zoom & Help */}
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
        <div className="flex items-center rounded-md border border-[#D8D0C0] bg-[#FBF9F4]/92 shadow-xs">
          <button
            type="button"
            onClick={() => viewportRef.current?.zoomBy(1.18)}
            title="放大"
            className="p-1.5 text-[#4C4740] hover:bg-[#EFEAE0] rounded-l-md"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => viewportRef.current?.zoomBy(0.84)}
            title="缩小"
            className="p-1.5 text-[#4C4740] hover:bg-[#EFEAE0] border-l border-[#E6DFD1]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => viewportRef.current?.fitToScene()}
            title="居中适配户型"
            className="p-1.5 text-[#4C4740] hover:bg-[#EFEAE0] rounded-r-md border-l border-[#E6DFD1]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <span className="hidden md:inline-block rounded-md border border-[#DED7C8]/80 bg-[#FBF9F4]/85 px-2.5 py-1 text-[11px] text-[#7A7368]">
          {viewMode === '2d'
            ? '拖动墙体、门窗或家具 · 角点 0°/45°/90° 吸附（Shift 自由）'
            : '左键拖家具 / 点选墙体门窗 / 拖空白 3D 旋转'}{' '}
          · 右键/Alt 平移 · 滚轮缩放 · R 旋转 · 2/3 切换 2D/3D
        </span>
      </div>
    </div>
  )
}
