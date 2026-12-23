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
import { frontVectorToRotationDeg, localToWorld2D, normalizeAngleDeg, quantize } from '../math.js'
import { findRoomContainingPoint, getWallRoomSide } from '../topology.js'
import { syncSurfaceChildren } from '../walls.js'
import { type CommandResult, nextShortId } from './command.js'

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
      roomId: room?.id ?? target.roomId,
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
  const room = input.roomId
    ? doc.floorplan.rooms.find((r) => r.id === input.roomId)
    : findRoomContainingPoint(doc, pos)

  return appendItem(
    doc,
    def,
    input,
    {
      placementType: def.placementType,
      roomId: room?.id,
      host: { type: 'none' },
      transform: {
        x: pos.x,
        y: pos.y,
        z: input.z ?? def.defaultElevation ?? 0,
        rotationDeg: normalizeAngleDeg(input.rotationDeg),
      },
      dimensions: dims,
    },
    '放置',
  )
}

export function modifyItem(
  doc: SceneDocument,
  rawInput: ModifyItemInput,
): CommandResult<SceneItem> {
  const input = ModifyItemInputSchema.parse(rawInput)
  const next = structuredClone(doc)
  const item = next.items.find((i) => i.id === input.itemId)
  if (!item) throw new Error(`未找到物品 ${input.itemId}`)
  if (item.locked && input.locked !== false) {
    throw new Error(`物品「${item.name}」已锁定`)
  }

  const def = getCatalogItem(item.catalogId)
  if (input.x !== undefined) item.transform.x = quantize(input.x, 0.1)
  if (input.y !== undefined) item.transform.y = quantize(input.y, 0.1)
  if (input.z !== undefined) item.transform.z = quantize(input.z, 0.1)
  if (input.rotationDeg !== undefined) {
    item.transform.rotationDeg = normalizeAngleDeg(input.rotationDeg)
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
  if (input.name !== undefined) item.name = input.name
  if (input.locked !== undefined) item.locked = input.locked

  // Update room membership if moved
  if (input.x !== undefined || input.y !== undefined) {
    const r = findRoomContainingPoint(next, { x: item.transform.x, y: item.transform.y })
    if (r) item.roomId = r.id
  }

  syncSurfaceChildren(next, item)

  return { next, label: `调整「${item.name}」`, value: item }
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
