import { type CatalogItemDef, clampDimensions, getCatalogItem } from '@traceroom/catalog'
import {
  type ColorSlots,
  type ModifyItemInput,
  ModifyItemInputSchema,
  type PlaceAgainstWallInput,
  PlaceAgainstWallInputSchema,
  type PlaceAtPositionInput,
  PlaceAtPositionInputSchema,
  type PlaceRelativeToInput,
  PlaceRelativeToInputSchema,
  type SceneDocument,
  type SceneItem,
} from '@traceroom/schema'
import {
  findRoomContainingPoint,
  getWallGeometry,
  getWallRoomSide,
  isWallDivider,
} from '../../floorplan/topology/queries.js'
import {
  EPSILON,
  frontVectorToRotationDeg,
  localToWorld2D,
  normalizeAngleDeg,
  quantize,
} from '../../geometry/math.js'
import { surfaceOffset, syncSurfaceChildren } from '../../placement/surface.js'
import { type CommandResult, nextShortId } from '../command.js'

function mergeColors(base: ColorSlots, patch: ModifyItemInput['colors']): ColorSlots {
  if (!patch) return { ...base }
  const next: ColorSlots = {
    ...base,
    primary: patch.primary ?? base.primary,
  }
  if (patch.secondary !== undefined) next.secondary = patch.secondary
  if (patch.accent !== undefined) next.accent = patch.accent
  if (patch.frame !== undefined) next.frame = patch.frame
  return next
}

function requireItem(catalogId: string): CatalogItemDef {
  const def = getCatalogItem(catalogId)
  if (!def) throw new Error(`未找到家具原型 ${catalogId}`)
  return def
}

function appendItem(
  doc: SceneDocument,
  def: CatalogItemDef,
  input: PlaceAgainstWallInput | PlaceRelativeToInput | PlaceAtPositionInput,
  placement: Pick<SceneItem, 'placementType' | 'roomId' | 'host' | 'transform' | 'dimensions'>,
  action: string,
): CommandResult<SceneItem> {
  if (def.placementType === 'surface' && placement.host.type !== 'item') {
    throw new Error('台面物品需要指定宿主，请使用 on_top_of 或 surfaceHostId')
  }
  const next = structuredClone(doc)
  const item: SceneItem = {
    id: nextShortId(
      'it',
      next.items.map((i) => i.id),
    ),
    catalogId: def.id,
    name: input.name ?? def.name,
    ...placement,
    colors: mergeColors(def.defaultColors, input.colors),
    locked: false,
  }
  next.items.push(item)
  return { next, label: `${action}「${item.name}」`, value: item }
}

export function placeAgainstWall(
  doc: SceneDocument,
  rawInput: PlaceAgainstWallInput,
): CommandResult<SceneItem> {
  const input = PlaceAgainstWallInputSchema.parse(rawInput)
  const def = requireItem(input.catalogId)
  const sideInfo = getWallRoomSide(doc, input.wallId, input.roomId)
  if (!sideInfo) throw new Error(`未找到房间 ${input.roomId} 的墙体 ${input.wallId}`)
  if (isWallDivider(sideInfo.geom.wall)) {
    throw new Error('虚拟分区线上不能靠墙摆放家具')
  }

  const dims = clampDimensions(def, input.dimensions)
  const { geom, inwardNormal, side } = sideInfo
  const wallMargin = geom.wall.thickness / 2 + 2

  let alongCm: number
  if (input.align === 'start') {
    alongCm = wallMargin + dims.width / 2 + input.offsetCm
  } else if (input.align === 'end') {
    alongCm = geom.length - wallMargin - dims.width / 2 - input.offsetCm
  } else {
    alongCm = geom.length / 2 + input.offsetCm
  }

  const pushOut = geom.wall.thickness / 2 + dims.depth / 2 + 0.5
  const x = quantize(geom.start.x + geom.tangent.x * alongCm + inwardNormal.x * pushOut, 0.1)
  const y = quantize(geom.start.y + geom.tangent.y * alongCm + inwardNormal.y * pushOut, 0.1)
  const z = def.placementType === 'wall_mounted' ? (def.defaultElevation ?? 120) : 0
  const rotationDeg = frontVectorToRotationDeg(inwardNormal.x, inwardNormal.y)

  return appendItem(
    doc,
    def,
    input,
    {
      placementType: def.placementType,
      roomId: input.roomId,
      host: { type: 'wall', wallId: input.wallId, side },
      transform: { x, y, z, rotationDeg },
      dimensions: dims,
    },
    '靠墙摆放',
  )
}

