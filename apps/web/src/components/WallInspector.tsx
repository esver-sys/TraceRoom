import { getCatalogItem } from '@traceroom/catalog'
import { getRoomWalls, getWallGeometry, getWallRoomSide, quantize } from '@traceroom/core'
import { AddOpeningInputSchema, type ModifyWallInput } from '@traceroom/schema'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'
import { DimensionField } from './DimensionField.js'

const card = 'space-y-2 rounded-lg border border-[#E2DACB] bg-white p-3'
const button =
  'rounded border border-[#DFD7C8] py-1.5 hover:border-[#3D7A68] aria-pressed:border-[#3D7A68] aria-pressed:bg-[#EDF6F2] aria-pressed:text-[#2B6251]'

function WallColors({
  front,
  back,
  onApply,
}: { front: string; back: string; onApply: (frontColor: string, backColor: string) => void }) {
  const [colors, setColors] = useState({ front, back })
  return (
    <div className="grid grid-cols-2 gap-2">
      {(['front', 'back'] as const).map((side) => (
        <label
          key={side}
          className="flex items-center gap-2 rounded border border-[#DFD7C8] px-2 py-1"
        >
          <input
            type="color"
            className="h-6 w-8 cursor-pointer"
            value={colors[side]}
            onChange={(e) => setColors({ ...colors, [side]: e.target.value })}
          />
          {side === 'front' ? '正面' : '背面'}
        </label>
      ))}
      {(colors.front !== front || colors.back !== back) && (
        <button
          className="col-span-2 rounded bg-[#3D7A68] py-1.5 text-white"
          type="button"
          onClick={() => onApply(colors.front, colors.back)}
        >
          应用墙色
        </button>
      )}
    </div>
  )
}

export function WallInspector({ wallId }: { wallId: string }) {
  const { doc, engine, showToast, setTool, removeSelectedWall } = useStudioStore()
  const geom = getWallGeometry(doc, wallId)
  if (!geom) return null
  const { wall, length } = geom
  const update = (patch: Omit<ModifyWallInput, 'wallId'>) => {
    try {
      engine.modifyWall({ wallId, ...patch })
    } catch (err) {
      showToast(err instanceof Error ? err.message : '墙体编辑失败')
    }
  }
  const rooms = doc.floorplan.rooms.filter((r) => getRoomWalls(doc, r).some((w) => w.id === wallId))
  const sides = rooms.map((room) => ({
    name: room.name,
    side: getWallRoomSide(doc, wallId, room.id)?.side,
  }))
  const count = doc.openings.filter((o) => o.wallId === wallId).length
  return (
    <section className="space-y-3 text-xs text-[#524C44]">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#2A2723]">
          墙体 <span className="font-mono text-xs text-[#827A6F]">{wallId}</span>
        </h3>
        <span className="text-[11px] text-[#787066]">
          {rooms.map((r) => r.name).join(' / ') || '独立墙'}
        </span>
      </div>
      <div className={card}>
        <div className="font-medium">墙体尺寸（cm）</div>
        <DimensionField
          label="长度 A → B"
          value={quantize(length)}
          min={10}
          step={0.1}
          onCommit={(lengthCm) => update({ lengthCm })}
        />
        <div className="grid grid-cols-2 gap-2">
          <DimensionField
            label="厚度"
            value={wall.thickness}
            min={0.1}
            step={0.1}
            onCommit={(thickness) => update({ thickness })}
          />
          <DimensionField
            label="高度"
            value={wall.height}
            min={0.1}
            step={0.1}
            onCommit={(height) => update({ height })}
          />
        </div>
        <p className="text-[11px] leading-relaxed text-[#787066]">
          输入长度时固定 A 点。2D 可拖墙身平移，2D/3D 均可拖 A 或 B 调整墙角（默认 0°/45°/90°
          吸附，按住 Shift 自由角度）。按 Esc 取消。
        </p>
      </div>
      <div className={card}>
        <div className="grid grid-cols-2 gap-2">
          {[true, false].map((isStructural) => (
            <button
              key={String(isStructural)}
              type="button"
              className={button}
              aria-pressed={wall.isStructural === isStructural}
              onClick={() => update({ isStructural })}
            >
              {isStructural ? '承重墙' : '非承重墙'}
            </button>
          ))}
        </div>
        <div className="pt-1 font-medium">墙面颜色</div>
        <WallColors
          key={`${wall.frontSurface.color}-${wall.backSurface.color}`}
          front={wall.frontSurface.color}
          back={wall.backSurface.color}
          onApply={(frontColor, backColor) => update({ frontColor, backColor })}
        />
        <p className="text-[11px] leading-relaxed text-[#787066]">
          {sides
            .map(({ side, name }) => `${side === 'front' ? '正面' : '背面'}朝向${name}。`)
            .join('') || '从 A 看向 B，右手侧为正面。'}
          在素纸原木主题的 3D 视图查看墙色。
        </p>
      </div>
      <div className={card}>
        <div className="font-medium">在这面墙上添加门窗</div>
        <div className="grid grid-cols-2 gap-2">
          {AddOpeningInputSchema.shape.catalogId.options.map((catalogId) => (
            <button
              key={catalogId}
              type="button"
              className={`${button} flex items-center justify-center gap-1`}
              onClick={() => setTool({ catalogId, wallId })}
            >
              <Plus className="size-3" />
              {getCatalogItem(catalogId)?.name}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="flex w-full items-center justify-center gap-1 rounded border border-[#E6C5C5] bg-white py-2 text-[#A83838] hover:bg-[#FDF2F2]"
        onClick={removeSelectedWall}
      >
        <Trash2 className="size-3.5" />
        删除墙体{count > 0 && `及 ${count} 个门窗`}
      </button>
    </section>
  )
}
