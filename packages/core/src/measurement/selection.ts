import type {
  ModifyItemInput,
  ModifyWallGroupInput,
  ModifyWallInput,
  RoomMeta,
  SceneDocument,
  SceneItem,
} from '@traceroom/schema'
import {
  type WallGeometry,
  classifyWallDirection,
  findRoomContainingPoint,
  getRoomPolygon,
  getRoomWalls,
  getWallGeometry,
  getWallRoomSide,
  isWallDivider,
} from '../floorplan/topology/queries.js'
import { getCollinearChainGeometry } from '../floorplan/wall-chains.js'
import { previewWallGroupEdit } from '../floorplan/walls.js'
import {
  EPSILON,
  type Vec2,
  convexPolygonsOverlap,
  degToRad,
  dist,
  getOrientedBoxCorners,
  pointInPolygon,
  pointToSegmentDistance,
  quantize,
  radToDeg,
} from '../geometry/math.js'

function dot(a: Vec2, b: Vec2) {
  return a.x * b.x + a.y * b.y
}
export function includedAngleDeg(u: Vec2, v: Vec2) {
  return quantize(radToDeg(Math.atan2(Math.abs(u.x * v.y - u.y * v.x), dot(u, v))))
}

function offset(p: Vec2, axis: Vec2, amount: number) {
  return { x: p.x + axis.x * amount, y: p.y + axis.y * amount }
}
function project(p: Vec2, origin: Vec2, axis: Vec2) {
  return (p.x - origin.x) * axis.x + (p.y - origin.y) * axis.y
}

function roomFaces(doc: SceneDocument, room: RoomMeta, includeDividers = true) {
  return getRoomWalls(doc, room).flatMap((wall) => {
    const divider = isWallDivider(wall)
    if (!includeDividers && divider) return []
    const side = getWallRoomSide(doc, wall.id, room.id)
    if (!side) return []
    const { geom, inwardNormal: n } = side
    const effectiveThickness = divider ? 0 : wall.thickness
    return [
      {
        wallId: wall.id,
        direction: classifyWallDirection(n.x, n.y),
        normal: n,
        thickness: effectiveThickness,
        tangent: geom.tangent,
        length: geom.length,
        a: offset(geom.start, n, effectiveThickness / 2),
        b: offset(geom.end, n, effectiveThickness / 2),
      },
    ]
  })
}
type Face = ReturnType<typeof roomFaces>[number]

export interface RoomRuler {
  normal: Vec2
  wallId: string
  direction: Face['direction']
  from: Vec2
  to: Vec2
  distanceCm: number
}

function ruler(face: Face, from: Vec2, to: Vec2): RoomRuler {
  return {
    normal: face.normal,
    wallId: face.wallId,
    direction: face.direction,
    from,
    to,
    distanceCm: quantize(dist(from, to)),
  }
}

// Clip each footprint edge to the finite wall span. A split wall may be
// closest at an endpoint, and a rotated edge may cross the face mid-span.
function footprintGap(box: ReturnType<typeof getOrientedBoxCorners>, face: Face): RoomRuler {
  let from = box[0]
  let to = face.a
  let best = Number.POSITIVE_INFINITY
  function consider(p: Vec2, q: Vec2, centered = false) {
    const gap = dist(p, q)
    if (gap < best - EPSILON || (centered && Math.abs(gap - best) < EPSILON)) {
      best = gap
      from = p
      to = q
    }
  }
  for (const end of [face.a, face.b])
    if (pointInPolygon(end, box, EPSILON)) return ruler(face, end, end)
  for (const [i, p] of box.entries()) {
    const q = box[(i + 1) % box.length]
    if (!q) continue
    const u = project(p, face.a, face.tangent)
    const du = project(q, p, face.tangent)
    const v = project(p, face.a, face.normal)
    const dv = project(q, p, face.normal)
    let lo = 0
    let hi = 1
    if (Math.abs(du) > EPSILON) {
      const t0 = -u / du
      const t1 = (face.length - u) / du
      lo = Math.max(0, Math.min(t0, t1))
      hi = Math.min(1, Math.max(t0, t1))
    } else if (u < 0 || u > face.length) continue
    if (lo > hi) continue
    // Prefer the middle of a parallel edge, away from corner handles.
    const t = Math.abs(dv) < EPSILON ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, -v / dv))
    const hit = offset(face.a, face.tangent, u + t * du)
    consider(offset(hit, face.normal, v + t * dv), hit, Math.abs(dv) < EPSILON)
  }
  for (const [i, p] of box.entries()) {
    const q = box[(i + 1) % box.length]
    if (q)
      for (const end of [face.a, face.b]) consider(pointToSegmentDistance(end, p, q).closest, end)
  }
  return ruler(face, from, to)
}

