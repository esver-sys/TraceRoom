import {
  quantize,
  resolveItemGapEdit,
  resolveWallAngleEdit,
  resolveWallGapEdit,
} from '@traceroom/core'
import {
  type MeasurementProjection,
  type SelectionMeasurements,
  wallSideLabel,
} from '@traceroom/renderer'
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { useStudioStore } from '../store/use-studio-store.js'

// Camera movement changes screen coordinates only. Keep the transient
// measurements outside the document and subscribe the inspector to values.
export const useMeasurements = create<{ projection: MeasurementProjection | null }>(() => ({
  projection: null,
}))

function signed(value: number) {
  return value > 0 ? `+${value}` : String(value)
}

function displacement(values: SelectionMeasurements) {
  if (values.shiftCm !== undefined) return `平移 ${signed(values.shiftCm)} cm`
  const delta = values.translation ?? values.item?.delta
  if (delta && (delta.x || delta.y)) return `ΔX ${signed(delta.x)} · ΔY ${signed(delta.y)} cm`
  return null
}

type Label = MeasurementProjection['labels'][number]

function commit(target: Label['target'], value: number) {
  const { doc, engine, commitWallEdit, commitWallGroupEdit, selectedWallIds, showToast } =
    useStudioStore.getState()
  try {
    if (target.kind === 'length') {
      if (!Number.isFinite(value) || value < 10 || quantize(value) !== value)
        throw new Error('墙长至少为 10 cm，最多一位小数')
      commitWallGroupEdit({ wallIds: target.wallIds, lengthCm: value })
    }
    if (target.kind === 'itemGap')
      engine.modifyItem(resolveItemGapEdit(doc, target.itemId, target.wallId, value))
    if (target.kind === 'wallGap')
      commitWallGroupEdit(
        resolveWallGapEdit(doc, selectedWallIds, target.wallId, target.oppositeId, value),
      )
    if (target.kind === 'angle')
      commitWallEdit(
        resolveWallAngleEdit(doc, target.wallId, target.otherId, target.cornerId, value),
      )
  } catch (err) {
    showToast(err instanceof Error ? err.message : '修改尺寸失败')
  }
}

function Dimension({ label: { value, pos, target } }: { label: Label }) {
  const [editing, setEditing] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (editing) field.current?.select()
  }, [editing])
  const angle = target.kind === 'angle'
  const text = value + (angle ? '°' : ' cm')
  const length = target.kind === 'length'
  const total = length && target.wallIds.length > 1
  const name = angle ? '夹角' : total ? '共线墙总长' : length ? '墙长' : '净距'
  const style = { left: pos.x, top: pos.y }
  const base =
    'absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-sm px-1 py-0.5 '
  const color = length
    ? target.primary
      ? 'bg-[#2B6251] px-2 py-1 text-white font-mono text-xs shadow-sm hover:bg-[#347862]'
      : 'bg-[#E5F3ED] hover:bg-white'
    : angle
      ? 'bg-white/90 hover:bg-white text-[#915817]'
      : 'bg-white/90 hover:bg-white text-[#24654F]'
  if (editing)
    return (
      <input
        ref={field}
        style={style}
        className={`${base}pointer-events-auto z-20 w-[78px] bg-white text-center text-xs outline-2 outline-[#347862]`}
        type="number"
        step="0.1"
        min={angle ? 0.1 : length ? 10 : 0}
        max={angle ? 180 : undefined}
        aria-label={name + (angle ? '（°）' : '（cm）')}
        defaultValue={value}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') e.currentTarget.value = String(value)
          if (e.key === 'Escape' || e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
        onBlur={(e) => {
          setEditing(false)
          const next = e.currentTarget.valueAsNumber
          if (next !== value) commit(target, next)
        }}
      />
    )
  return (
    <button
      type="button"
      style={style}
      aria-label={`修改${name} ${text}`}
      title={`点击修改${name}`}
      className={`${base}pointer-events-auto cursor-text hover:ring-1 focus-visible:ring-1 ${color}`}
      onClick={() => setEditing(true)}
    >
      {total && `${target.wallIds.length} 段 · `}
      {text}
    </button>
  )
}

