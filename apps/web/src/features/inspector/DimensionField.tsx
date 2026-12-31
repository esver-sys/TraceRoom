import { cmToUnit, getUnitStep, unitToCm } from '@traceroom/core'
import { useTranslation } from 'react-i18next'
import { useStudioStore } from '../../store/use-studio-store.js'

interface DimensionFieldProps {
  label: string
  value: number
  min?: number | undefined
  max?: number | undefined
  step?: number
  unit?: string
  disabled?: boolean | undefined
  onCommit: (value: number) => void
}

// Keep intermediate input local. A confirmed number creates at most one history entry.
export function DimensionField({
  label,
  value,
  min,
  max,
  step = 0.5,
  unit = 'cm',
  disabled = false,
  onCommit,
}: DimensionFieldProps) {
  const { t } = useTranslation()
  const showToast = useStudioStore((s) => s.showToast)
  const rangeMessage = () => {
    if (min !== undefined && max !== undefined) {
      return t('dimensionField.range', { label, min, max, step, unit })
    }
    if (min !== undefined) return t('dimensionField.min', { label, min, step, unit })
    if (max !== undefined) return t('dimensionField.max', { label, max, step, unit })
    return t('dimensionField.invalid', { label, step, unit })
  }
  return (
    <label className="block space-y-1 text-[11px] text-[#686056]">
      <span>{label}</span>
      <input
        key={`${unit}:${value}`}
        type="number"
        disabled={disabled}
        min={min}
        max={max}
        step={step}
        defaultValue={value}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.value = String(value)
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const input = e.currentTarget
          if (disabled || input.valueAsNumber === value) return
          if (!input.checkValidity() || !input.value) {
            showToast(rangeMessage())
          } else onCommit(input.valueAsNumber)
          input.value = String(value)
        }}
        className="w-full rounded border border-[#DFD7C8] px-2 py-1.5 text-xs font-mono text-[#2A2723] focus:outline-[#3D7A68] disabled:bg-[#F4EFE6] disabled:text-[#8E867B]"
      />
    </label>
  )
}

interface LengthFieldProps {
  label: string
  valueCm: number
  minCm?: number | undefined
  maxCm?: number | undefined
  stepCm?: number
  disabled?: boolean | undefined
  onCommitCm: (valueCm: number) => void
}

/**
 * Unit-aware length input backed by internal centimeters (`doc.meta.unit`).
 */
export function LengthField({
  label,
  valueCm,
  minCm,
  maxCm,
  stepCm = 0.5,
  disabled = false,
  onCommitCm,
}: LengthFieldProps) {
  const unit = useStudioStore((s) => s.doc.meta.unit)
  return (
    <DimensionField
      label={label}
      value={cmToUnit(valueCm, unit)}
      min={minCm !== undefined ? cmToUnit(minCm, unit) : undefined}
      max={maxCm !== undefined ? cmToUnit(maxCm, unit) : undefined}
      step={getUnitStep(unit, stepCm)}
      unit={unit}
      disabled={disabled}
      onCommit={(nextVal) => onCommitCm(unitToCm(nextVal, unit))}
    />
  )
}