export function placeRelativeTo(
  doc: SceneDocument,
  rawInput: PlaceRelativeToInput,
): CommandResult<SceneItem> {
  const input = PlaceRelativeToInputSchema.parse(rawInput)
  const def = requireItem(input.catalogId)
  const target = doc.items.find((i) => i.id === input.targetItemId)
  if (!target) throw new Error(`未找到参照物品 ${input.targetItemId}`)

  const dims = clampDimensions(def, input.dimensions)
  const targetCenter = { x: target.transform.x, y: target.transform.y }
  let localX = 0
  let localY = 0
  let z = def.defaultElevation ?? 0
  let rotationDeg = target.transform.rotationDeg
  let host: SceneItem['host'] = { type: 'none' }

  const alignOffsetX =
    input.align === 'start'
      ? -(target.dimensions.width - dims.width) / 2
      : input.align === 'end'
        ? (target.dimensions.width - dims.width) / 2
        : 0

  switch (input.relation) {
    case 'in_front_of':
      localX = alignOffsetX
      localY = target.dimensions.depth / 2 + input.gapCm + dims.depth / 2
      z = 0
      break
    case 'facing':
      localX = alignOffsetX
      localY = target.dimensions.depth / 2 + input.gapCm + dims.depth / 2
      rotationDeg = normalizeAngleDeg(target.transform.rotationDeg + 180)
      z = 0
      break
    case 'behind':
      localX = alignOffsetX
      localY = -(target.dimensions.depth / 2 + input.gapCm + dims.depth / 2)
      z = 0
      break
    case 'left_of':
      localX = -(target.dimensions.width / 2 + input.gapCm + dims.width / 2)
      localY = -(target.dimensions.depth - dims.depth) / 2
      z = 0
      break
    case 'right_of':
      localX = target.dimensions.width / 2 + input.gapCm + dims.width / 2
      localY = -(target.dimensions.depth - dims.depth) / 2
      z = 0
      break
    case 'on_top_of':
      if (dims.width > target.dimensions.width || dims.depth > target.dimensions.depth) {
        throw new Error('物品超出台面范围')
      }
      localX = alignOffsetX
      localY = 0
      z = quantize(target.transform.z + target.dimensions.height, 0.1)
      host = { type: 'item', itemId: target.id, localX, localY }
      break
  }

  const pos = localToWorld2D(targetCenter, target.transform.rotationDeg, localX, localY)
  const room = findRoomContainingPoint(doc, pos)

  return appendItem(
    doc,
    def,
    input,
    {
      placementType: input.relation === 'on_top_of' ? 'surface' : def.placementType,
      roomId: host.type === 'item' ? target.roomId : (room?.id ?? target.roomId),
      host,
      transform: {
        x: quantize(pos.x, 0.1),
        y: quantize(pos.y, 0.1),
        z,
        rotationDeg: normalizeAngleDeg(rotationDeg),
      },
      dimensions: dims,
    },
    '摆放',
  )
}

