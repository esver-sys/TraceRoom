import {
  cmToUnit,
  formatLength,
  formatLengthValue,
  formatSignedLengthValue,
  getUnitStep,
  quantize,
  resolveItemGapEdit,
  resolveWallAngleEdit,
  resolveWallGapEdit,
  unitToCm,
} from '@traceroom/core'
import type { MeasurementProjection, SelectionMeasurements } from '@traceroom/renderer'
import type { Unit } from '@traceroom/schema'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { i18n } from '../i18n/index.js'
import { domainMessage, roomName } from '../i18n/scene.js'
import { useStudioStore } from '../store/use-studio-store.js'

// Camera movement changes screen coordinates only. Keep the transient
// measurements outside the document and subscribe the inspector to values.
export const useMeasurements = create<{ projection: MeasurementProjection | null }>(() => ({
  projection: null,
}))

function displacement(values: SelectionMeasurements, unit: Unit) {
  if (values.shiftCm !== undefined)
    return i18n.t('selectionMeasurements.shift', {
      size: formatSignedLengthValue(values.shiftCm, unit),
      unit,
    })
  const delta = values.translation ?? values.item?.delta
  if (delta && (delta.x || delta.y))
    return `ΔX ${formatSignedLengthValue(delta.x, unit)} · ΔY ${formatSignedLengthValue(delta.y, unit)} ${unit}`
  return null
}

type Label = MeasurementProjection['labels'][number]

function commit(target: Label['target'], value: number) {
  const { doc, engine, commitWallEdit, commitWallGroupEdit, selectedWallIds, showToast } =
    useStudioStore.getState()
  try {
    if (target.kind === 'length') {
      if (!Number.isFinite(value) || value < 10 || quantize(value) !== value)
        throw new Error(
          i18n.t('selectionMeasurements.minimum', { size: formatLength(10, doc.meta.unit) }),
        )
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
    showToast(err instanceof Error ? err.message : i18n.t('selectionMeasurements.failed'))
  }
}

function Dimension({ label: { value, pos, target }, unit }: { label: Label; unit: Unit }) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (editing) field.current?.select()
  }, [editing])
  const angle = target.kind === 'angle'
  const text = angle ? `${value}°` : formatLength(value, unit)
  const inputDefault = angle ? value : cmToUnit(value, unit)
  const length = target.kind === 'length'
  const total = length && target.wallIds.length > 1
  const name = angle
    ? t('selectionMeasurements.angle')
    : total
      ? t('selectionMeasurements.total')
      : length
        ? t('selectionMeasurements.length')
        : t('selectionMeasurements.gap')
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
        step={angle ? 0.1 : getUnitStep(unit, 0.1)}
        min={angle ? 0.1 : length ? cmToUnit(10, unit) : 0}
        max={angle ? 180 : undefined}
        aria-label={name + (angle ? '（°）' : `（${unit}）`)}
        defaultValue={inputDefault}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') e.currentTarget.value = String(inputDefault)
          if (e.key === 'Escape' || e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
        onBlur={(e) => {
          setEditing(false)
          const next = e.currentTarget.valueAsNumber
          if (next !== inputDefault) commit(target, angle ? next : unitToCm(next, unit))
        }}
      />
    )
  return (
    <button
      type="button"
      style={style}
      aria-label={t('selectionMeasurements.edit', { name, text })}
      title={t('selectionMeasurements.click', { name })}
      className={`${base}pointer-events-auto cursor-text hover:ring-1 focus-visible:ring-1 ${color}`}
      onClick={() => setEditing(true)}
    >
      {total && t('selectionMeasurements.segments', { total: target.wallIds.length })}
      {text}
    </button>
  )
}

export function MeasurementLabels() {
  const { t } = useTranslation()
  const projection = useMeasurements((s) => s.projection)
  const unit = useStudioStore((s) => s.doc.meta.unit)
  if (!projection) return null
  const { values, labels } = projection
  const move = displacement(values, unit)
  return (
    <div
      aria-label={
        values.item ? t('selectionMeasurements.rulers') : t('selectionMeasurements.directions')
      }
      className="pointer-events-none absolute inset-0 overflow-hidden text-[11px] font-semibold tabular-nums text-[#24654F]"
    >
      {labels.map((label) => (
        <Dimension key={`${label.key}-${unit}-${label.value}`} label={label} unit={unit} />
      ))}
      {values.error && (
        <span className="absolute top-3 left-1/2 -translate-x-1/2 rounded bg-white px-3 py-1 text-[#A93627]">
          {domainMessage(values.error)}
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
  const { t } = useTranslation()
  const values = useMeasurements((s) => s.projection?.values)
  const unit = useStudioStore((s) => s.doc.meta.unit)
  if (!values?.item || values.item.id !== id) return null
  const { room } = values.item
  const move = displacement(values, unit)
  return (
    <section
      aria-label={t('selectionMeasurements.clearances')}
      className="space-y-2 rounded-lg border border-[#B6D5C8] bg-[#F4FAF7] p-2.5 text-[11px] text-[#2B6251]"
    >
      <div className="flex justify-between gap-2 font-medium">
        <span>{t('selectionMeasurements.distance', { unit })}</span>
        <span className="truncate">
          {room ? roomName(room.roomName) : t('selectionMeasurements.outside')}
        </span>
      </div>
      {room && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          {room.rulers.map(({ wallId, direction, distanceCm }) => (
            <div key={wallId} className="flex justify-between gap-1">
              <span>
                {t(`direction.${direction}`)} <small className="text-[#637F75]">{wallId}</small>
              </span>
              <strong className="tabular-nums">{formatLengthValue(distanceCm, unit)}</strong>
            </div>
          ))}
        </div>
      )}
      {move && <div className="font-medium tabular-nums">{move}</div>}
    </section>
  )
}

export function WallDistances() {
  const { t } = useTranslation()
  const values = useMeasurements((s) => s.projection?.values)
  const unit = useStudioStore((s) => s.doc.meta.unit)
  if (!values?.walls.length) return null
  return (
    <section
      aria-label={t('selectionMeasurements.wallGaps')}
      className="space-y-2 rounded-lg border border-[#B6D5C8] bg-[#F4FAF7] p-2.5 text-[11px] text-[#2B6251] tabular-nums"
    >
      <div className="flex justify-between gap-2 font-medium">
        <span>{t('selectionMeasurements.summary')}</span>
        <strong>{displacement(values, unit)}</strong>
      </div>
      {values.walls.map((wall) => (
        <div key={wall.wallId} className="space-y-1 border-t border-[#D4E6DF] pt-1.5">
          <div className="flex justify-between">
            <span>{wall.wallId}</span>
            <strong>
              {t('selectionMeasurements.size', {
                size: formatLengthValue(wall.lengthCm, unit),
                size2: formatLength(wall.heightCm, unit),
              })}
            </strong>
          </div>
          {wall.sides.map((side) => (
            <div key={side.roomId}>
              <div className="font-medium">
                {roomName(side.roomName)} · {t(`direction.${side.direction}`)}
              </div>
              {side.opposite.map((gap) => (
                <div key={gap.wallId} className="flex justify-between">
                  <span>
                    {t('selectionMeasurements.to')}
                    {t(`direction.${gap.direction}`)} {gap.wallId} {t('selectionMeasurements.gap')}
                  </span>
                  <strong>{formatLength(gap.distanceCm, unit)}</strong>
                </div>
              ))}
            </div>
          ))}
          {wall.angles.length > 0 && (
            <div className="flex flex-wrap gap-x-2 gap-y-1 text-[#825923]">
              <span>{t('selectionMeasurements.angle')}</span>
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
