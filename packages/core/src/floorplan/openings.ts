import { getCatalogItem } from '@traceroom/catalog'
import type { AddOpeningInput, Opening, SceneDocument } from '@traceroom/schema'
import { EPSILON, type Vec2, quantize } from '../geometry/math.js'
import { getWallGeometry, isWallDivider } from './topology/queries.js'
import { computeWallJoints } from './wall-joints.js'

export const DEFAULT_BAY_DEPTH_CM = 55
export const MIN_BAY_DEPTH_CM = 30
export const MAX_BAY_DEPTH_CM = 90

export function supportsDoorSwing(catalogId: string): boolean {
  return catalogId === 'door_single' || catalogId === 'door_double'
}

// A draft has no persistent ID until the engine commits the placement.
export function createOpeningDraft(input: AddOpeningInput): Opening {
  const def = getCatalogItem(input.catalogId)
  if (!def) throw new Error(`未找到门窗原型 ${input.catalogId}`)
  const isDoor = def.placementType === 'in_wall_floor'
  const isBay = input.catalogId === 'window_bay'
  return {
    id: '',
    wallId: input.wallId,
    catalogId: input.catalogId,
    placementType: isDoor ? 'in_wall_floor' : 'in_wall',
    offsetCm: input.offsetCm,
    width: input.width ?? def.defaultDimensions.width,
    height: input.height ?? def.defaultDimensions.height,
    sillHeight: input.sillHeight ?? (isDoor ? 0 : (def.defaultElevation ?? 90)),
    ...(isBay
      ? { bayDepthCm: quantize(input.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM, 0.5) }
      : input.bayDepthCm !== undefined
        ? { bayDepthCm: input.bayDepthCm }
        : {}),
    swing:
      input.swing ??
      (supportsDoorSwing(input.catalogId) ? { side: 'front', hinge: 'start' } : undefined),
  }
}

export function getDoorSwingPolygons(doc: SceneDocument, op: Opening): Vec2[][] {
  if (!supportsDoorSwing(op.catalogId)) return []
  const geom = getWallGeometry(doc, op.wallId)
  if (!geom) return []
  const side = op.swing?.side ?? 'front'
  const normal = side === 'front' ? geom.frontNormal : geom.backNormal
  const halfW = op.width / 2
  const halfT = geom.wall.thickness / 2

  const buildSector = (pivotAlong: number, direction: 1 | -1, radius: number): Vec2[] => {
    const pivot = {
      x: geom.start.x + geom.tangent.x * pivotAlong + normal.x * halfT,
      y: geom.start.y + geom.tangent.y * pivotAlong + normal.y * halfT,
    }
    const polygon: Vec2[] = [pivot]
    for (let i = 0; i <= 24; i++) {
      const angle = (i / 24) * (Math.PI / 2)
      const x = direction * radius * Math.cos(angle)
      const y = radius * Math.sin(angle)
      polygon.push({
        x: pivot.x + geom.tangent.x * x + normal.x * y,
        y: pivot.y + geom.tangent.y * x + normal.y * y,
      })
    }
    return polygon
  }

  if (op.catalogId === 'door_double') {
    const leafRadius = halfW + 2
    return [
      buildSector(op.offsetCm - halfW, 1, leafRadius),
      buildSector(op.offsetCm + halfW, -1, leafRadius),
    ]
  }

  const direction: 1 | -1 = op.swing?.hinge === 'end' ? -1 : 1
  return [buildSector(op.offsetCm - direction * halfW, direction, op.width + 2)]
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
  const isBay = draft.catalogId === 'window_bay'
  const bayDepthCm = isBay
    ? quantize(draft.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM, 0.5)
    : draft.bayDepthCm
  // Round inwards so snapping to half-centimetres cannot overshoot a diagonal wall.
  const min =
    Math.ceil((Math.max(wall.thickness / 2, trim?.trimStart ?? 0) + width / 2 - EPSILON) * 2) / 2
  const max =
    Math.floor(
      (length - Math.max(wall.thickness / 2, trim?.trimEnd ?? 0) - width / 2 + EPSILON) * 2,
    ) / 2
  const offset = quantize(draft.offsetCm, 0.5)
  const offsetCm = snapToEnds && min <= max ? Math.max(min, Math.min(max, offset)) : offset
  const opening: Opening = {
    ...draft,
    offsetCm,
    ...(bayDepthCm !== undefined ? { bayDepthCm } : {}),
  }
  const { minWidth, maxWidth, minHeight, maxHeight } = def.constraints
  let error: string | null = null
  if (isWallDivider(wall)) error = '虚拟分区线上不能添加门窗'
  else if (width < minWidth || width > maxWidth) error = `宽度应为 ${minWidth}–${maxWidth} cm`
  else if (height < minHeight || height > maxHeight) error = `高度应为 ${minHeight}–${maxHeight} cm`
  else if (opening.placementType === 'in_wall_floor' && sillHeight !== 0) error = '门必须落地'
  else if (!supportsDoorSwing(opening.catalogId) && opening.swing)
    error = '只有平开门可以设置开门方向'
  else if (!isBay && bayDepthCm !== undefined) error = '只有外挑飘窗可以设置外挑深度'
  else if (
    isBay &&
    (bayDepthCm === undefined || bayDepthCm < MIN_BAY_DEPTH_CM || bayDepthCm > MAX_BAY_DEPTH_CM)
  )
    error = `飘窗外挑深度应为 ${MIN_BAY_DEPTH_CM}–${MAX_BAY_DEPTH_CM} cm`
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
