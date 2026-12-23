import { getCatalogItem } from '@traceroom/catalog'
import type { AddOpeningInput, Opening, SceneDocument } from '@traceroom/schema'
import { EPSILON, quantize } from './math.js'
import { computeWallJoints, getWallGeometry } from './topology.js'

// A draft has no persistent ID until the engine commits the placement.
export function createOpeningDraft(input: AddOpeningInput): Opening {
  const def = getCatalogItem(input.catalogId)
  if (!def) throw new Error(`未找到门窗原型 ${input.catalogId}`)
  const isDoor = def.placementType === 'in_wall_floor'
  return {
    id: '',
    wallId: input.wallId,
    catalogId: input.catalogId,
    placementType: isDoor ? 'in_wall_floor' : 'in_wall',
    offsetCm: input.offsetCm,
    width: input.width ?? def.defaultDimensions.width,
    height: input.height ?? def.defaultDimensions.height,
    sillHeight: input.sillHeight ?? (isDoor ? 0 : (def.defaultElevation ?? 90)),
    swing:
      input.swing ??
      (input.catalogId === 'door_single' ? { side: 'front', hinge: 'start' } : undefined),
  }
}

// Pointer previews and engine commands must agree even at mitred or unequal-thickness joints.
// A numeric edit keeps its requested centre and reports overflow instead of moving the opening.
export function resolveOpening(
  doc: SceneDocument,
  draft: Opening,
  snapToEnds: boolean,
  trims = computeWallJoints(doc).wallTrims,
): { opening: Opening; error: string | null } {
  const geom = getWallGeometry(doc, draft.wallId)
  if (!geom) throw new Error(`未找到墙体 ${draft.wallId}`)
  const def = getCatalogItem(draft.catalogId)
  if (!def) throw new Error(`未找到门窗原型 ${draft.catalogId}`)
  const { wall, length } = geom
  const trim = trims.get(wall.id)
  const { width, height, sillHeight } = draft
  // Round inwards so snapping to half-centimetres cannot overshoot a diagonal wall.
  const min =
    Math.ceil((Math.max(wall.thickness / 2, trim?.trimStart ?? 0) + width / 2 - EPSILON) * 2) / 2
  const max =
    Math.floor(
      (length - Math.max(wall.thickness / 2, trim?.trimEnd ?? 0) - width / 2 + EPSILON) * 2,
    ) / 2
  const offset = quantize(draft.offsetCm, 0.5)
  const offsetCm = snapToEnds && min <= max ? Math.max(min, Math.min(max, offset)) : offset
  const opening = { ...draft, offsetCm }
  const { minWidth, maxWidth, minHeight, maxHeight } = def.constraints
  let error: string | null = null
  if (width < minWidth || width > maxWidth) error = `宽度应为 ${minWidth}–${maxWidth} cm`
  else if (height < minHeight || height > maxHeight) error = `高度应为 ${minHeight}–${maxHeight} cm`
  else if (opening.placementType === 'in_wall_floor' && sillHeight !== 0) error = '门必须落地'
  else if (opening.catalogId !== 'door_single' && opening.swing)
    error = '只有单开门可以设置开门方向'
  else if (height + sillHeight > wall.height + EPSILON) error = `洞口顶部超出墙高 ${wall.height} cm`
  else if (max < min) error = '墙体净长不足，无法放置该门窗'
  else if (offsetCm < min || offsetCm > max) error = `超出墙体边界，中心距应为 ${min}–${max} cm`
  else if (
    doc.openings.some(
      (op) =>
        op.wallId === wall.id &&
        op.id !== opening.id &&
        Math.abs(op.offsetCm - offsetCm) < (op.width + width) / 2 - EPSILON,
    )
  )
    error = '与同墙门窗重叠，请调整位置或宽度'
  return { opening, error }
}
