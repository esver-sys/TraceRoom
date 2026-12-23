import { useStudioStore } from '../store/use-studio-store.js'

interface DimensionFieldProps {
  label: string
  value: number
  min: number
  max?: number | undefined
  step?: number
  onCommit: (value: number) => void
}

// Keep intermediate input local. A confirmed number creates at most one history entry.
export function DimensionField({
  label,
  value,
  min,
  max,
  step = 0.5,
  onCommit,
}: DimensionFieldProps) {
  const showToast = useStudioStore((s) => s.showToast)
  return (
    <label className="block space-y-1 text-[11px] text-[#686056]">
      <span>{label}</span>
      <input
        key={value}
        type="number"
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
          if (input.valueAsNumber === value) return
          if (!input.checkValidity() || !input.value) {
            showToast(
              `${label}需${max === undefined ? `不小于 ${min}` : `在 ${min}–${max} 之间`}，步长 ${step} cm`,
            )
          } else onCommit(input.valueAsNumber)
          input.value = String(value)
        }}
        className="w-full rounded border border-[#DFD7C8] px-2 py-1.5 text-xs font-mono text-[#2A2723] focus:outline-[#3D7A68]"
      />
    </label>
  )
}
