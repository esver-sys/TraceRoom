import { getCatalogItem } from '@traceroom/catalog'
import { formatLength, formatLengthValue } from '@traceroom/core'
import { isItemPlacementTool, isOpeningPlacementTool } from '@traceroom/renderer'
import { PanelRightClose, Plug, RotateCw, Ruler, Sliders, Sparkles, X } from 'lucide-react'
import { useStudioStore } from '../store/use-studio-store.js'
import { AiPanel } from './AiPanel.js'
import { BridgePanel } from './BridgePanel.js'
import { ItemInspector } from './ItemInspector.js'
import { OpeningInspector } from './OpeningInspector.js'
import { WallInspector } from './WallInspector.js'

interface RightPanelProps {
  onRotatePlacement: () => void
  onClearMeasurement: () => void
}

export function RightPanel({ onRotatePlacement, onClearMeasurement }: RightPanelProps) {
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
      aria-label="右侧属性与 AI 面板"
      className={`${rightSidebarCollapsed ? 'hidden' : 'flex'} w-80 shrink-0 border-l border-[#DED7C8] bg-[#FBF9F4] flex-col overflow-hidden select-none`}
    >
      {/* Tabs + Collapse */}
      <div className="flex items-stretch border-b border-[#E6DFD1] bg-[#F4EFE6]">
        <div className="flex-1 grid grid-cols-3 text-[11px] font-medium">
          {[
            { id: 'inspector' as const, label: '属性参数', icon: Sliders },
            { id: 'ai' as const, label: '内置 AI', icon: Sparkles },
            { id: 'mcp' as const, label: 'MCP 桥接', icon: Plug },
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
                    title={remote.error ?? (remote.status === 'conflict' ? '同步冲突' : '远程配对')}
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
          title="折叠右侧栏 (])"
          aria-label="折叠右侧栏"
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
              <h3 className="font-semibold">已选中 {count} 个对象</h3>
              <p>
                墙体 {selectedWallIds.length} 段 · 门窗 {selectedOpeningIds.length} 个 · 家具{' '}
                {selectedItemIds.length} 件
              </p>
              <p className="text-[11px] leading-relaxed">
                拖动已选对象可整组移动，门窗沿墙移动。Shift + 点击增减对象，2D 下按住 Shift
                框选可追加。按 Esc 清空选择。
              </p>
              {linkedCount > 0 && (
                <p className="text-[#9A4937]">
                  删除时还会移除 {linkedCount} 个关联门窗或台面物品。
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  className="flex-1 rounded border border-[#D4CCB9] bg-white py-1.5"
                  onClick={() => setSelectedItemId(null)}
                >
                  取消选择
                </button>
                <button
                  type="button"
                  className="flex-1 rounded border border-[#E3B7AC] bg-white py-1.5 text-[#A23C29]"
                  onClick={removeSelection}
                >
                  删除所选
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
              <h3 className="font-semibold">放置{getCatalogItem(tool.catalogId)?.name}</h3>
              <p className="leading-relaxed">
                {tool.wallId ? '移动到高亮墙体上吸附，单击确认。' : '移动到墙边吸附，单击确认。'}
                红框表示该处无法放置。按 Esc 取消。
              </p>
            </div>
          ) : isItemPlacementTool(tool) && placingItemDef ? (
            <div className="space-y-3 rounded-lg border border-[#B6D5C8] bg-[#EDF6F2] p-3 text-xs text-[#2B6251]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">放置「{placingItemDef.name}」</h3>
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
                  ? '将鼠标移至书桌、床头柜、茶几或餐桌台面上预览落位，单击确认摆放。'
                  : '在 2D 或 3D 画布中移动预览落位，靠近墙体、墙角或相邻家具自动吸附并显示实时净距；按住 Shift 临时解除吸附。'}
              </p>
              {placingItemDef.aiHint && (
                <p className="rounded bg-white/75 px-2 py-1.5 text-[11px] text-[#4C4740]">
                  {placingItemDef.aiHint}
                </p>
              )}
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={onRotatePlacement}
                  className="flex-1 flex items-center justify-center gap-1 rounded border border-[#9DC6B6] bg-white px-2 py-1.5 text-[11px] font-medium text-[#2B6251] hover:bg-[#F7FBF9]"
                >
                  <RotateCw className="h-3 w-3" />
                  旋转 +90° (R)
                </button>
                <button
                  type="button"
                  onClick={() => setTool('select')}
                  className="flex items-center justify-center gap-1 rounded border border-[#D4CCB9] bg-white px-2.5 py-1.5 text-[11px] text-[#5B544B] hover:bg-[#F4EFE6]"
                >
                  <X className="h-3 w-3" />
                  取消
                </button>
              </div>
            </div>
          ) : tool === 'measure' ? (
            <div className="space-y-3 rounded-lg border border-[#B6D5C8] bg-[#EDF6F2] p-3 text-xs text-[#2B6251]">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold flex items-center gap-1.5">
                  <Ruler className="h-3.5 w-3.5" />
                  标尺测量工具
                </h3>
                <button
                  type="button"
                  onClick={() => setTool('select')}
                  className="rounded border border-[#B6D5C8] bg-white px-2 py-0.5 text-[11px] text-[#524C44] hover:bg-[#F4EFE6]"
                >
                  退出 (Esc)
                </button>
              </div>
              {measureProjection ? (
                <div className="rounded-md border border-[#C6DFD4] bg-white p-2.5 space-y-2 text-[#2A2723]">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[11px] text-[#787066]">总距离</span>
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
                      <div className="text-[10px] font-sans text-[#837B70]">水平 ΔX</div>
                      <div>{formatLength(measureProjection.dxCm, unit)}</div>
                    </div>
                    <div className="rounded bg-[#F6F2EA] px-1.5 py-1">
                      <div className="text-[10px] font-sans text-[#837B70]">垂直 ΔY</div>
                      <div>{formatLength(measureProjection.dyCm, unit)}</div>
                    </div>
                    <div className="rounded bg-[#F6F2EA] px-1.5 py-1">
                      <div className="text-[10px] font-sans text-[#837B70]">角度</div>
                      <div>{measureProjection.angleDeg}°</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-0.5 text-[11px] text-[#6D665C]">
                    <span>
                      {measureProjection.locked
                        ? '已定格（再次点击开始新测距）'
                        : '点击画布确定终点'}
                    </span>
                    <button
                      type="button"
                      onClick={onClearMeasurement}
                      className="text-[#2B6251] hover:underline"
                    >
                      清除
                    </button>
                  </div>
                </div>
              ) : (
                <p className="leading-relaxed text-[11px]">
                  在 2D 平面依次点击两点即可量距。自动吸附墙内缘、门窗边缘与家具角点，支持
                  0°/45°/90° 锁角（按住 Shift 自由角度），右键清除，按 Esc 退出。
                </p>
              )}
            </div>
          ) : !selectedItem ? (
            <div className="rounded-lg border border-dashed border-[#D6CEBE] bg-white/60 p-4 text-center space-y-1.5">
              <div className="text-xs font-medium text-[#524C44]">未选中对象</div>
              <p className="text-[11px] text-[#8B8377] leading-relaxed">
                在 2D 平面或 3D
                白描画布中点击墙体、门窗或家具即可编辑参数：单击选单段墙、双击选整条共线墙、
                Shift+点击可混选墙体、门窗和家具，2D
                下从空白处拖动可框选；拖动家具自动吸附墙面与邻近家具并显示实时净距（按住 Shift
                自由微调），按{' '}
                <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">M</kbd>{' '}
                开启测量标尺，按{' '}
                <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">R</kbd> 旋转
                90°，按 <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">[</kbd>/
                <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">]</kbd>{' '}
                折叠侧栏。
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
