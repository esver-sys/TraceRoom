import {
  type DrawWallPreview,
  type RoomLabelProjection,
  TraceRoomViewport,
} from '@traceroom/renderer'
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'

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
  const [drawPreview, setDrawPreview] = useState<DrawWallPreview | null>(null)

  const {
    engine,
    doc,
    viewMode,
    wallCutawayMode,
    tool,
    selectedItemId,
    selectedRoomId,
    highlightedAddedIds,
    setSelectedItemId,
    setTool,
    setViewMode,
    undo,
    redo,
  } = useStudioStore()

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
      onSelectItem: (id) => useStudioStore.getState().setSelectedItemId(id),
      onSelectRoom: (id) => useStudioStore.getState().setSelectedRoomId(id),
      onMoveItemCommit: (itemId, x, y) => {
        const s = useStudioStore.getState()
        try {
          s.engine.modifyItem({ itemId, x, y })
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : '移动失败')
        }
      },
      onAddWallCommit: (x1, y1, x2, y2) => {
        const s = useStudioStore.getState()
        try {
          s.engine.addWall(x1, y1, x2, y2)
          s.showToast('已绘制新墙体并自动更新闭合空间')
        } catch (err) {
          s.showToast(err instanceof Error ? err.message : '绘制墙体失败')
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
    viewportRef.current?.setSelection(selectedItemId, selectedRoomId)
  }, [selectedItemId, selectedRoomId])

  useEffect(() => {
    viewportRef.current?.setHighlightedAddedItems(highlightedAddedIds)
  }, [highlightedAddedIds])

  // Global studio keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
      if (e.key === 'Escape') {
        setTool('select')
        setSelectedItemId(null)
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
      const curId = useStudioStore.getState().selectedItemId
      if (!curId) return
      if (e.key.toLowerCase() === 'r') {
        const curItem = useStudioStore.getState().doc.items.find((i) => i.id === curId)
        if (curItem && !curItem.locked) {
          engine.modifyItem({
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

      {/* Live Wall Draw Length HUD */}
      {drawPreview && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-[#3D7A68] bg-white/95 px-3 py-1 text-xs font-mono font-medium text-[#2B6251] shadow-xs">
          墙体长度：{drawPreview.lengthCm} cm（按住 Shift 自由角度 / Esc 取消）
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
          左键拖家具 / 拖空白 3D 旋转 · 右键/Alt 平移 · 滚轮缩放 · R 旋转 · 2/3 切换 2D/3D
        </span>
      </div>
    </div>
  )
}
