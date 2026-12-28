import { THEME_PALETTES } from '@traceroom/catalog'
import type { WallCutawayMode } from '@traceroom/renderer'
import type { ThemeId, Unit } from '@traceroom/schema'
import {
  AlertTriangle,
  Box,
  Boxes,
  CheckCircle2,
  Download,
  Feather,
  FileCode2,
  FileSpreadsheet,
  GitBranch,
  History,
  Image as ImageIcon,
  Layers,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Square,
  Sun,
  Undo2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'

interface TopToolbarProps {
  onRotate: (dir: 1 | -1) => void
  onCapturePng: () => string | null
}

export function TopToolbar({ onRotate, onCapturePng }: TopToolbarProps) {
  const {
    engine,
    doc,
    issues,
    variants,
    historyTimeline,
    canUndo,
    canRedo,
    hasUnsavedChanges,
    viewMode,
    projectionMode,
    wallCutawayMode,
    setViewMode,
    setProjectionMode,
    setWallCutawayMode,
    setTheme,
    setUnit,
    setSketchyMode,
    setPrintPreviewOpen,
    setLeftTab,
    undo,
    redo,
    jumpHistory,
    saveCurrentProject,
    showToast,
  } = useStudioStore()

  const [historyOpen, setHistoryOpen] = useState(false)
  const historyWrapRef = useRef<HTMLDivElement | null>(null)
  const activeVariant = variants.find((v) => v.isActive)

  useEffect(() => {
    if (!historyOpen) return
    const onDown = (e: MouseEvent) => {
      if (historyWrapRef.current && !historyWrapRef.current.contains(e.target as Node)) {
        setHistoryOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHistoryOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [historyOpen])

  const errorCount = issues.filter((i) => i.severity === 'error').length
  const warnCount = issues.filter((i) => i.severity === 'warning').length

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleExportPng = () => {
    const dataUrl = onCapturePng()
    if (!dataUrl) return
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = `${doc.meta.title || 'traceroom'}.png`
    a.click()
    showToast('已导出 3D 白描 PNG 图片')
  }

  const handleExportSvg = () => {
    triggerDownload(
      `${doc.meta.title || 'traceroom'}.svg`,
      engine.toSvg({ preset: 'blueprint' }),
      'image/svg+xml;charset=utf-8',
    )
    showToast('已导出 2D 建筑白描蓝图 SVG 矢量图')
  }

  const handleExportBomCsv = () => {
    triggerDownload(
      `${doc.meta.title || 'traceroom'}-BOM.csv`,
      engine.toBomCsv(),
      'text/csv;charset=utf-8',
    )
    showToast('已导出 Excel 兼容 BOM 算量清单 (CSV)')
  }

  const handleExportJson = () => {
    triggerDownload(
      `${doc.meta.title || 'traceroom'}.traceroom.json`,
      JSON.stringify(doc, null, 2),
      'application/json;charset=utf-8',
    )
    showToast('已导出 Scene DSL 工程文件')
  }

  const handleSave = async () => {
    const thumb = onCapturePng() ?? undefined
    await saveCurrentProject(thumb)
  }

  return (
    <header className="h-12 shrink-0 border-b border-[#DED7C8] bg-[#FBF9F4]/95 px-3 flex items-center justify-between gap-2 select-none whitespace-nowrap max-[1250px]:h-auto max-[1250px]:flex-wrap max-[1250px]:py-2">
      {/* Left: Brand & Title */}
      <div className="flex items-center gap-2.5 min-w-0 max-[1250px]:flex-1">
        <div className="flex shrink-0 items-center gap-1.5 font-semibold tracking-tight text-[#2A2723]">
          <img src="/traceroom.svg" alt="" width="24" height="24" />
          <span className="text-sm max-[1400px]:sr-only">TraceRoom</span>
        </div>
        <span className="text-[#C8BFA8] max-[1400px]:hidden">/</span>
        <input
          key={doc.meta.title}
          type="text"
          defaultValue={doc.meta.title}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.currentTarget.value = doc.meta.title
              e.currentTarget.blur()
            } else if (e.key === 'Enter') {
              e.currentTarget.blur()
            }
          }}
          onBlur={(e) => {
            const trimmed = e.currentTarget.value.trim()
            if (!trimmed) {
              e.currentTarget.value = doc.meta.title
              return
            }
            if (trimmed !== doc.meta.title) {
              engine.setTitle(trimmed)
            }
          }}
          className="w-40 min-w-0 truncate rounded px-1.5 py-0.5 text-xs font-medium text-[#3A352E] bg-transparent hover:bg-[#EFEAE0] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#3D7A68]"
          aria-label="项目名称"
        />
        {variants.length > 1 && activeVariant && (
          <button
            type="button"
            onClick={() => setLeftTab('projects')}
            title="管理方案分支"
            className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[#B6D5C8] bg-[#EDF6F2] px-2 py-0.5 text-[11px] font-medium text-[#2B6251] hover:bg-[#DCEEE6] shrink-0"
          >
            <GitBranch className="h-3 w-3" />
            <span className="max-w-24 truncate max-[1536px]:sr-only">{activeVariant.name}</span>
          </button>
        )}
      </div>

      {/* Center: Camera, Cutaway, Theme, Sun */}
      <div className="flex shrink-0 items-center gap-1.5 max-[1250px]:order-last max-[1250px]:basis-full max-[1250px]:justify-center max-[760px]:flex-wrap">
        {/* 2D / 2.5D Segmented */}
        <div className="flex items-center rounded-md border border-[#D8D0C0] bg-[#F2EDE3] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode('2d')}
            className={`flex items-center gap-1 rounded px-2 py-1 transition ${
              viewMode === '2d'
                ? 'bg-white text-[#2A2723] shadow-xs font-medium'
                : 'text-[#6D665C] hover:text-[#2A2723]'
            }`}
          >
            <Square className="h-3.5 w-3.5 max-[1400px]:hidden" />
            2D 平面
          </button>
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`flex items-center gap-1 rounded px-2 py-1 transition ${
              viewMode === '3d'
                ? 'bg-white text-[#2A2723] shadow-xs font-medium'
                : 'text-[#6D665C] hover:text-[#2A2723]'
            }`}
          >
            <Box className="h-3.5 w-3.5 max-[1400px]:hidden" />
            3D 视图
          </button>
        </div>

        {/* 3D Perspective / 2.5D Isometric Projection Toggle */}
        {viewMode === '3d' && (
          <button
            type="button"
            aria-pressed={projectionMode === 'isometric'}
            onClick={() =>
              setProjectionMode(projectionMode === 'isometric' ? 'perspective' : 'isometric')
            }
            title={
              projectionMode === 'isometric'
                ? '当前：2.5D 正交轴测（无透视畸变），点击切回 3D 透视'
                : '当前：3D 透视，点击切换为 2.5D 正交轴测投影'
            }
            className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition ${
              projectionMode === 'isometric'
                ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251] font-medium'
                : 'border-[#D8D0C0] bg-white text-[#4C4740] hover:bg-[#F3EEE4]'
            }`}
          >
            <Boxes className="h-3.5 w-3.5" />
            <span>{projectionMode === 'isometric' ? '正交轴测' : '轴测'}</span>
          </button>
        )}

        {/* 90deg Rotate */}
        <div className="flex items-center rounded-md border border-[#D8D0C0] bg-white">
          <button
            type="button"
            onClick={() => onRotate(-1)}
            title="向左旋转 90°"
            className="p-1.5 text-[#544E46] hover:bg-[#F3EEE4] rounded-l-md"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRotate(1)}
            title="向右旋转 90°"
            className="p-1.5 text-[#544E46] hover:bg-[#F3EEE4] rounded-r-md border-l border-[#E6DFD1]"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Wall Cutaway Mode */}
        <div className="flex items-center gap-1 rounded-md border border-[#D8D0C0] bg-white px-2 py-1 text-xs text-[#4C4740]">
          <Layers className="h-3.5 w-3.5 text-[#7C756A] max-[1400px]:hidden" />
          <select
            value={wallCutawayMode}
            onChange={(e) => setWallCutawayMode(e.target.value as WallCutawayMode)}
            className="bg-transparent focus:outline-none cursor-pointer"
            aria-label="墙体剖切模式"
          >
            <option value="auto">智能剖切</option>
            <option value="half">全半墙</option>
            <option value="full">全高墙</option>
          </select>
        </div>

        {/* Theme Switcher */}
        <select
          value={doc.meta.theme}
          onChange={(e) => setTheme(e.target.value as ThemeId)}
          className="rounded-md border border-[#D8D0C0] bg-white px-2 py-1 text-xs text-[#4C4740] focus:outline-none cursor-pointer"
          aria-label="纸张白描主题"
        >
          {Object.values(THEME_PALETTES).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        {/* Global Length Unit Switcher */}
        <select
          value={doc.meta.unit}
          onChange={(e) => setUnit(e.target.value as Unit)}
          className="rounded-md border border-[#D8D0C0] bg-white px-1.5 py-1 font-mono text-xs text-[#4C4740] focus:outline-none cursor-pointer"
          aria-label="长度单位"
          title="切换全局显示与标注长度单位（mm / cm / m）"
        >
          <option value="mm">mm</option>
          <option value="cm">cm</option>
          <option value="m">m</option>
        </select>

        {/* Sketchy Mode Toggle */}
        <button
          type="button"
          aria-pressed={doc.meta.sketchyMode}
          onClick={() => setSketchyMode(!doc.meta.sketchyMode)}
          title="开关手绘笔触感（Sketchy Mode，同步作用于 2D/3D 画布与 SVG 导出）"
          className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition ${
            doc.meta.sketchyMode
              ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251] font-medium'
              : 'border-[#D8D0C0] bg-white text-[#4C4740] hover:bg-[#F3EEE4]'
          }`}
        >
          <Feather className="h-3.5 w-3.5" />
          <span>手绘</span>
        </button>

        {/* Sun Patch */}
        <div className="hidden lg:flex items-center gap-1.5 rounded-md border border-[#D8D0C0] bg-white px-2 py-1 text-xs text-[#4C4740]">
          <button
            type="button"
            onClick={() => engine.setSunSettings(doc.meta.sunTime, !doc.meta.showSunPatch)}
            className={`flex items-center gap-1 ${doc.meta.showSunPatch ? 'text-[#B57A1D]' : 'text-[#9B9387]'}`}
            title="开关伪日光投射色块"
          >
            <Sun className="h-3.5 w-3.5" />
            <span className="max-[1400px]:sr-only">日光</span>
          </button>
          {doc.meta.showSunPatch && (
            <input
              type="range"
              min={7}
              max={17.5}
              step={0.5}
              value={doc.meta.sunTime}
              onChange={(e) => engine.setSunSettings(Number(e.target.value), true)}
              className="w-16 accent-[#C78F32] cursor-pointer"
              title={`模拟时间 ${doc.meta.sunTime}:00`}
            />
          )}
        </div>
      </div>

      {/* Right: Undo/Redo + History, Audit Pill, Save & Export */}
      <div className="flex shrink-0 items-center gap-1.5">
        <div
          ref={historyWrapRef}
          className="relative flex items-center rounded-md border border-[#D8D0C0] bg-white"
        >
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            title="撤销 (Ctrl+Z)"
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] disabled:opacity-35 rounded-l-md"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            title="重做 (Ctrl+Shift+Z)"
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] disabled:opacity-35 border-l border-[#E6DFD1]"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            title="操作历史时间线"
            aria-label="操作历史"
            aria-expanded={historyOpen}
            className={`p-1.5 hover:bg-[#F3EEE4] rounded-r-md border-l border-[#E6DFD1] ${
              historyOpen ? 'bg-[#EDF6F2] text-[#2B6251]' : 'text-[#4C4740]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
          </button>

          {historyOpen && (
            <section
              aria-label="操作历史列表"
              className="absolute right-0 top-full mt-1.5 z-40 w-64 max-h-72 overflow-y-auto rounded-lg border border-[#D8D0C0] bg-[#FBF9F4] p-2 shadow-lg space-y-1"
            >
              <div className="px-1.5 py-1 text-[11px] font-semibold text-[#2E2B26] border-b border-[#E6DFD1]">
                操作历史 ({historyTimeline.length})
              </div>
              {historyTimeline.length === 0 ? (
                <div className="px-2 py-3 text-center text-[11px] text-[#8B8377]">暂无历史记录</div>
              ) : (
                <>
                  {historyTimeline
                    .filter((e) => e.kind === 'redo')
                    .reverse()
                    .map((entry) => (
                      <button
                        key={`redo-${entry.delta}`}
                        type="button"
                        onClick={() => {
                          jumpHistory(entry.delta)
                          setHistoryOpen(false)
                        }}
                        className="w-full text-left rounded px-2 py-1 text-[11px] text-[#8B8377] hover:bg-[#EFEAE0] flex items-center justify-between gap-2"
                      >
                        <span className="truncate">重做：{entry.label}</span>
                        <span className="shrink-0 font-mono text-[10px]">+{entry.delta}</span>
                      </button>
                    ))}
                  <div className="rounded bg-[#EDF6F2] px-2 py-1 text-[11px] font-medium text-[#2B6251]">
                    当前状态
                  </div>
                  {historyTimeline
                    .filter((e) => e.kind === 'undo')
                    .map((entry) => (
                      <button
                        key={`undo-${entry.delta}`}
                        type="button"
                        onClick={() => {
                          jumpHistory(entry.delta)
                          setHistoryOpen(false)
                        }}
                        className="w-full text-left rounded px-2 py-1 text-[11px] text-[#3A352E] hover:bg-[#EFEAE0] flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{entry.label}</span>
                        <span className="shrink-0 font-mono text-[10px] text-[#7D756A]">
                          {entry.delta}
                        </span>
                      </button>
                    ))}
                </>
              )}
            </section>
          )}
        </div>

        {/* Validation pill */}
        <button
          type="button"
          onClick={() => setLeftTab('audit')}
          className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition ${
            errorCount > 0
              ? 'border-[#E6B8B8] bg-[#FDF2F2] text-[#A83838]'
              : warnCount > 0
                ? 'border-[#E9D3A3] bg-[#FDF9EC] text-[#9A6B16]'
                : 'border-[#C5DDD3] bg-[#F1F8F5] text-[#2F6F5B]'
          }`}
          title="查看空间体检报告"
        >
          {errorCount > 0 || warnCount > 0 ? (
            <AlertTriangle className="h-3.5 w-3.5" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" />
          )}
          <span>
            {errorCount > 0
              ? `${errorCount} 冲突`
              : warnCount > 0
                ? `${warnCount} 提示`
                : '体检通过'}
          </span>
        </button>

        <button
          type="button"
          onClick={handleSave}
          title={hasUnsavedChanges ? '保存方案 (Ctrl+S) · 有未保存修改' : '保存方案 (Ctrl+S)'}
          className="relative flex items-center gap-1 rounded-md border border-[#3D7A68] bg-[#3D7A68] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#326757]"
        >
          <Save className="h-3.5 w-3.5" />
          保存
          {hasUnsavedChanges && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#E6A832] ring-2 ring-[#FBF9F4]"
            />
          )}
        </button>

        <div className="flex items-center rounded-md border border-[#D8D0C0] bg-white">
          <button
            type="button"
            onClick={handleExportPng}
            title="导出 PNG 图片"
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] rounded-l-md"
          >
            <ImageIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            title="导出 2D 矢量 SVG"
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] border-l border-[#E6DFD1]"
          >
            <FileCode2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportBomCsv}
            title="导出 BOM 算量清单 (CSV)"
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] border-l border-[#E6DFD1]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPrintPreviewOpen(true)}
            title="打印 / 导出 PDF 建筑图纸"
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] border-l border-[#E6DFD1]"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            title="导出 Scene DSL JSON"
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] rounded-r-md border-l border-[#E6DFD1]"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  )
}