export function placeAtPosition(
  doc: SceneDocument,
  rawInput: PlaceAtPositionInput,
): CommandResult<SceneItem> {
  const input = PlaceAtPositionInputSchema.parse(rawInput)
  const def = requireItem(input.catalogId)
  const dims = clampDimensions(def, input.dimensions)
  const pos = { x: quantize(input.x, 0.1), y: quantize(input.y, 0.1) }
  let host: SceneItem['host'] = { type: 'none' }
  let z = input.z ?? def.defaultElevation ?? 0
  let roomId = input.roomId
    ? doc.floorplan.rooms.find((r) => r.id === input.roomId)?.id
    : findRoomContainingPoint(doc, pos)?.id
  if (input.surfaceHostId) {
    const target = doc.items.find((i) => i.id === input.surfaceHostId)
    if (!target) throw new Error('未找到台面宿主')
    const offset = surfaceOffset(target, pos, dims, input.rotationDeg)
    if (!offset) throw new Error('物品超出台面范围')
    host = { type: 'item', itemId: target.id, ...offset }
    roomId = target.roomId
    z = quantize(target.transform.z + target.dimensions.height)
  }

  const transform = {
    x: pos.x,
    y: pos.y,
    z,
    rotationDeg: normalizeAngleDeg(input.rotationDeg),
  }
  if (
    host.type === 'none' &&
    (def.placementType === 'wall_floor' || def.placementType === 'wall_mounted')
  ) {
    const matched = findMatchingWallHost(doc, {
      id: '',
      catalogId: def.id,
      name: def.name,
      placementType: def.placementType,
      roomId,
      host,
      transform,
      dimensions: dims,
      colors: def.defaultColors,
      locked: false,
    })
    if (matched) host = matched
  }

  return appendItem(
    doc,
    def,
    input,
    {
      placementType: host.type === 'item' ? 'surface' : def.placementType,
      roomId,
      host,
      transform,
      dimensions: dims,
    },
    '放置',
  )
}

const WALL_ATTACH_TOLERANCE_CM = 5
const WALL_ANGLE_TOLERANCE_DEG = 15

function angleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(normalizeAngleDeg(a) - normalizeAngleDeg(b))
  return Math.min(diff, 360 - diff)
}

function measureWallAttachment(
  doc: SceneDocument,
  wallId: string,
  side: 'front' | 'back',
  item: SceneItem,
): number | null {
  const geom = getWallGeometry(doc, wallId)
  if (!geom || isWallDivider(geom.wall)) return null
  const normal = side === 'front' ? geom.frontNormal : geom.backNormal
  const expectedRot = frontVectorToRotationDeg(normal.x, normal.y)
  if (angleDiffDeg(item.transform.rotationDeg, expectedRot) > WALL_ANGLE_TOLERANCE_DEG) {
    return null
  }
  const dx = item.transform.x - geom.start.x
  const dy = item.transform.y - geom.start.y
  const along = dx * geom.tangent.x + dy * geom.tangent.y
  if (along < -EPSILON || along > geom.length + EPSILON) return null
  const normalDist = dx * normal.x + dy * normal.y
  const expectedPush = geom.wall.thickness / 2 + item.dimensions.depth / 2 + 0.5
  const normalError = Math.abs(normalDist - expectedPush)
  return normalError <= WALL_ATTACH_TOLERANCE_CM ? normalError : null
}

function findMatchingWallHost(
  doc: SceneDocument,
  item: SceneItem,
): Extract<SceneItem['host'], { type: 'wall' }> | null {
  let best: { host: Extract<SceneItem['host'], { type: 'wall' }>; error: number } | null = null
  for (const wall of doc.floorplan.walls) {
    for (const side of ['front', 'back'] as const) {
      const error = measureWallAttachment(doc, wall.id, side, item)
      if (error !== null && (!best || error < best.error)) {
        best = { host: { type: 'wall', wallId: wall.id, side }, error }
      }
    }
  }
  return best ? best.host : null
}

function reconcileHostAfterTransform(
  doc: SceneDocument,
  item: SceneItem,
  movedXY: boolean,
  rotated: boolean,
): void {
  if (item.placementType === 'wall_mounted' || item.placementType === 'wall_floor') {
    if (!movedXY && !rotated) return
    if (
      item.host.type === 'wall' &&
      measureWallAttachment(doc, item.host.wallId, item.host.side, item) !== null
    ) {
      return
    }
    item.host = findMatchingWallHost(doc, item) ?? { type: 'none' }
    return
  }

  if (!movedXY) return
  if (item.host.type === 'wall') {
    if (measureWallAttachment(doc, item.host.wallId, item.host.side, item) === null) {
      item.host = { type: 'none' }
    }
  } else if (item.host.type === 'corner') {
    item.host = { type: 'none' }
  }
}