export function MeasurementLabels() {
  const projection = useMeasurements((s) => s.projection)
  if (!projection) return null
  const { values, labels } = projection
  const move = displacement(values)
  return (
    <div
      aria-label={values.item ? '家具到墙标尺' : '墙体方位标注'}
      className="pointer-events-none absolute inset-0 overflow-hidden text-[11px] font-semibold tabular-nums text-[#24654F]"
    >
      {labels.map((label) => (
        <Dimension key={`${label.key}-${label.value}`} label={label} />
      ))}
      {values.error && (
        <span className="absolute top-3 left-1/2 -translate-x-1/2 rounded bg-white px-3 py-1 text-[#A93627]">
          {values.error}
        </span>
      )}
      {move && (
        <span className="absolute top-3 left-1/2 -translate-x-1/2 rounded-md border border-[#9DC6B6] bg-white/95 px-3 py-1 shadow-xs">
          {move}
        </span>
      )}
    </div>
  )
}

export function ItemDistances({ id }: { id: string }) {
  const values = useMeasurements((s) => s.projection?.values)
  if (!values?.item || values.item.id !== id) return null
  const { room } = values.item
  const move = displacement(values)
  return (
    <section
      aria-label="家具到墙净距"
      className="space-y-2 rounded-lg border border-[#B6D5C8] bg-[#F4FAF7] p-2.5 text-[11px] text-[#2B6251]"
    >
      <div className="flex justify-between gap-2 font-medium">
        <span>到墙净距（cm）</span>
        <span className="truncate">{room?.roomName ?? '未在闭合房间内'}</span>
      </div>
      {room && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          {room.rulers.map(({ wallId, direction, distanceCm }) => (
            <div key={wallId} className="flex justify-between gap-1">
              <span>
                {wallSideLabel[direction]} <small className="text-[#637F75]">{wallId}</small>
              </span>
              <strong className="tabular-nums">{distanceCm}</strong>
            </div>
          ))}
        </div>
      )}
      {move && <div className="font-medium tabular-nums">{move}</div>}
    </section>
  )
}

export function WallDistances() {
  const values = useMeasurements((s) => s.projection?.values)
  if (!values?.walls.length) return null
  return (
    <section
      aria-label="墙体方位与净距"
      className="space-y-2 rounded-lg border border-[#B6D5C8] bg-[#F4FAF7] p-2.5 text-[11px] text-[#2B6251] tabular-nums"
    >
      <div className="flex justify-between gap-2 font-medium">
        <span>方位与净距</span>
        <strong>{displacement(values)}</strong>
      </div>
      {values.walls.map((wall) => (
        <div key={wall.wallId} className="space-y-1 border-t border-[#D4E6DF] pt-1.5">
          <div className="flex justify-between">
            <span>{wall.wallId}</span>
            <strong>
              长 {wall.lengthCm} · 高 {wall.heightCm} cm
            </strong>
          </div>
          {wall.sides.map((side) => (
            <div key={side.roomId}>
              <div className="font-medium">
                {side.roomName} · {wallSideLabel[side.direction]}
              </div>
              {side.opposite.map((gap) => (
                <div key={gap.wallId} className="flex justify-between">
                  <span>
                    到{wallSideLabel[gap.direction]} {gap.wallId} 净距
                  </span>
                  <strong>{gap.distanceCm} cm</strong>
                </div>
              ))}
            </div>
          ))}
          {wall.angles.length > 0 && (
            <div className="flex flex-wrap gap-x-2 gap-y-1 text-[#825923]">
              <span>夹角</span>
              {wall.angles.map((a) => (
                <span key={a.otherId}>
                  {a.end} · {a.otherId} {a.angleDeg}°
                </span>
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  )
}
