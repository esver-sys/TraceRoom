import type { Corner, RoomMeta, SceneDocument, Wall } from '@traceroom/schema'
import { EPSILON, type Vec2, dist, pointInPolygon, polygonCentroid } from '../../geometry/math.js'

export interface WallGeometry {
  wall: Wall
  start: Corner
  end: Corner
  length: number
  tangent: Vec2
  /** Front normal = rotate tangent 90deg clockwise in screen (+Y down) -> (-ty, tx) */
  frontNormal: Vec2
  backNormal: Vec2
}

export function isWallDivider(wall: Pick<Wall, 'kind'>): boolean {
  return wall.kind === 'divider'
}

export function classifyWallDirection(
  inwardX: number,
  inwardY: number,
): 'N' | 'S' | 'E' | 'W' | 'DIAGONAL' {
  // If inward normal points South (+Y), the wall sits on the North side of the room
  if (Math.abs(inwardY) >= 0.85) {
    return inwardY > 0 ? 'N' : 'S'
  }
  if (Math.abs(inwardX) >= 0.85) {
    return inwardX > 0 ? 'W' : 'E'
  }
  return 'DIAGONAL'
}

export function getCornerMap(doc: SceneDocument): Map<string, Corner> {
  return new Map(doc.floorplan.corners.map((c) => [c.id, c]))
}

export function getWallGeometry(doc: SceneDocument, wallId: string): WallGeometry | undefined {
  const wall = doc.floorplan.walls.find((w) => w.id === wallId)
  if (!wall) return undefined
  const cornerMap = getCornerMap(doc)
  const start = cornerMap.get(wall.startId)
  const end = cornerMap.get(wall.endId)
  if (!start || !end) return undefined
  const length = dist(start, end)
  if (length < EPSILON) return undefined
  const tx = (end.x - start.x) / length
  const ty = (end.y - start.y) / length
  return {
    wall,
    start,
    end,
    length,
    tangent: { x: tx, y: ty },
    frontNormal: { x: -ty, y: tx },
    backNormal: { x: ty, y: -tx },
  }
}

export function getRoomPolygon(doc: SceneDocument, room: RoomMeta): Vec2[] {
  const cornerMap = getCornerMap(doc)
  const pts: Vec2[] = []
  for (const id of room.cornerIds) {
    const c = cornerMap.get(id)
    if (c) pts.push({ x: c.x, y: c.y })
  }
  return pts
}

export function findRoomContainingPoint(doc: SceneDocument, p: Vec2): RoomMeta | undefined {
  for (const room of doc.floorplan.rooms) {
    const poly = getRoomPolygon(doc, room)
    if (pointInPolygon(p, poly, 2)) return room
  }
  return undefined
}

/**
 * Determine which side of a wall faces inside a given room, and return the unit inward normal.
 */
export function getWallRoomSide(
  doc: SceneDocument,
  wallId: string,
  roomId: string,
): { side: 'front' | 'back'; inwardNormal: Vec2; geom: WallGeometry } | undefined {
  const geom = getWallGeometry(doc, wallId)
  const room = doc.floorplan.rooms.find((r) => r.id === roomId)
  if (!geom || !room) return undefined
  const poly = getRoomPolygon(doc, room)
  const mid = {
    x: (geom.start.x + geom.end.x) / 2,
    y: (geom.start.y + geom.end.y) / 2,
  }
  const probeDist = Math.max(15, geom.wall.thickness / 2 + 10)
  const frontProbe = {
    x: mid.x + geom.frontNormal.x * probeDist,
    y: mid.y + geom.frontNormal.y * probeDist,
  }
  const backProbe = {
    x: mid.x + geom.backNormal.x * probeDist,
    y: mid.y + geom.backNormal.y * probeDist,
  }
  const frontIn = pointInPolygon(frontProbe, poly, 0.2)
  const backIn = pointInPolygon(backProbe, poly, 0.2)
  if (frontIn && !backIn) {
    return { side: 'front', inwardNormal: geom.frontNormal, geom }
  }
  if (backIn && !frontIn) {
    return { side: 'back', inwardNormal: geom.backNormal, geom }
  }
  // Fallback: compare distance to room centroid
  const centroid = polygonCentroid(poly)
  const df = dist(frontProbe, centroid)
  const db = dist(backProbe, centroid)
  return df <= db
    ? { side: 'front', inwardNormal: geom.frontNormal, geom }
    : { side: 'back', inwardNormal: geom.backNormal, geom }
}

