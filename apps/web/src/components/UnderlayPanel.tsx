import { formatLength, formatLengthValue, normalizeAngleDeg } from '@traceroom/core'
import {
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  Move,
  RotateCcw,
  RotateCw,
  Ruler,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { createInitialUnderlay, loadUnderlayImageFile } from '../lib/underlay-image.js'
import { useStudioStore } from '../store/use-studio-store.js'

export function UnderlayPanel() {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const {
    doc,
    tool,
    underlay,
    setTool,
    setUnderlay,
    updateUnderlay,
    clearUnderlay,
    setUnderlayPanelOpen,
    showToast,
  } = useStudioStore()

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const loaded = await loadUnderlayImageFile(file)
      const initial = createInitialUnderlay(loaded, doc)
      setUnderlay(initial)
      showToast(t('underlayPanel.loaded'))
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('underlayPanel.failed'))
    } finally {
      e.target.value = ''
    }
  }

  const widthCm = underlay ? Math.round(underlay.naturalWidth * underlay.cmPerPixel) : 0
  const heightCm = underlay ? Math.round(underlay.naturalHeight * underlay.cmPerPixel) : 0

  return (
    <section
      aria-label={t('underlayPanel.controls')}
      className="absolute bottom-12 left-3 z-20 w-72 rounded-xl border border-[#D8D0C0] bg-[#FBF9F4]/96 p-3 text-xs text-[#4C4740] shadow-lg backdrop-blur-xs space-y-2.5 select-none"
    >
      <input
        ref={fileInputRef}
        type="file"
        aria-label={t('underlayPanel.file')}
        accept="image/png,image/jpeg,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-[#2A2723]">
          <ImageIcon className="h-3.5 w-3.5 text-[#3D7A68]" />
          <span>{t('leftSidebar.trace')}</span>
        </div>
        <button
          type="button"
          onClick={() => setUnderlayPanelOpen(false)}
          aria-label={t('underlayPanel.close')}
          className="rounded p-1 text-[#787066] hover:bg-[#EFEAE0] hover:text-[#2A2723]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {!underlay ? (
        <div className="space-y-2.5">
          <p className="text-[11px] leading-relaxed text-[#787066]">{t('underlayPanel.hint')}</p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-[#3D7A68] bg-[#3D7A68] py-2 text-xs font-medium text-white hover:bg-[#326757]"
          >
            <Upload className="h-3.5 w-3.5" />
            {t('underlayPanel.upload')}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between rounded-md bg-[#F2EDE3] px-2 py-1.5 text-[11px]">
            <span className="font-mono text-[#4C4740]">
              {t('underlayPanel.size', {
                size: formatLengthValue(widthCm, doc.meta.unit),
                size2: formatLength(heightCm, doc.meta.unit),
              })}
            </span>
            <span className="text-[10px] text-[#7D756A]">
              {underlay.naturalWidth}×{underlay.naturalHeight}px
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!underlay.visible}
              aria-pressed={tool === 'calibrate_underlay'}
              onClick={() =>
                setTool(tool === 'calibrate_underlay' ? 'select' : 'calibrate_underlay')
              }
              className={`flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition disabled:opacity-45 ${
                tool === 'calibrate_underlay'
                  ? 'border-[#D96B27] bg-[#FDF3EC] text-[#B55014]'
                  : 'border-[#D8D0C0] bg-white text-[#3F3A33] hover:border-[#3D7A68]'
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
              {t('underlayPanel.calibrate')}
            </button>
            <button
              type="button"
              disabled={underlay.locked || !underlay.visible}
              aria-pressed={tool === 'move_underlay'}
              onClick={() => setTool(tool === 'move_underlay' ? 'select' : 'move_underlay')}
              className={`flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition disabled:opacity-45 ${
                tool === 'move_underlay'
                  ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251]'
                  : 'border-[#D8D0C0] bg-white text-[#3F3A33] hover:border-[#3D7A68]'
              }`}
            >
              <Move className="h-3.5 w-3.5" />
              {t('underlayPanel.move')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              aria-pressed={underlay.locked}
              onClick={() => updateUnderlay({ locked: !underlay.locked })}
              className={`flex items-center justify-center gap-1 rounded-md border px-2 py-1 text-[11px] transition ${
                underlay.locked
                  ? 'border-[#C9A45C] bg-[#FDF9EC] text-[#8B6216]'
                  : 'border-[#D8D0C0] bg-white text-[#524C44] hover:bg-[#F4EFE6]'
              }`}
            >
              {underlay.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {underlay.locked ? t('underlayPanel.locked') : t('underlayPanel.unlocked')}
            </button>
            <button
              type="button"
              aria-pressed={underlay.visible}
              onClick={() => updateUnderlay({ visible: !underlay.visible })}
              className="flex items-center justify-center gap-1 rounded-md border border-[#D8D0C0] bg-white px-2 py-1 text-[11px] text-[#524C44] hover:bg-[#F4EFE6]"
            >
              {underlay.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              {underlay.visible ? t('underlayPanel.visible') : t('underlayPanel.hidden')}
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#787066]">{t('underlayPanel.opacity')}</span>
              <span className="font-mono text-[#2A2723]">
                {Math.round(underlay.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label={t('underlayPanel.opacityLabel')}
              min={10}
              max={90}
              step={5}
              value={Math.round(underlay.opacity * 100)}
              onChange={(e) => updateUnderlay({ opacity: Number(e.target.value) / 100 })}
              className="w-full accent-[#3D7A68] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#787066]">{t('underlayPanel.rotate')}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={underlay.locked}
                onClick={() =>
                  updateUnderlay({ rotationDeg: normalizeAngleDeg(underlay.rotationDeg - 90) })
                }
                title={t('underlayPanel.left')}
                aria-label={t('underlayPanel.left')}
                className="rounded border border-[#D8D0C0] bg-white p-1 text-[#524C44] hover:bg-[#F4EFE6] disabled:opacity-45"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
              <input
                type="number"
                aria-label={t('underlayPanel.rotation')}
                disabled={underlay.locked}
                step={0.5}
                value={underlay.rotationDeg}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  if (Number.isFinite(val)) {
                    updateUnderlay({ rotationDeg: normalizeAngleDeg(val) })
                  }
                }}
                className="w-16 rounded border border-[#D8D0C0] bg-white px-1.5 py-0.5 text-center font-mono text-[11px] disabled:opacity-55"
              />
              <button
                type="button"
                disabled={underlay.locked}
                onClick={() =>
                  updateUnderlay({ rotationDeg: normalizeAngleDeg(underlay.rotationDeg + 90) })
                }
                title={t('underlayPanel.right')}
                aria-label={t('underlayPanel.right')}
                className="rounded border border-[#D8D0C0] bg-white p-1 text-[#524C44] hover:bg-[#F4EFE6] disabled:opacity-45"
              >
                <RotateCw className="h-3 w-3" />
              </button>
            </div>
          </div>

          <label className="flex items-center gap-1.5 text-[11px] text-[#6D665C] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(underlay.showIn3D)}
              onChange={(e) => updateUnderlay({ showIn3D: e.target.checked })}
              className="accent-[#3D7A68]"
            />
            {t('underlayPanel.show3d')}
          </label>

          <div className="flex items-center gap-1.5 border-t border-[#E6DFD1] pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 flex items-center justify-center gap-1 rounded border border-[#D8D0C0] bg-white py-1 text-[11px] text-[#524C44] hover:bg-[#F4EFE6]"
            >
              <Upload className="h-3 w-3" />
              {t('underlayPanel.replace')}
            </button>
            <button
              type="button"
              onClick={clearUnderlay}
              className="flex items-center justify-center gap-1 rounded border border-[#E6C5C5] bg-white px-2.5 py-1 text-[11px] text-[#A83838] hover:bg-[#FDF2F2]"
            >
              <Trash2 className="h-3 w-3" />
              {t('canvasStage.clear')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
