import type { ModifyWallInput, SceneDocument, SceneItem } from '@traceroom/schema'
import {
  EPSILON,
  type Vec2,
  dist,
  getOrientedBoxCorners,
  localToWorld2D,
  normalizeAngleDeg,
  polygonSignedArea,
  quantize,
  radToDeg,
} from './math.js'
import { resolveOpening } from './openings.js'
import {
  type WallGeometry,
  computeWallJoints,
  detectRoomsAndReconcile,
  findRoomContainingPoint,
  getRoomPolygon,
  getWallGeometry,
} from './topology.js'

// Test the entire footprint in the host's local frame, including rotated desks.
export function surfaceOffset(
  host: SceneItem,
  center: Vec2,
  dimensions: SceneItem['dimensions'],
  rotationDeg: number,
) {
  const { x, y, rotationDeg: angle } = host.transform
  const local = localToWorld2D({ x: 0, y: 0 }, -angle, center.x - x, center.y - y)
  const corners = getOrientedBoxCorners(
    local,
    dimensions.width,
    dimensions.depth,
    rotationDeg - angle,
  )
  if (
    corners.some(
      (p) =>
        Math.abs(p.x) > host.dimensions.width / 2 + EPSILON ||
        Math.abs(p.y) > host.dimensions.depth / 2 + EPSILON,
    )
  )
    return null
  return { localX: quantize(local.x), localY: quantize(local.y) }
}

export function syncSurfaceChildren(doc: SceneDocument, item: SceneItem): void {
  for (const child of doc.items) {
    if (child.host.type !== 'item' || child.host.itemId !== item.id) continue
    const p = localToWorld2D(
      item.transform,
      item.transform.rotationDeg,
      child.host.localX,
      child.host.localY,
    )
    child.transform.x = quantize(p.x)
    child.transform.y = quantize(p.y)
    child.transform.z = quantize(item.transform.z + item.dimensions.height)
    child.transform.rotationDeg = item.transform.rotationDeg
    child.roomId = item.roomId
  }
}

// Called on a private draft only. A new junction can consume space on an
// unchanged neighbouring wall too, so check the final trims before committing.
export function reconcileWallChange(draft: SceneDocument): SceneDocument {
  const result = detectRoomsAndReconcile(draft)
  const { wallTrims } = computeWallJoints(result)
  for (const op of result.openings) {
    const { error } = resolveOpening(result, op, false, wallTrims)
    if (error) throw new Error(`门窗 ${op.id} 无法保留，${error}`)
  }
  for (const item of result.items) {
    const room = findRoomContainingPoint(result, item.transform)
    if (room || !result.floorplan.rooms.some((r) => r.id === item.roomId)) item.roomId = room?.id
  }
  return result
}

function sideOf(g: WallGeometry, p: Vec2) {
  return (p.x - g.start.x) * g.frontNormal.x + (p.y - g.start.y) * g.frontNormal.y
}

function checkIntersections(a: WallGeometry, b: WallGeometry): void {
  const b1 = sideOf(a, b.start)
  const b2 = sideOf(a, b.end)
  const a1 = sideOf(b, a.start)
  const a2 = sideOf(b, a.end)
  if (b1 * b2 < -EPSILON && a1 * a2 < -EPSILON) throw new Error('墙体不能交叉，请先分段绘制')
  if (Math.abs(b1) < EPSILON && Math.abs(b2) < EPSILON) {
    const along = (p: Vec2) => (p.x - a.start.x) * a.tangent.x + (p.y - a.start.y) * a.tangent.y
    const u = along(b.start)
    const v = along(b.end)
    if (Math.min(a.length, Math.max(u, v)) - Math.max(0, Math.min(u, v)) > EPSILON)
      throw new Error('墙体不能重叠')
  }
}

