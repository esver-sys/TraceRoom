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
  History,
  Image as ImageIcon,
  Languages,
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
import { useTranslation } from 'react-i18next'
import { changeLanguage, languages } from '../i18n/index.js'
import { domainMessage, projectTitle } from '../i18n/scene.js'
import { useStudioStore } from '../store/use-studio-store.js'

interface TopToolbarProps {
  onRotate: (dir: 1 | -1) => void
  onCapturePng: () => string | null
}

export function TopToolbar({ onRotate, onCapturePng }: TopToolbarProps) {
  const { t, i18n } = useTranslation()
  const {
    engine,
    doc,
    issues,
    historyTimeline,
    canUndo,
    canRedo,
    hasUnsavedChanges,
    autoSaveEnabled,
    isAutoSaving,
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
    showToast(t('topToolbar.pngDone'))
  }

  const handleExportSvg = () => {
    triggerDownload(
      `${doc.meta.title || 'traceroom'}.svg`,
      engine.toSvg({ preset: 'blueprint' }),
      'image/svg+xml;charset=utf-8',
    )
    showToast(t('topToolbar.svgDone'))
  }

  const handleExportBomCsv = () => {
    triggerDownload(
      `${doc.meta.title || 'traceroom'}-BOM.csv`,
      engine.toBomCsv(),
      'text/csv;charset=utf-8',
    )
    showToast(t('topToolbar.bomDone'))
  }

  const handleExportJson = () => {
    triggerDownload(
      `${doc.meta.title || 'traceroom'}.traceroom.json`,
      JSON.stringify(doc, null, 2),
      'application/json;charset=utf-8',
    )
    showToast(t('topToolbar.jsonDone'))
  }

  const displayTitle = projectTitle(doc.meta.title)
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
          <span className="text-sm max-[1600px]:sr-only">TraceRoom</span>
        </div>
        <span className="text-[#C8BFA8] max-[1600px]:hidden">/</span>
        <input
          key={displayTitle}
          type="text"
          defaultValue={displayTitle}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.currentTarget.value = displayTitle
              e.currentTarget.blur()
            } else if (e.key === 'Enter') {
              e.currentTarget.blur()
            }
          }}
          onBlur={(e) => {
            const trimmed = e.currentTarget.value.trim()
            if (!trimmed) {
              e.currentTarget.value = displayTitle
              return
            }
            if (trimmed !== displayTitle) {
              engine.setTitle(trimmed)
            }
          }}
          className="w-40 min-w-0 truncate rounded px-1.5 py-0.5 text-xs font-medium text-[#3A352E] bg-transparent hover:bg-[#EFEAE0] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#3D7A68]"
          aria-label={t('topToolbar.project')}
        />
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
            <Square className="h-3.5 w-3.5 max-[1600px]:hidden" />
            {t('topToolbar.plan')}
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
            <Box className="h-3.5 w-3.5 max-[1600px]:hidden" />
            {t('topToolbar.view')}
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
                ? t('topToolbar.isometricHint')
                : t('topToolbar.perspectiveHint')
            }
            className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition ${
              projectionMode === 'isometric'
                ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251] font-medium'
                : 'border-[#D8D0C0] bg-white text-[#4C4740] hover:bg-[#F3EEE4]'
            }`}
          >
            <Boxes className="h-3.5 w-3.5" />
            <span className="max-[1440px]:sr-only">
              {projectionMode === 'isometric' ? t('topToolbar.isometric') : t('topToolbar.iso')}
            </span>
          </button>
        )}

        {/* 90deg Rotate */}
        <div className="flex items-center rounded-md border border-[#D8D0C0] bg-white">
          <button
            type="button"
            onClick={() => onRotate(-1)}
            title={t('topToolbar.left')}
            className="p-1.5 text-[#544E46] hover:bg-[#F3EEE4] rounded-l-md"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRotate(1)}
            title={t('topToolbar.right')}
            className="p-1.5 text-[#544E46] hover:bg-[#F3EEE4] rounded-r-md border-l border-[#E6DFD1]"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Wall Cutaway Mode */}
        <div className="flex items-center gap-1 rounded-md border border-[#D8D0C0] bg-white px-2 py-1 text-xs text-[#4C4740]">
          <Layers className="h-3.5 w-3.5 text-[#7C756A] max-[1600px]:hidden" />
          <select
            value={wallCutawayMode}
            onChange={(e) => setWallCutawayMode(e.target.value as WallCutawayMode)}
            className="bg-transparent focus:outline-none cursor-pointer"
            aria-label={t('topToolbar.cutaway')}
          >
            <option value="auto">{t('topToolbar.auto')}</option>
            <option value="half">{t('topToolbar.half')}</option>
            <option value="full">{t('topToolbar.full')}</option>
          </select>
        </div>

        {/* Theme Switcher */}
        <select
          value={doc.meta.theme}
          onChange={(e) => setTheme(e.target.value as ThemeId)}
          className="rounded-md border border-[#D8D0C0] bg-white px-2 py-1 text-xs text-[#4C4740] focus:outline-none cursor-pointer"
          aria-label={t('topToolbar.theme')}
        >
          {Object.values(THEME_PALETTES).map((p) => (
            <option key={p.id} value={p.id}>
              {t(`theme.${p.id}`)}
            </option>
          ))}
        </select>

        {/* Global Length Unit Switcher */}
        <select
          value={doc.meta.unit}
          onChange={(e) => setUnit(e.target.value as Unit)}
          className="rounded-md border border-[#D8D0C0] bg-white px-1.5 py-1 font-mono text-xs text-[#4C4740] focus:outline-none cursor-pointer"
          aria-label={t('topToolbar.unit')}
          title={t('topToolbar.unitHint')}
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
          title={t('topToolbar.sketchHint')}
          className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition ${
            doc.meta.sketchyMode
              ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251] font-medium'
              : 'border-[#D8D0C0] bg-white text-[#4C4740] hover:bg-[#F3EEE4]'
          }`}
        >
          <Feather className="h-3.5 w-3.5" />
          <span className="max-[1440px]:sr-only">{t('topToolbar.sketch')}</span>
        </button>

        {/* Sun Patch */}
        <div className="hidden lg:flex items-center gap-1.5 rounded-md border border-[#D8D0C0] bg-white px-2 py-1 text-xs text-[#4C4740]">
          <button
            type="button"
            onClick={() => engine.setSunSettings(doc.meta.sunTime, !doc.meta.showSunPatch)}
            className={`flex items-center gap-1 ${doc.meta.showSunPatch ? 'text-[#B57A1D]' : 'text-[#9B9387]'}`}
            title={t('topToolbar.sunHint')}
          >
            <Sun className="h-3.5 w-3.5" />
            <span className="max-[1600px]:sr-only">{t('topToolbar.sun')}</span>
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
              title={t('topToolbar.time', { sunTime: doc.meta.sunTime })}
            />
          )}
        </div>
      </div>

      {/* Right: Undo/Redo + History, Audit Pill, Save & Export */}
      <div className="flex shrink-0 items-center gap-1.5">
        <label className="flex items-center gap-1 rounded-md border border-[#D8D0C0] bg-white px-1.5 py-1 text-xs text-[#4C4740]">
          <Languages className="h-3.5 w-3.5" />
          <select
            aria-label={t('app.language')}
            value={i18n.language}
            onChange={(event) => changeLanguage(event.currentTarget.value)}
            className="cursor-pointer bg-transparent"
          >
            {Object.entries(languages).map(([code, name]) => (
              <option key={code} value={code} lang={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div
          ref={historyWrapRef}
          className="relative flex items-center rounded-md border border-[#D8D0C0] bg-white"
        >
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            title={t('topToolbar.undo')}
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] disabled:opacity-35 rounded-l-md"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            title={t('topToolbar.redo')}
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] disabled:opacity-35 border-l border-[#E6DFD1]"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            title={t('topToolbar.timeline')}
            aria-label={t('topToolbar.history')}
            aria-expanded={historyOpen}
            className={`p-1.5 hover:bg-[#F3EEE4] rounded-r-md border-l border-[#E6DFD1] ${
              historyOpen ? 'bg-[#EDF6F2] text-[#2B6251]' : 'text-[#4C4740]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
          </button>

          {historyOpen && (
            <section
              aria-label={t('topToolbar.list')}
              className="absolute right-0 top-full mt-1.5 z-40 w-64 max-h-72 overflow-y-auto rounded-lg border border-[#D8D0C0] bg-[#FBF9F4] p-2 shadow-lg space-y-1"
            >
              <div className="px-1.5 py-1 text-[11px] font-semibold text-[#2E2B26] border-b border-[#E6DFD1]">
                {t('topToolbar.count', { total: historyTimeline.length })}
              </div>
              {historyTimeline.length === 0 ? (
                <div className="px-2 py-3 text-center text-[11px] text-[#8B8377]">
                  {t('topToolbar.empty')}
                </div>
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
                        <span className="truncate">
                          {t('topToolbar.redoLabel', { label: domainMessage(entry.label) })}
                        </span>
                        <span className="shrink-0 font-mono text-[10px]">+{entry.delta}</span>
                      </button>
                    ))}
                  <div className="rounded bg-[#EDF6F2] px-2 py-1 text-[11px] font-medium text-[#2B6251]">
                    {t('topToolbar.current')}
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
                        <span className="truncate">{domainMessage(entry.label)}</span>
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
          title={t('topToolbar.checks')}
        >
          {errorCount > 0 || warnCount > 0 ? (
            <AlertTriangle className="h-3.5 w-3.5" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" />
          )}
          {(errorCount > 0 || warnCount > 0) && (
            <span className="min-[1440px]:hidden" aria-hidden="true">
              {errorCount || warnCount}
            </span>
          )}
          <span className="max-[1440px]:sr-only">
            {errorCount > 0
              ? t('topToolbar.errors', { errorCount })
              : warnCount > 0
                ? t('topToolbar.warnings', { warnCount })
                : t('topToolbar.passed')}
          </span>
        </button>

        <button
          type="button"
          onClick={handleSave}
          title={
            isAutoSaving
              ? t('topToolbar.saving')
              : hasUnsavedChanges
                ? t('topToolbar.unsaved')
                : autoSaveEnabled
                  ? t('topToolbar.autosave')
                  : t('topToolbar.saveKey')
          }
          className="relative flex items-center gap-1 rounded-md border border-[#3D7A68] bg-[#3D7A68] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#326757]"
        >
          <Save className="h-3.5 w-3.5" />
          <span className="max-[1440px]:sr-only">{t('topToolbar.save')}</span>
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
            title={t('topToolbar.png')}
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] rounded-l-md"
          >
            <ImageIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            title={t('topToolbar.svg')}
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] border-l border-[#E6DFD1]"
          >
            <FileCode2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportBomCsv}
            title={t('topToolbar.bom')}
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] border-l border-[#E6DFD1]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPrintPreviewOpen(true)}
            title={t('topToolbar.print')}
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] border-l border-[#E6DFD1]"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            title={t('topToolbar.json')}
            className="p-1.5 text-[#4C4740] hover:bg-[#F3EEE4] rounded-r-md border-l border-[#E6DFD1]"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  )
}