export function modifyItem(
  doc: SceneDocument,
  rawInput: ModifyItemInput,
): CommandResult<SceneItem> {
  const input = ModifyItemInputSchema.parse(rawInput)
  const original = doc.items.find((i) => i.id === input.itemId)
  if (!original) throw new Error(`未找到物品 ${input.itemId}`)
  if (original.locked && input.locked !== false) {
    throw new Error(`物品「${original.name}」已锁定`)
  }

  const next = structuredClone(doc)
  const item = editItemDraft(next, input)
  if (!item) return { value: structuredClone(original) }
  return { next, label: `调整「${item.name}」`, value: item }
}

// Reuse host reconciliation and surface validation on a private group draft.
export function editItemDraft(next: SceneDocument, input: ModifyItemInput) {
  const item = next.items.find((i) => i.id === input.itemId)
  if (!item) throw new Error(`未找到物品 ${input.itemId}`)
  const original = structuredClone(item)

  const def = getCatalogItem(item.catalogId)
  const nextX = input.x !== undefined ? quantize(input.x, 0.1) : item.transform.x
  const nextY = input.y !== undefined ? quantize(input.y, 0.1) : item.transform.y
  const nextRot =
    input.rotationDeg !== undefined
      ? normalizeAngleDeg(input.rotationDeg)
      : item.transform.rotationDeg
  const movedXY = nextX !== item.transform.x || nextY !== item.transform.y
  const rotated = nextRot !== item.transform.rotationDeg

  if (input.x !== undefined) item.transform.x = nextX
  if (input.y !== undefined) item.transform.y = nextY
  if (input.z !== undefined) item.transform.z = quantize(input.z, 0.1)
  if (input.rotationDeg !== undefined) {
    item.transform.rotationDeg = nextRot
  }
  if (input.dimensions) {
    const dimensions = {
      width: input.dimensions.width ?? item.dimensions.width,
      depth: input.dimensions.depth ?? item.dimensions.depth,
      height: input.dimensions.height ?? item.dimensions.height,
    }
    item.dimensions = def ? clampDimensions(def, dimensions) : dimensions
  }
  if (input.colors) {
    item.colors = mergeColors(item.colors, input.colors)
  }
  if (input.name !== undefined) {
    const trimmed = input.name.trim()
    if (trimmed) item.name = trimmed
  }
  if (input.locked !== undefined) item.locked = input.locked

  if (movedXY) {
    const r = findRoomContainingPoint(next, { x: item.transform.x, y: item.transform.y })
    if (r) item.roomId = r.id
  }
  reconcileHostAfterTransform(next, item, movedXY, rotated)

  if (JSON.stringify(original) === JSON.stringify(item)) {
    return undefined
  }

  const resized =
    item.dimensions.width !== original.dimensions.width ||
    item.dimensions.depth !== original.dimensions.depth
  const elevated = item.transform.z !== original.transform.z
  if (item.host.type === 'item' && (movedXY || rotated || resized || elevated)) {
    const { itemId } = item.host
    const parent = next.items.find((i) => i.id === itemId)
    if (!parent) throw new Error('未找到台面宿主')
    if (elevated) throw new Error('台面物品的离地高度由宿主决定')
    const offset = surfaceOffset(
      parent,
      item.transform,
      item.dimensions,
      item.transform.rotationDeg,
    )
    if (!offset) throw new Error('物品超出台面范围')
    item.host = { type: 'item', itemId, ...offset }
    item.roomId = parent.roomId
  }
  if (movedXY || rotated || elevated || item.dimensions.height !== original.dimensions.height) {
    syncSurfaceChildren(next, item, nextRot - original.transform.rotationDeg)
  }
  if (resized) {
    for (const child of next.items) {
      if (child.host.type !== 'item' || child.host.itemId !== item.id) continue
      if (!surfaceOffset(item, child.transform, child.dimensions, child.transform.rotationDeg)) {
        throw new Error(`缩小后「${child.name}」会超出台面范围`)
      }
    }
  }

  return item
}

export function removeItem(doc: SceneDocument, itemId: string): CommandResult<boolean> {
  const next = structuredClone(doc)
  const target = next.items.find((i) => i.id === itemId)
  if (!target) return { value: false }
  // Also remove surface children hosted directly on this item
  next.items = next.items.filter(
    (i) => i.id !== itemId && !(i.host.type === 'item' && i.host.itemId === itemId),
  )
  return { next, label: `删除「${target.name}」`, value: true }
}
