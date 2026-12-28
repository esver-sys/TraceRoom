import type { Dimensions, Unit } from '@traceroom/schema'
import { quantize } from './math.js'

export const UNIT_LABELS: Record<Unit, string> = {
  mm: 'mm',
  cm: 'cm',
  m: 'm',
}

export const UNIT_NAMES: Record<Unit, string> = {
  mm: '毫米 (mm)',
  cm: '厘米 (cm)',
  m: '米 (m)',
}

function cleanZero(n: number): number {
  const cleaned = Number(n.toFixed(6))
  return Object.is(cleaned, -0) ? 0 : cleaned
}

/**
 * Converts an internal centimeter length to the requested display unit.
 * Internal geometry always stays in cm; this function only formats/converts for display and inputs.
 */
export function cmToUnit(cm: number, unit: Unit): number {
  if (!Number.isFinite(cm)) return 0
  if (unit === 'mm') return quantize(cm * 10, 0.1)
  if (unit === 'm') return quantize(cm / 100, 0.001)
  return quantize(cm, 0.1)
}

/**
 * Converts a user-entered value in `unit` back to internal centimeters without silently rounding away
 * validation errors (only eliminates binary floating-point representation noise).
 */
export function unitToCm(value: number, unit: Unit): number {
  if (!Number.isFinite(value)) return Number.NaN
  if (unit === 'mm') return cleanZero(value / 10)
  if (unit === 'm') return cleanZero(value * 100)
  return cleanZero(value)
}

/**
 * Converts an internal centimeter step size into an appropriate numeric input step for `unit`.
 */
export function getUnitStep(unit: Unit, cmStep = 0.5): number {
  if (unit === 'mm') return quantize(cmStep * 10, 0.1)
  if (unit === 'm') return quantize(cmStep / 100, 0.001)
  return cmStep
}

/**
 * Formats a centimeter length as a unitless numeric string for the given unit.
 * - `mm`: integer or 1 decimal (e.g. `4820`, `1563`)
 * - `cm`: up to 1 decimal, trailing zero trimmed (e.g. `482`, `156.3`)
 * - `m`: fixed 2 decimals unless millimeter precision is present (e.g. `4.82`, `2.00`, `1.563`)
 */
export function formatLengthValue(
  cm: number,
  unit: Unit,
  options?: { trimMeters?: boolean },
): string {
  const value = cmToUnit(cm, unit)
  if (unit !== 'm') return String(value)
  if (options?.trimMeters) return String(value)
  const fixed3 = value.toFixed(3)
  return fixed3.endsWith('0') ? value.toFixed(2) : fixed3
}

/**
 * Formats a signed delta length (e.g. `+30`, `-12.5`, `+0.30`) without unit suffix.
 */
export function formatSignedLengthValue(cm: number, unit: Unit): string {
  const formatted = formatLengthValue(cm, unit)
  return cm > 0 && !formatted.startsWith('+') ? `+${formatted}` : formatted
}

/**
 * Formats a centimeter length with its unit suffix (e.g. `482 cm`, `4820 mm`, `4.82 m`).
 */
export function formatLength(cm: number, unit: Unit, options?: { trimMeters?: boolean }): string {
  return `${formatLengthValue(cm, unit, options)} ${UNIT_LABELS[unit]}`
}

/**
 * Formats a 3D width × depth × height triple in the active unit.
 */
export function formatDimensionsTriple(
  dims: Pick<Dimensions, 'width' | 'depth' | 'height'>,
  unit: Unit,
): string {
  return `${formatLengthValue(dims.width, unit)}×${formatLengthValue(dims.depth, unit)}×${formatLength(dims.height, unit)}`
}