export function measureRoomClearances(
  doc: SceneDocument,
  item: Pick<SceneItem, 'transform' | 'dimensions'>,
) {
  // The persisted room ID still refers to the old room during a drag.
  const room = findRoomContainingPoint(doc, item.transform)
  if (!room) return undefined
  const box = getOrientedBoxCorners(
    item.transform,
    item.dimensions.width,
    item.dimensions.depth,
    item.transform.rotationDeg,
  )
  const rulers = roomFaces(doc, room, false).map((face) => footprintGap(box, face))
  return { roomId: room.id, roomName: room.name, rulers }
}

function oppositeGap(face: Face, other: Face, faces: Face[]): RoomRuler | undefined {
  if (dot(face.normal, other.normal) >= 0 || Math.abs(dot(face.normal, other.tangent)) > EPSILON)
    return
  const along = (p: Vec2) => project(p, face.a, face.tangent)
  const depth = (p: Vec2) => project(p, face.a, face.normal)
  const gap = depth(other.a)
  if (gap < -EPSILON) return
  const lo = Math.max(0, Math.min(along(other.a), along(other.b)))
  const hi = Math.min(face.length, Math.max(along(other.a), along(other.b)))
  if (hi - lo <= EPSILON) return

  // In a concave room an intervening edge can obscure part of the overlap.
  // Use the widest unobstructed interval for the dimension line.
  const cuts = [lo, hi]
  for (const f of faces)
    for (const p of [f.a, f.b]) {
      const x = along(p)
      if (x > lo && x < hi) cuts.push(x)
    }
  cuts.sort((a, b) => a - b)
  let width = EPSILON
  let mid = 0
  for (const [i, x] of cuts.entries()) {
    const next = cuts[i + 1]
    if (next === undefined || next - x <= width) continue
    const u = (x + next) / 2
    const blocked = faces.some((f) => {
      if (f === face || f === other) return false
      const a = along(f.a)
      const b = along(f.b)
      if ((a - u) * (b - u) >= 0) return false
      const d = depth(f.a) + ((depth(f.b) - depth(f.a)) * (u - a)) / (b - a)
      return d > EPSILON && d < gap - EPSILON
    })
    if (!blocked) {
      width = next - x
      mid = u
    }
  }
  if (!mid) return
  const from = offset(face.a, face.tangent, mid)
  return ruler(other, from, pointToSegmentDistance(from, other.a, other.b).closest)
}

export function measureWalls(doc: SceneDocument, ids: readonly string[]) {
  const selected = new Set(ids)
  const geoms = doc.floorplan.walls
    .map((w) => getWallGeometry(doc, w.id))
    .filter((g): g is WallGeometry => !!g)
  const rooms = doc.floorplan.rooms.map((room) => ({ room, faces: roomFaces(doc, room) }))
  const segments = geoms
    .filter((g) => selected.has(g.wall.id))
    .map((g) => {
      const wallId = g.wall.id
      const sides = rooms.flatMap(({ room, faces }) => {
        const face = faces.find((f) => f.wallId === wallId)
        if (!face) return []
        const opposite = faces
          .map((f) => oppositeGap(face, f, faces))
          .filter((r): r is RoomRuler => !!r)
        return [{ roomId: room.id, roomName: room.name, direction: face.direction, opposite }]
      })
      const angles = [g.start, g.end].flatMap((corner) => {
        const u = corner === g.start ? g.tangent : { x: -g.tangent.x, y: -g.tangent.y }
        return geoms.flatMap((other) => {
          if (other === g || (other.start !== corner && other.end !== corner)) return []
          if (selected.has(other.wall.id) && other.wall.id < wallId) return []
          const v =
            other.start === corner ? other.tangent : { x: -other.tangent.x, y: -other.tangent.y }
          const angleDeg = includedAngleDeg(u, v)
          const bisector = { x: u.x + v.x, y: u.y + v.y }
          return [
            {
              corner,
              end: corner === g.start ? 'A' : 'B',
              otherId: other.wall.id,
              angleDeg,
              bisector: angleDeg === 180 ? g.frontNormal : bisector,
            },
          ]
        })
      })
      return {
        wallId,
        lengthCm: quantize(g.length),
        heightCm: g.wall.height,
        mid: offset(g.start, g.tangent, g.length / 2),
        sides,
        angles,
      }
    })
  return segments
}

function checkDistance(value: number) {
  if (!Number.isFinite(value) || value < 0 || quantize(value) !== value)
    throw new Error('净距需为非负数，最多一位小数')
}

