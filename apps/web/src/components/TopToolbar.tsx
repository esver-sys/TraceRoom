import { THEME_PALETTES } from '@traceroom/catalog'
import type { WallCutawayMode } from '@traceroom/renderer'
import type { ThemeId } from '@traceroom/schema'
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Download,
  FileCode2,
  Image as ImageIcon,
  Layers,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Square,
  Sun,
  Undo2,
} from 'lucide-react'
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
    canUndo,
    canRedo,
    viewMode,
    wallCutawayMode,
    setViewMode,
    setWallCutawayMode,
    setTheme,
    setLeftTab,
    undo,
    redo,
    saveCurrentProject,
    showToast,
  } = useStudioStore()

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
      engine.toSvg(),
      'image/svg+xml;charset=utf-8',
    )
    showToast('已导出 2D 建筑白描 SVG 矢量图')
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
    <header className="h-12 shrink-0 border-b border-[#DED7C8] bg-[#FBF9F4]/95 px-3 flex items-center justify-between gap-2 select-none">
      {/* Left: Brand & Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-1.5 font-semibold tracking-tight text-[#2A2723]">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#2A2723] bg-[#EFE7DA] text-[11px] font-bold">
            描
          </span>
          <span className="text-sm">TraceRoom</span>
        </div>
        <span className="text-[#C8BFA8]">/</span>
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
          className="w-40 truncate rounded px-1.5 py-0.5 text-xs font-medium text-[#3A352E] bg-transparent hover:bg-[#EFEAE0] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#3D7A68]"
          aria-label="项目名称"
        />
      </div>

      {/* Center: Camera, Cutaway, Theme, Sun */}
      <div className="flex items-center gap-1.5">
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
            <Square className="h-3.5 w-3.5" />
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
            <Box className="h-3.5 w-3.5" />
            3D 视图
          </button>
        </div>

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
          <Layers className="h-3.5 w-3.5 text-[#7C756A]" />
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

        {/* Sun Patch */}
        <div className="hidden lg:flex items-center gap-1.5 rounded-md border border-[#D8D0C0] bg-white px-2 py-1 text-xs text-[#4C4740]">
          <button
            type="button"
            onClick={() => engine.setSunSettings(doc.meta.sunTime, !doc.meta.showSunPatch)}
            className={`flex items-center gap-1 ${doc.meta.showSunPatch ? 'text-[#B57A1D]' : 'text-[#9B9387]'}`}
            title="开关伪日光投射色块"
          >
            <Sun className="h-3.5 w-3.5" />
            <span>日光</span>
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

      {/* Right: Undo/Redo, Audit Pill, Save & Export */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center rounded-md border border-[#D8D0C0] bg-white">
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
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] disabled:opacity-35 rounded-r-md border-l border-[#E6DFD1]"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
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
          className="flex items-center gap-1 rounded-md border border-[#3D7A68] bg-[#3D7A68] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#326757]"
        >
          <Save className="h-3.5 w-3.5" />
          保存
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
