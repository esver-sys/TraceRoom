import { getCatalogItem } from '@traceroom/catalog'
import { Plug, Sliders, Sparkles } from 'lucide-react'
import { useStudioStore } from '../store/use-studio-store.js'
import { AiPanel } from './AiPanel.js'
import { BridgePanel } from './BridgePanel.js'
import { ItemInspector } from './ItemInspector.js'
import { OpeningInspector } from './OpeningInspector.js'
import { WallInspector } from './WallInspector.js'

export function RightPanel() {
  const {
    doc,
    rightTab,
    setRightTab,
    selectedOpeningId,
    selectedWallId,
    selectedWallIds,
    selectedItemId,
    tool,
  } = useStudioStore()
  const selectedOpening = doc.openings.find((op) => op.id === selectedOpeningId)
  const selectedItem = doc.items.find((i) => i.id === selectedItemId) ?? null
  return (
    <aside className="w-80 shrink-0 border-l border-[#DED7C8] bg-[#FBF9F4] flex flex-col overflow-hidden select-none">
      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-[#E6DFD1] bg-[#F4EFE6] text-[11px] font-medium">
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
            </button>
          )
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Tab 1: Inspector */}
        {rightTab === 'inspector' &&
          (selectedWallId ? (
            <WallInspector
              key={`${selectedWallId}:${selectedWallIds.join(',')}`}
              wallId={selectedWallId}
            />
          ) : selectedOpening ? (
            <OpeningInspector key={selectedOpening.id} opening={selectedOpening} />
          ) : typeof tool === 'object' ? (
            <div className="space-y-2 rounded-lg border border-[#B6D5C8] bg-[#EDF6F2] p-3 text-xs text-[#2B6251]">
              <h3 className="font-semibold">放置{getCatalogItem(tool.catalogId)?.name}</h3>
              <p className="leading-relaxed">
                {tool.wallId ? '移动到高亮墙体上吸附，单击确认。' : '移动到墙边吸附，单击确认。'}
                红框表示该处无法放置。按 Esc 取消。
              </p>
            </div>
          ) : !selectedItem ? (
            <div className="rounded-lg border border-dashed border-[#D6CEBE] bg-white/60 p-4 text-center space-y-1.5">
              <div className="text-xs font-medium text-[#524C44]">未选中对象</div>
              <p className="text-[11px] text-[#8B8377] leading-relaxed">
                在 2D 平面或 3D
                白描画布中点击墙体、门窗或家具即可编辑参数：单击选单段墙、双击选整条共线墙、
                Shift+点击多选墙体；拖墙角支持 0°/45°/90° 吸附（按住 Shift 自由角度），已选墙角 A/B
                与门窗可在 3D 中直接拖动，家具在 2D/3D 中均可拖动边角手柄调大小，按快捷键{' '}
                <kbd className="rounded border border-[#D4CCB9] bg-[#F4EFE6] px-1">R</kbd> 旋转
                90°。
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
