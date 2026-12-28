import { getCatalogItem } from '@traceroom/catalog'
import {
  getCollinearChainGeometry,
  getCollinearWallIds,
  getRoomWalls,
  getWallGeometry,
  getWallRoomSide,
  isWallDivider,
  quantize,
} from '@traceroom/core'
import { AddOpeningInputSchema, type ModifyWallGroupInput } from '@traceroom/schema'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'
import { LengthField } from './DimensionField.js'
import { WallDistances } from './SelectionMeasurements.js'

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
  const {
    doc,
    engine,
    commitWallEdit,
    commitWallGroupEdit,
    showToast,
    setTool,
    removeSelectedWall,
    selectedWallIds,
    setSelectedWallIds,
  } = useStudioStore()
  const geom = getWallGeometry(doc, wallId)
  if (!geom) return null

  const activeIds = selectedWallIds.length > 0 ? selectedWallIds : [wallId]
  const activeSet = new Set(activeIds)
  const activeWalls = doc.floorplan.walls.filter((w) => activeSet.has(w.id))
  const isMulti = activeIds.length > 1
  const collinearIds = getCollinearWallIds(doc, wallId)
  const chain = getCollinearChainGeometry(doc, activeIds)
  const isFullCollinear =
    collinearIds.length > 1 &&
    activeIds.length === collinearIds.length &&
    collinearIds.every((id) => activeSet.has(id))

  const { wall, length } = geom
  const connectedEnds = isMulti
    ? []
    : [geom.start, geom.end].filter((c) =>
        doc.floorplan.walls.some(
          (w) => w.id !== wallId && (w.startId === c.id || w.endId === c.id),
        ),
      )
  const update = (patch: Omit<ModifyWallGroupInput, 'wallIds'>) => {
    try {
      if (isMulti) {
        commitWallGroupEdit({ wallIds: activeIds, ...patch })
      } else {
        commitWallEdit({ wallId, ...patch })
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '墙体编辑失败')
    }
  }

  const rooms = doc.floorplan.rooms.filter((r) =>
    getRoomWalls(doc, r).some((w) => activeSet.has(w.id)),
  )
  const sides = !isMulti
    ? rooms.map((room) => ({
        name: room.name,
        side: getWallRoomSide(doc, wallId, room.id)?.side,
      }))
    : []
  const count = doc.openings.filter((o) => activeSet.has(o.wallId)).length
  const allDivider = activeWalls.length > 0 && activeWalls.every(isWallDivider)
  const allSolidWall = activeWalls.length > 0 && activeWalls.every((w) => !isWallDivider(w))
  const mixedThickness =
    isMulti && activeWalls.some((w) => w.thickness !== activeWalls[0]?.thickness)
  const mixedHeight = isMulti && activeWalls.some((w) => w.height !== activeWalls[0]?.height)
  const allStructural = activeWalls.length > 0 && activeWalls.every((w) => w.isStructural)
  const allNonStructural = activeWalls.length > 0 && activeWalls.every((w) => !w.isStructural)
  const colorKey = activeWalls
    .map((w) => `${w.id}:${w.frontSurface.color}:${w.backSurface.color}`)
    .join('|')

  return (
    <section className="space-y-3 text-xs text-[#524C44]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#2A2723]">
          {isMulti ? (
            <>
              {allDivider ? '虚拟分区线' : chain ? '共线墙体' : '多选墙体'}{' '}
              <span className="font-mono text-xs text-[#827A6F]">({activeIds.length} 段)</span>
            </>
          ) : (
            <>
              {allDivider ? '虚拟分区线' : '墙体'}{' '}
              <span className="font-mono text-xs text-[#827A6F]">{wallId}</span>
            </>
          )}
        </h3>
        <span className="text-[11px] text-[#787066] truncate">
          {rooms.map((r) => r.name).join(' / ') || (connectedEnds.length ? '已连接' : '独立墙')}
        </span>
      </div>

      {connectedEnds.length > 0 && (
        <div className="flex gap-2">
          {connectedEnds.map((c) => {
            const end = c.id === wall.startId ? 'A' : 'B'
            return (
              <button
                type="button"
                className={`${button} flex-1`}
                key={c.id}
                title="仅解除这一端的连接，保持墙长和位置"
                onClick={() => {
                  try {
                    engine.detachWallEnd({ wallId, cornerId: c.id })
                    showToast(`已断开 ${end} 端，可单独拖动该端点`)
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : '断开墙端失败')
                  }
                }}
              >
                断开 {end} 端
              </button>
            )
          })}
        </div>
      )}
      <WallDistances />
      {(collinearIds.length > 1 || isMulti) && (
        <div className={card}>
          <div className="flex items-center justify-between">
            <span className="font-medium">选择范围</span>
            <span className="text-[10px] text-[#787066]">双击共线 · Shift 多选</span>
          </div>
          {collinearIds.length > 1 ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={button}
                aria-pressed={!isMulti}
                onClick={() => setSelectedWallIds([wallId])}
              >
                仅当前段
              </button>
              <button
                type="button"
                className={button}
                aria-pressed={isFullCollinear}
                onClick={() => setSelectedWallIds(collinearIds)}
              >
                整条共线墙 ({collinearIds.length} 段)
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`${button} w-full`}
              onClick={() => setSelectedWallIds([wallId])}
            >
              仅保留当前段（{wallId}）
            </button>
          )}
          {isMulti && !chain && (
            <p className="text-[11px] leading-relaxed text-[#787066]">
              已选 {activeIds.length} 段非共线墙体。相连时拖动圆点调整相接墙段，拖墙身可整组平移。
            </p>
          )}
        </div>
      )}

      <div className={card}>
        <div className="font-medium">边界类型</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className={button}
            aria-pressed={allSolidWall}
            onClick={() => update({ kind: 'wall' })}
          >
            实体墙
          </button>
          <button
            type="button"
            className={button}
            aria-pressed={allDivider}
            onClick={() => update({ kind: 'divider' })}
          >
            虚拟分区线
          </button>
        </div>
        {allDivider && (
          <p className="text-[11px] leading-relaxed text-[#787066]">
            虚拟分区线用于分隔客餐厅等开放功能区，自动识别独立房间面积与地板样式，不生成 3D
            实体墙、不计入墙面面积，也不阻挡动线通行。
          </p>
        )}
      </div>

      <div className={card}>
        <div className="flex items-center justify-between">
          <span className="font-medium">
            {allDivider
              ? `分区线尺寸（${doc.meta.unit}）`
              : isMulti && chain
                ? `共线墙尺寸（${doc.meta.unit}）`
                : `墙体尺寸（${doc.meta.unit}）`}
          </span>
          {!allDivider && (mixedThickness || mixedHeight) && (
            <span className="text-[10px] text-[#8B6B2E]">各段不同，输入将统一</span>
          )}
        </div>
        {(!isMulti || chain) && (
          <LengthField
            label="长度 A → B"
            valueCm={quantize(chain ? chain.length : length)}
            minCm={10}
            stepCm={0.1}
            onCommitCm={(lengthCm) => update({ lengthCm })}
          />
        )}
        {!allDivider && (
          <div className="grid grid-cols-2 gap-2">
            <LengthField
              label="厚度"
              valueCm={wall.thickness}
              minCm={0.1}
              stepCm={0.1}
              onCommitCm={(thickness) => update({ thickness })}
            />
            <LengthField
              label="高度"
              valueCm={wall.height}
              minCm={0.1}
              stepCm={0.1}
              onCommitCm={(height) => update({ height })}
            />
          </div>
        )}
        <p className="text-[11px] leading-relaxed text-[#787066]">
          {allDivider
            ? '点击画布长度或拖动端点即可调整分区位置，不会生成实体墙厚。'
            : isMulti && chain
              ? '点击画布数字可改各段长度或共线墙总长，修改总长时固定外侧 A 点。2D/3D 拖墙身整条平移，拖 A/B 或中间圆点调整墙段，3D 全高墙可拖顶部「墙高」统一调高。'
              : isMulti
                ? '3D 全高墙可上下拖动顶部「墙高」手柄统一调整高度；Shift+点击可增减墙体。'
                : '点击画布墙长可修改长度，固定 A 点。独立墙可自由拖动，连接其他墙时沿垂直于墙面的方向平移。拖 A 或 B 调整墙角（默认 0°/45°/90° 吸附，按住 Shift 自由角度）；3D 全高墙可上下拖动顶部「墙高」手柄。按 Esc 取消。'}
        </p>
      </div>
      {!allDivider && (
        <div className={card}>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={button}
              aria-pressed={allStructural}
              onClick={() => update({ isStructural: true })}
            >
              承重墙
            </button>
            <button
              type="button"
              className={button}
              aria-pressed={allNonStructural}
              onClick={() => update({ isStructural: false })}
            >
              非承重墙
            </button>
          </div>
          <div className="pt-1 font-medium">墙面颜色</div>
          <WallColors
            key={colorKey}
            front={wall.frontSurface.color}
            back={wall.backSurface.color}
            onApply={(frontColor, backColor) => update({ frontColor, backColor })}
          />
          <p className="text-[11px] leading-relaxed text-[#787066]">
            {isMulti
              ? '批量改色将按统一朝向对齐各段墙体的正背面。'
              : sides
                  .map(({ side, name }) => `${side === 'front' ? '正面' : '背面'}朝向${name}。`)
                  .join('') || '从 A 看向 B，右手侧为正面。'}
            在素纸原木主题的 3D 视图查看墙色。
          </p>
        </div>
      )}
      {!isMulti && !allDivider && (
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
      )}
      <button
        type="button"
        className="flex w-full items-center justify-center gap-1 rounded border border-[#E6C5C5] bg-white py-2 text-[#A83838] hover:bg-[#FDF2F2]"
        onClick={removeSelectedWall}
      >
        <Trash2 className="size-3.5" />
        {isMulti
          ? `删除已选 ${activeIds.length} 段${allDivider ? '分区线' : '墙体'}`
          : allDivider
            ? '删除虚拟分区线'
            : '删除墙体'}
        {count > 0 && `及 ${count} 个门窗`}
      </button>
    </section>
  )
}