export function resolveItemGapEdit(
  doc: SceneDocument,
  itemId: string,
  wallId: string,
  value: number,
): ModifyItemInput {
  checkDistance(value)
  const item = doc.items.find((i) => i.id === itemId)
  if (!item) throw new Error('未找到所选家具')
  const room = findRoomContainingPoint(doc, item.transform)
  const faces = room ? roomFaces(doc, room, false) : []
  const face = faces.find((f) => f.wallId === wallId)
  if (!room || !face) throw new Error('家具所在房间已改变，请重新选择')
  const { width, depth } = item.dimensions
  const boxAt = (p: Vec2) => getOrientedBoxCorners(p, width, depth, item.transform.rotationDeg)
  const box = boxAt(item.transform)
  const gap = footprintGap(box, face)
  const distance = dist(gap.from, gap.to)
  // A finite segment can end short of the footprint. Move along the
  // measured shortest line. For contact/penetration use the inward normal.
  const axis =
    distance > EPSILON
      ? { x: (gap.from.x - gap.to.x) / distance, y: (gap.from.y - gap.to.y) / distance }
      : face.normal
  const current =
    distance > EPSILON ? distance : Math.min(...box.map((p) => project(p, face.a, face.normal)))
  const target = offset(item.transform, axis, value - current)
  const polygon = getRoomPolygon(doc, room)
  // Room polygons follow wall centerlines. Do not let an exact gap push
  // the opposite edge of the item through a wall's inner face.
  const solids = faces.map(({ a, b, normal, thickness }) => [
    a,
    b,
    offset(b, normal, -thickness),
    offset(a, normal, -thickness),
  ])
  // Round to the document grid and remeasure before committing a diagonal move.
  for (const step of [0, 0.1, -0.1]) {
    const x = quantize(target.x + step * axis.x)
    const y = quantize(target.y + step * axis.y)
    const moved = boxAt({ x, y })
    if (moved.some((p) => !pointInPolygon(p, polygon))) continue
    if (solids.some((s) => convexPolygonsOverlap(moved, s, 0.05 + EPSILON))) continue
    if (footprintGap(moved, face).distanceCm === value) return { itemId, x, y }
  }
  throw new Error('无法在当前房间内设置该净距')
}

export function resolveWallGapEdit(
  doc: SceneDocument,
  ids: readonly string[],
  wallId: string,
  oppositeId: string,
  value: number,
): ModifyWallGroupInput {
  checkDistance(value)
  const gap = measureWalls(doc, [wallId])[0]
    ?.sides.flatMap((s) => s.opposite)
    .find((r) => r.wallId === oppositeId)
  if (!gap) throw new Error('找不到对应的平行墙')
  const chain = getCollinearChainGeometry(doc, ids)
  const wallIds = chain?.wallIds ?? [wallId]
  const normal = chain?.frontNormal ?? getWallGeometry(doc, wallId)?.frontNormal
  if (!normal) throw new Error('未找到所选墙体')
  const shiftCm = (value - dist(gap.from, gap.to)) * dot(gap.normal, normal)
  const input = { wallIds, shiftCm }
  const next = previewWallGroupEdit(doc, input)
  const result = measureWalls(next, [wallId])[0]
    ?.sides.flatMap((s) => s.opposite)
    .find((r) => r.wallId === oppositeId)
  if (result?.distanceCm !== value) throw new Error('无法保持这两面墙的平行净距')
  return input
}

export function resolveWallAngleEdit(
  doc: SceneDocument,
  wallId: string,
  otherId: string,
  cornerId: string,
  value: number,
): ModifyWallInput {
  if (!Number.isFinite(value) || value <= 0 || value > 180 || quantize(value) !== value)
    throw new Error('夹角需大于 0° 且不超过 180°，最多一位小数')
  const wall = getWallGeometry(doc, wallId)
  const other = getWallGeometry(doc, otherId)
  const pivot = [wall?.start, wall?.end].find((c) => c?.id === cornerId)
  if (!wall || !other || !pivot || (pivot !== other.start && pivot !== other.end))
    throw new Error('这两段墙没有共用角点')
  const end = pivot === wall.start ? wall.end : wall.start
  const reference = pivot === other.start ? other.end : other.start
  // Keep the shared corner and the reference wall fixed, and stay on
  // the original side of the reference ray when rotating the free end.
  const a = Math.atan2(reference.y - pivot.y, reference.x - pivot.x)
  const b = Math.atan2(end.y - pivot.y, end.x - pivot.x)
  const theta = a + (Math.sin(b - a) < -EPSILON ? -1 : 1) * degToRad(value)
  const x = quantize(pivot.x + wall.length * Math.cos(theta))
  const y = quantize(pivot.y + wall.length * Math.sin(theta))
  const measured = includedAngleDeg(
    { x: x - pivot.x, y: y - pivot.y },
    { x: reference.x - pivot.x, y: reference.y - pivot.y },
  )
  if (measured !== value) throw new Error('当前墙长下无法精确设置该角度')
  return { wallId, corner: { id: end.id, x, y } }
}
