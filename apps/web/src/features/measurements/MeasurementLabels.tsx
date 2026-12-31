import { cmToUnit, formatLength, getUnitStep, unitToCm } from '@traceroom/core'
import type { MeasurementProjection } from '@traceroom/renderer'
import type { Unit } from '@traceroom/schema'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { domainMessage } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'
import { commit } from './commit-measurement.js'
import { displacement, useMeasurements } from './projection-store.js'

type Label = MeasurementProjection['labels'][number]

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
