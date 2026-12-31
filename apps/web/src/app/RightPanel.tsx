import { getCatalogItem } from '@traceroom/catalog'
import { formatLength, formatLengthValue } from '@traceroom/core'
import { isItemPlacementTool, isOpeningPlacementTool } from '@traceroom/renderer'
import { PanelRightClose, Plug, RotateCw, Ruler, Sliders, Sparkles, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AiPanel } from '../features/ai/AiPanel.js'
import { BridgePanel } from '../features/bridge/BridgePanel.js'
import { ItemInspector } from '../features/inspector/ItemInspector.js'
import { OpeningInspector } from '../features/inspector/OpeningInspector.js'
import { WallInspector } from '../features/inspector/WallInspector.js'
import { useStudioStore } from '../store/use-studio-store.js'

interface RightPanelProps {
  onRotatePlacement: () => void
  onClearMeasurement: () => void
}

export function RightPanel({ onRotatePlacement, onClearMeasurement }: RightPanelProps) {
  const { t } = useTranslation()
  const {
    doc,
    rightTab,
    remote,
    rightSidebarCollapsed,
    setRightTab,
    toggleRightSidebar,
    selectedOpeningId,
    selectedOpeningIds,
    selectedItemIds,
    removeSelection,
    setSelectedItemId,
    selectedWallId,
    selectedWallIds,
    selectedItemId,
    tool,
    setTool,
    measureProjection,
  } = useStudioStore()
  const count = selectedWallIds.length + selectedItemIds.length + selectedOpeningIds.length
  const multi = count > 1 && !selectedWallId
  const linkedCount = multi
    ? doc.openings.filter(
        (op) => selectedWallIds.includes(op.wallId) && !selectedOpeningIds.includes(op.id),
      ).length +
      doc.items.filter(
        (item) =>
          item.host.type === 'item' &&
          selectedItemIds.includes(item.host.itemId) &&
          !selectedItemIds.includes(item.id),
      ).length
    : 0
  const selectedOpening = doc.openings.find((op) => op.id === selectedOpeningId)
  const selectedItem = doc.items.find((i) => i.id === selectedItemId) ?? null
  const placingItemDef = isItemPlacementTool(tool) ? getCatalogItem(tool.catalogId) : undefined
  const unit = doc.meta.unit

  return (
    <aside
      aria-label={t('rightPanel.sidebar')}
      className={`${rightSidebarCollapsed ? 'hidden' : 'flex'} w-80 shrink-0 border-l border-[#DED7C8] bg-[#FBF9F4] flex-col overflow-hidden select-none`}
    >
      {/* Tabs + Collapse */}
      <div className="flex items-stretch border-b border-[#E6DFD1] bg-[#F4EFE6]">
        <div className="flex-1 grid grid-cols-3 text-[11px] font-medium">
          {[
            { id: 'inspector' as const, label: t('rightPanel.properties'), icon: Sliders },
            { id: 'ai' as const, label: t('rightPanel.ai'), icon: Sparkles },
            { id: 'mcp' as const, label: t('rightPanel.bridge'), icon: Plug },
          ].map((tab) => {
            const Icon = tab.icon
            const active = rightTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRightTab(tab.id)}
                className={`flex items-center justify-center gap-1 py-2.5 border-b-2 transition ${
                  active
                    ? 'border-[#3D7A68] bg-[#FBF9F4] text-[#2A2723]'
                    : 'border-transparent text-[#787066] hover:text-[#2A2723]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.id === 'mcp' && remote.status !== 'idle' && (
                  <span
                    title={
                      remote.error ??
                      (remote.status === 'conflict'
                        ? t('rightPanel.conflict')
                        : t('rightPanel.pairing'))
                    }
                    className={`h-1.5 w-1.5 rounded-full ${remote.error || remote.status === 'conflict' ? 'bg-amber-600' : 'bg-[#3D7A68]'}`}
                  />
                )}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={toggleRightSidebar}
          title={t('rightPanel.collapseKey')}
          aria-label={t('rightPanel.collapse')}
          className="px-2.5 border-l border-[#E6DFD1] text-[#6D665C] hover:bg-[#EFEAE0] hover:text-[#2A2723]"
        >
          <PanelRightClose className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Tab 1: Inspector */}
        {rightTab === 'inspector' &&
          (multi ? (
            <section className="space-y-3 rounded-lg border border-[#B6D5C8] bg-[#EDF6F2] p-3 text-xs text-[#2B6251]">
              <h3 className="font-semibold">{t('rightPanel.selected', { total: count })}</h3>
              <p>
                {t('rightPanel.counts', {
                  total: selectedWallIds.length,
                  total2: selectedOpeningIds.length,
                  total3: selectedItemIds.length,
                })}
              </p>
              <p className="text-[11px] leading-relaxed">{t('rightPanel.hint')}</p>
              {linkedCount > 0 && (
                <p className="text-[#9A4937]">{t('rightPanel.linked', { linkedCount })}</p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  className="flex-1 rounded border border-[#D4CCB9] bg-white py-1.5"
                  onClick={() => setSelectedItemId(null)}
                >
                  {t('rightPanel.clear')}
                </button>
                <button
                  type="button"
                  className="flex-1 rounded border border-[#E3B7AC] bg-white py-1.5 text-[#A23C29]"
                  onClick={removeSelection}
                >
                  {t('rightPanel.delete')}
                </button>
              </div>
            </section>
          ) : selectedWallId ? (
            <WallInspector
              key={`${selectedWallId}:${selectedWallIds.join(',')}`}
              wallId={selectedWallId}
            />
          ) : selectedOpening ? (
            <OpeningInspector key={selectedOpening.id} opening={selectedOpening} />
          ) : isOpeningPlacementTool(tool) ? (
            <div className="space-y-2 rounded-lg border border-[#B6D5C8] bg-[#EDF6F2] p-3 text-xs text-[#2B6251]">
              <h3 className="font-semibold">
                {t('rightPanel.placeOpening', { name: t(`catalog.${tool.catalogId}.name`) })}
              </h3>
              <p className="leading-relaxed">
                {tool.wallId ? t('rightPanel.highlight') : t('rightPanel.snap')}
                {t('rightPanel.invalid')}
              </p>
            </div>
          ) : isItemPlacementTool(tool) && placingItemDef ? (
            <div className="space-y-3 rounded-lg border border-[#B6D5C8] bg-[#EDF6F2] p-3 text-xs text-[#2B6251]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">
                    {t('rightPanel.place', { name: t(`catalog.${placingItemDef.id}.name`) })}
                  </h3>
                  <div className="mt-0.5 font-mono text-[11px] opacity-85">
                    {formatLengthValue(placingItemDef.defaultDimensions.width, unit)} ×{' '}
                    {formatLengthValue(placingItemDef.defaultDimensions.depth, unit)} ×{' '}
                    {formatLength(placingItemDef.defaultDimensions.height, unit)}
                  </div>
                </div>
                <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-mono">
                  {placingItemDef.placementType}
                </span>
              </div>
              <p className="leading-relaxed text-[11px]">
                {placingItemDef.placementType === 'surface'
                  ? t('rightPanel.surface')
                  : t('rightPanel.preview')}
              </p>
              {placingItemDef.aiHint && (
                <p className="rounded bg-white/75 px-2 py-1.5 text-[11px] text-[#4C4740]">
                  {t(`catalog.${placingItemDef.id}.hint`)}
                </p>
              )}
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={onRotatePlacement}
                  className="flex-1 flex items-center justify-center gap-1 rounded border border-[#9DC6B6] bg-white px-2 py-1.5 text-[11px] font-medium text-[#2B6251] hover:bg-[#F7FBF9]"
                >
                  <RotateCw className="h-3 w-3" />
                  {t('rightPanel.rotate')}
                </button>
                <button
                  type="button"
                  onClick={() => setTool('select')}
                  className="flex items-center justify-center gap-1 rounded border border-[#D4CCB9] bg-white px-2.5 py-1.5 text-[11px] text-[#5B544B] hover:bg-[#F4EFE6]"
                >
                  <X className="h-3 w-3" />
                  {t('projectsPanel.cancel')}
                </button>
              </div>
            </div>
          ) : tool === 'measure' ? (
            <div className="space-y-3 rounded-lg border border-[#B6D5C8] bg-[#EDF6F2] p-3 text-xs text-[#2B6251]">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold flex items-center gap-1.5">
                  <Ruler className="h-3.5 w-3.5" />
                  {t('rightPanel.measure')}
                </h3>
                <button
                  type="button"
                  onClick={() => setTool('select')}
                  className="rounded border border-[#B6D5C8] bg-white px-2 py-0.5 text-[11px] text-[#524C44] hover:bg-[#F4EFE6]"
                >
                  {t('rightPanel.exit')}
                </button>
              </div>
              {measureProjection ? (
                <div className="rounded-md border border-[#C6DFD4] bg-white p-2.5 space-y-2 text-[#2A2723]">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[11px] text-[#787066]">{t('rightPanel.distance')}</span>
                    <div className="font-mono">
                      <span className="text-base font-semibold text-[#2B6251]">
                        {formatLength(measureProjection.distanceCm, unit)}
                      </span>
                      <span className="ml-1.5 text-[11px] text-[#787066]">
                        (
                        {unit === 'm'
                          ? `${Math.round(measureProjection.distanceCm)} cm`
                          : `${(measureProjection.distanceCm / 100).toFixed(2)} m`}
                        )
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
                    <div className="rounded bg-[#F6F2EA] px-1.5 py-1">
                      <div className="text-[10px] font-sans text-[#837B70]">
                        {t('rightPanel.horizontal')}
                      </div>
                      <div>{formatLength(measureProjection.dxCm, unit)}</div>
                    </div>
                    <div className="rounded bg-[#F6F2EA] px-1.5 py-1">
                      <div className="text-[10px] font-sans text-[#837B70]">
                        {t('rightPanel.vertical')}
                      </div>
                      <div>{formatLength(measureProjection.dyCm, unit)}</div>
                    </div>
                    <div className="rounded bg-[#F6F2EA] px-1.5 py-1">
                      <div className="text-[10px] font-sans text-[#837B70]">
                        {t('rightPanel.angle')}
                      </div>
                      <div>{measureProjection.angleDeg}°</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-0.5 text-[11px] text-[#6D665C]">
                    <span>
                      {measureProjection.locked ? t('rightPanel.frozen') : t('rightPanel.end')}
                    </span>
                    <button
                      type="button"
                      onClick={onClearMeasurement}
                      className="text-[#2B6251] hover:underline"
                    >
                      {t('canvasStage.clear')}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="leading-relaxed text-[11px]">{t('rightPanel.measureHint')}</p>
              )}
            </div>
          ) : !selectedItem ? (
            <div className="rounded-lg border border-dashed border-[#D6CEBE] bg-white/60 p-4 text-center space-y-1.5">
              <div className="text-xs font-medium text-[#524C44]">{t('rightPanel.empty')}</div>
              <p className="text-[11px] text-[#8B8377] leading-relaxed">
                {t('rightPanel.editHint')}{' '}
                <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">M</kbd>{' '}
                {t('rightPanel.measureKey')}{' '}
                <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">R</kbd>{' '}
                {t('rightPanel.rotateKey')}{' '}
                <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">[</kbd>/
                <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">]</kbd>{' '}
                {t('rightPanel.collapseHint')}
              </p>
            </div>
          ) : (
            <ItemInspector key={selectedItem.id} selectedItem={selectedItem} />
          ))}
        <AiPanel />
        {rightTab === 'mcp' && <BridgePanel />}
      </div>
    </aside>
  )
}