function moveAttachments(doc: SceneDocument, before: WallGeometry, after: WallGeometry): void {
  // Keep distances measured from the fixed end. Parallel translation moves both ends equally.
  const delta = dist(before.end, after.end) < EPSILON ? after.length - before.length : 0
  for (const op of doc.openings) {
    if (op.wallId === before.wall.id) op.offsetCm = quantize(op.offsetCm + delta, 0.5)
  }
  const rotation = radToDeg(
    Math.atan2(after.tangent.y, after.tangent.x) - Math.atan2(before.tangent.y, before.tangent.x),
  )
  for (const item of doc.items) {
    const { host, transform } = item
    if (host.type !== 'wall' || host.wallId !== before.wall.id) continue
    const along =
      (transform.x - before.start.x) * before.tangent.x +
      (transform.y - before.start.y) * before.tangent.y +
      delta
    const normal =
      sideOf(before, transform) +
      ((after.wall.thickness - before.wall.thickness) / 2) * (host.side === 'front' ? 1 : -1)
    transform.x = quantize(after.start.x + along * after.tangent.x + normal * after.frontNormal.x)
    transform.y = quantize(after.start.y + along * after.tangent.y + normal * after.frontNormal.y)
    transform.rotationDeg = normalizeAngleDeg(transform.rotationDeg + rotation)
    syncSurfaceChildren(doc, item)
  }
}

// Shared by the transient 2D preview and the engine. Never mutate the published document.
export function previewWallEdit(doc: SceneDocument, input: ModifyWallInput): SceneDocument {
  const original = getWallGeometry(doc, input.wallId)
  if (!original) throw new Error(`未找到墙体 ${input.wallId}`)
  const next = structuredClone(doc)
  const geom = getWallGeometry(next, input.wallId)
  if (!geom) throw new Error('墙体缺少端点')
  const { start, end, wall, frontNormal, tangent } = geom
  if (input.corner) {
    const target = [start, end].find((c) => c.id === input.corner?.id)
    if (!target) throw new Error('角点不属于该墙体')
    target.x = quantize(input.corner.x)
    target.y = quantize(input.corner.y)
  } else if (input.shiftCm !== undefined) {
    for (const c of [start, end]) {
      c.x = quantize(c.x + input.shiftCm * frontNormal.x)
      c.y = quantize(c.y + input.shiftCm * frontNormal.y)
    }
  } else if (input.lengthCm !== undefined) {
    end.x = quantize(start.x + tangent.x * input.lengthCm)
    end.y = quantize(start.y + tangent.y * input.lengthCm)
  }

  if (input.thickness !== undefined) wall.thickness = input.thickness
  if (input.height !== undefined) wall.height = input.height
  if (input.isStructural !== undefined) wall.isStructural = input.isStructural
  if (input.frontColor !== undefined) wall.frontSurface.color = input.frontColor
  if (input.backColor !== undefined) wall.backSurface.color = input.backColor
  const moved = [start, end].filter(
    (c) => dist(c, c.id === start.id ? original.start : original.end) > EPSILON,
  )
  if (
    moved.length === 0 &&
    wall.thickness === original.wall.thickness &&
    wall.height === original.wall.height
  ) {
    if (
      wall.isStructural === original.wall.isStructural &&
      wall.frontSurface.color === original.wall.frontSurface.color &&
      wall.backSurface.color === original.wall.backSurface.color
    )
      return doc
    return next
  }

  for (const c of moved) {
    if (next.floorplan.corners.some((other) => other.id !== c.id && dist(c, other) < 2)) {
      throw new Error('角点不能重合')
    }
  }
  const walls = next.floorplan.walls.map((w) => {
    const g = getWallGeometry(next, w.id)
    if (!g) throw new Error('墙体端点不能重合')
    return g
  })
  for (const g of walls) {
    if (g.wall !== wall && !moved.includes(g.start) && !moved.includes(g.end)) continue
    if (g.length < 10 - EPSILON) throw new Error('墙体长度至少需要 10 cm')
    for (const other of walls) if (other !== g) checkIntersections(g, other)
    const prior = getWallGeometry(doc, g.wall.id)
    if (prior && (moved.length || prior.wall.thickness !== g.wall.thickness)) {
      moveAttachments(next, prior, g)
    }
  }
  // A large pointer jump must not turn a room inside out or collapse it below the face threshold.
  for (const room of next.floorplan.rooms) {
    if (polygonSignedArea(getRoomPolygon(next, room)) <= 5000)
      throw new Error('移动后房间过小或翻转')
  }
  return reconcileWallChange(next)
}