/**
 * Find all wall IDs bounding a specific room.
 */
export function getRoomWalls(doc: SceneDocument, room: RoomMeta): Wall[] {
  const pairSet = new Set<string>()
  const ids = room.cornerIds
  for (let i = 0; i < ids.length; i++) {
    const a = ids[i]
    const b = ids[(i + 1) % ids.length]
    if (!a || !b) continue
    pairSet.add(`${a}|${b}`)
    pairSet.add(`${b}|${a}`)
  }
  return doc.floorplan.walls.filter((w) => pairSet.has(`${w.startId}|${w.endId}`))
}

/**
 * Checks whether a point lies inside a room or inside an adjacent open zone
 * connected strictly through virtual room dividers (kind === 'divider').
 */
export function isPointWithinOpenZone(
  doc: SceneDocument,
  room: RoomMeta,
  pt: Vec2,
  tol = 3.5,
): boolean {
  if (pointInPolygon(pt, getRoomPolygon(doc, room), tol)) return true
  const dividerIds = (r: RoomMeta) =>
    new Set(
      getRoomWalls(doc, r)
        .filter(isWallDivider)
        .map((w) => w.id),
    )
  const initialDividers = dividerIds(room)
  if (initialDividers.size === 0) return false

  const visited = new Set<string>([room.id])
  const queue: Array<{ room: RoomMeta; dividers: Set<string> }> = [
    { room, dividers: initialDividers },
  ]
  while (queue.length > 0) {
    const curr = queue.shift()
    if (!curr) break
    for (const candidate of doc.floorplan.rooms) {
      if (visited.has(candidate.id)) continue
      const candidateDividers = dividerIds(candidate)
      let sharesDivider = false
      for (const id of curr.dividers) {
        if (candidateDividers.has(id)) {
          sharesDivider = true
          break
        }
      }
      if (!sharesDivider) continue
      visited.add(candidate.id)
      if (pointInPolygon(pt, getRoomPolygon(doc, candidate), tol)) return true
      queue.push({ room: candidate, dividers: candidateDividers })
    }
  }
  return false
}

// Adjacent rooms can share both a divider and a solid wall. Clip each finite
// wall centreline to the inside of the CCW footprint, allowing boundary contact.
export function isFootprintWithinOpenZone(
  doc: SceneDocument,
  room: RoomMeta,
  footprint: readonly Vec2[],
  tol = 3.5,
): boolean {
  if (!footprint.every((p) => isPointWithinOpenZone(doc, room, p, tol))) return false
  const corners = getCornerMap(doc)
  for (const wall of doc.floorplan.walls) {
    if (isWallDivider(wall)) continue
    const start = corners.get(wall.startId)
    const end = corners.get(wall.endId)
    if (!start || !end) continue
    let enter = 0
    let exit = 1
    for (const [i, a] of footprint.entries()) {
      const b = footprint[(i + 1) % footprint.length]
      if (!b) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const inset = tol * Math.hypot(dx, dy)
      const from = dx * (start.y - a.y) - dy * (start.x - a.x) - inset
      const to = dx * (end.y - a.y) - dy * (end.x - a.x) - inset
      if (from <= EPSILON && to <= EPSILON) {
        exit = 0
        break
      }
      if (from <= EPSILON) enter = Math.max(enter, from / (from - to))
      if (to <= EPSILON) exit = Math.min(exit, from / (from - to))
    }
    if (exit > enter + EPSILON) return false
  }
  return true
}

export function sideOf(g: WallGeometry, p: Vec2) {
  return (p.x - g.start.x) * g.frontNormal.x + (p.y - g.start.y) * g.frontNormal.y
}
