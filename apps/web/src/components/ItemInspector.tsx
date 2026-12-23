import { getCatalogItem } from '@traceroom/catalog'
import type { SceneItem } from '@traceroom/schema'
import { Lock, RotateCw, Trash2, Unlock } from 'lucide-react'
import { useStudioStore } from '../store/use-studio-store.js'
const ITEM_SWATCHES = [
  '#DCE2D7',
  '#E8D7C3',
  '#EFEAE1',
  '#E5CFAF',
  '#D4DCE0',
  '#B8CEB4',
  '#F5E7C6',
  '#5A6066',
]

export function ItemInspector({ selectedItem }: { selectedItem: SceneItem }) {
  const { engine, setSelectedItemId } = useStudioStore()
  const catalogDef = getCatalogItem(selectedItem.catalogId)
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <input
            type="text"
            value={selectedItem.name}
            onChange={(e) => engine.modifyItem({ itemId: selectedItem.id, name: e.target.value })}
            className="w-full rounded px-1 py-0.5 text-sm font-semibold text-[#2A2723] bg-transparent hover:bg-[#EFEAE0] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#3D7A68]"
          />
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#827A6F]">
            <span className="font-mono">{selectedItem.id}</span>
            <span>·</span>
            <span className="rounded bg-[#EFEAE0] px-1.5 py-0.5">{selectedItem.placementType}</span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              engine.modifyItem({
                itemId: selectedItem.id,
                locked: !selectedItem.locked,
              })
            }
            title={selectedItem.locked ? '解锁' : '锁定位置'}
            className="rounded border border-[#DCD4C4] bg-white p-1.5 text-[#58524A] hover:bg-[#F3EEE4]"
          >
            {selectedItem.locked ? (
              <Lock className="h-3.5 w-3.5 text-[#B57A1D]" />
            ) : (
              <Unlock className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              engine.removeItem(selectedItem.id)
              setSelectedItemId(null)
            }}
            title="删除家具 (Delete)"
            className="rounded border border-[#E6C5C5] bg-white p-1.5 text-[#A83838] hover:bg-[#FDF2F2]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Parametric Dimensions */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2.5">
        <div className="text-[11px] font-medium text-[#524C44]">参数化尺寸（cm）</div>
        {(
          [
            {
              key: 'width' as const,
              label: '宽度 W',
              min: catalogDef?.constraints.minWidth ?? 20,
              max: catalogDef?.constraints.maxWidth ?? 400,
            },
            {
              key: 'depth' as const,
              label: '进深 D',
              min: catalogDef?.constraints.minDepth ?? 15,
              max: catalogDef?.constraints.maxDepth ?? 300,
            },
            {
              key: 'height' as const,
              label: '高度 H',
              min: catalogDef?.constraints.minHeight ?? 1,
              max: catalogDef?.constraints.maxHeight ?? 260,
            },
          ] as const
        ).map((axis) => (
          <div key={axis.key} className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#787066]">{axis.label}</span>
              <span className="font-mono text-[#2A2723]">
                {Math.round(selectedItem.dimensions[axis.key])} cm
              </span>
            </div>
            <input
              type="range"
              disabled={selectedItem.locked}
              min={axis.min}
              max={axis.max}
              step={1}
              value={selectedItem.dimensions[axis.key]}
              onChange={(e) =>
                engine.modifyItem({
                  itemId: selectedItem.id,
                  dimensions: { [axis.key]: Number(e.target.value) },
                })
              }
              className="w-full accent-[#3D7A68] cursor-pointer"
            />
          </div>
        ))}
      </div>

      {/* Transform & Rotation */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#524C44]">朝向与标高</span>
          <button
            type="button"
            disabled={selectedItem.locked}
            onClick={() =>
              engine.modifyItem({
                itemId: selectedItem.id,
                rotationDeg: (selectedItem.transform.rotationDeg + 90) % 360,
              })
            }
            className="flex items-center gap-1 rounded border border-[#DCD4C4] px-2 py-0.5 text-[11px] text-[#3D7A68] hover:bg-[#EDF6F2]"
          >
            <RotateCw className="h-3 w-3" />
            +90°
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#837B70]">X (cm)</span>
            <input
              type="number"
              disabled={selectedItem.locked}
              value={Math.round(selectedItem.transform.x)}
              onChange={(e) =>
                engine.modifyItem({ itemId: selectedItem.id, x: Number(e.target.value) })
              }
              className="w-full rounded border border-[#DFD7C8] px-1.5 py-1 font-mono"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#837B70]">Y (cm)</span>
            <input
              type="number"
              disabled={selectedItem.locked}
              value={Math.round(selectedItem.transform.y)}
              onChange={(e) =>
                engine.modifyItem({ itemId: selectedItem.id, y: Number(e.target.value) })
              }
              className="w-full rounded border border-[#DFD7C8] px-1.5 py-1 font-mono"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#837B70]">离地 Z</span>
            <input
              type="number"
              disabled={selectedItem.locked}
              value={Math.round(selectedItem.transform.z)}
              onChange={(e) =>
                engine.modifyItem({ itemId: selectedItem.id, z: Number(e.target.value) })
              }
              className="w-full rounded border border-[#DFD7C8] px-1.5 py-1 font-mono"
            />
          </label>
        </div>
      </div>

      {/* Color Slots */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="text-[11px] font-medium text-[#524C44]">淡彩主色槽位</div>
        <div className="flex flex-wrap gap-1.5">
          {ITEM_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              disabled={selectedItem.locked}
              onClick={() =>
                engine.modifyItem({
                  itemId: selectedItem.id,
                  colors: { primary: hex },
                })
              }
              className={`h-6 w-6 rounded border transition ${
                selectedItem.colors.primary === hex
                  ? 'border-[#3D7A68] ring-2 ring-[#3D7A68]/30 scale-105'
                  : 'border-[#C9C1B2]'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      </div>

      {catalogDef?.aiHint && (
        <div className="rounded-md bg-[#F4EFE6] p-2 text-[11px] text-[#6B645A]">
          <span className="font-medium text-[#4A443C]">摆放建议：</span>
          {catalogDef.aiHint}
        </div>
      )}
    </div>
  )
}
