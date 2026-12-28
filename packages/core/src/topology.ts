import type { Corner, RoomMeta, SceneDocument, Wall, WallFreeSegment } from '@traceroom/schema'
import {
  EPSILON,
  type Vec2,
  dist,
  getOrientedBoxCorners,
  pointInPolygon,
  pointToSegmentDistance,
  polygonCentroid,
  polygonSignedArea,
  quantize,
} from './math.js'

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

// Insert one shared vertex for each crossing before splitting any wall.
// T junctions and collinear overlaps already have endpoints to cut at.
function insertCrossings(doc: SceneDocument, corners: Corner[], cornerMap: Map<string, Corner>) {
  const segments = doc.floorplan.walls.flatMap((w) => {
    const a = cornerMap.get(w.startId)
    const b = cornerMap.get(w.endId)
    return a && b ? [{ a, b, dx: b.x - a.x, dy: b.y - a.y }] : []
  })
  let serial = 1
  for (const [i, s] of segments.entries()) {
    for (let j = 0; j < i; j++) {
      const r = segments[j]
      if (!r || s.a === r.a || s.b === r.b || s.a === r.b || s.b === r.a) continue
      const det = s.dx * r.dy - s.dy * r.dx
      if (Math.abs(det) < EPSILON) continue
      const dx = r.a.x - s.a.x
      const dy = r.a.y - s.a.y
      const t = (dx * r.dy - dy * r.dx) / det
      const u = (dx * s.dy - dy * s.dx) / det
      if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue
      const p = { x: quantize(s.a.x + t * s.dx), y: quantize(s.a.y + t * s.dy) }
      // Use the existing split tolerance near a vertex and at multi-way junctions.
      if (corners.some((c) => dist(c, p) < 2)) continue
      while (cornerMap.has(`c${serial}`)) serial++
      const corner = { id: `c${serial++}`, ...p }
      corners.push(corner)
      cornerMap.set(corner.id, corner)
    }
  }
}

function splitWalls(doc: SceneDocument, corners: Corner[], cornerMap: Map<string, Corner>) {
  // 1. Split walls if another corner lies strictly on the interior of a wall (T-junction)
  const walls: Wall[] = []
  const seen = new Map<string, Wall>()
  const usedIds = new Set(doc.floorplan.walls.map((w) => w.id))
  let splitCounter = 1
  const nextSplitId = (id: string) => {
    let key: string
    do {
      key = `${id}_s${splitCounter++}`
    } while (usedIds.has(key))
    usedIds.add(key)
    return key
  }

  // Resolve against the original wall exactly once, even if it has several cuts.
  interface Piece {
    wall: Wall
    start: number
    end: number
    reversed: boolean
  }
  const replacements = new Map<string, Piece[]>()
  const wallMap = new Map<string, string[]>()
  for (const wall of doc.floorplan.walls) {
    const a = cornerMap.get(wall.startId)
    const b = cornerMap.get(wall.endId)
    if (!a || !b || dist(a, b) < 2) continue
    const length = dist(a, b)
    const hits: Array<{ id: string; along: number }> = []
    for (const c of corners) {
      if (c === a || c === b) continue
      const { distance, t } = pointToSegmentDistance(c, a, b)
      const along = t * length
      if (distance < 0.5 && along >= 2 && length - along >= 2) hits.push({ id: c.id, along })
    }
    hits.sort((u, v) => u.along - v.along)
    hits.push({ id: b.id, along: length })
    const pieces: Piece[] = []
    let hasOwnSegment = false
    let startId = a.id
    let start = 0
    for (const hit of hits) {
      if (hit.along - start < EPSILON) continue
      const endId = hit.id
      const key = [startId, endId].sort().join('|')
      let segment = seen.get(key)
      if (!segment) {
        segment =
          hits.length === 1
            ? wall
            : {
                ...wall,
                id: hasOwnSegment ? nextSplitId(wall.id) : wall.id,
                startId,
                endId,
                frontSurface: { ...wall.frontSurface },
                backSurface: { ...wall.backSurface },
              }
        hasOwnSegment = true
        seen.set(key, segment)
        walls.push(segment)
      } else if (isWallDivider(segment) && !isWallDivider(wall)) {
        // Solid wall overrides an overlapping virtual divider segment.
        segment.kind = 'wall'
        segment.thickness = wall.thickness
        segment.height = wall.height
        segment.isStructural = wall.isStructural
        segment.frontSurface = { ...wall.frontSurface }
        segment.backSurface = { ...wall.backSurface }
      }
      pieces.push({ wall: segment, start, end: hit.along, reversed: segment.startId !== startId })
      startId = endId
      start = hit.along
    }
    wallMap.set(
      wall.id,
      pieces.map((p) => p.wall.id),
    )
    if (pieces.length > 1 || pieces[0]?.wall.id !== wall.id) replacements.set(wall.id, pieces)
  }

  const openings = doc.openings.map((op) => {
    const pieces = replacements.get(op.wallId)
    if (!pieces) return op
    const piece = pieces.find(
      (p) =>
        op.offsetCm - op.width / 2 >= p.start - EPSILON &&
        op.offsetCm + op.width / 2 <= p.end + EPSILON,
    )
    if (!piece) throw new Error(`分割位置穿过门窗 ${op.id}，请先移动门窗`)
    const offsetCm = quantize(
      piece.reversed ? piece.end - op.offsetCm : op.offsetCm - piece.start,
      0.5,
    )
    const result = { ...op, wallId: piece.wall.id, offsetCm }
    // A coincident segment may already exist in the opposite direction.
    if (piece.reversed && (op.catalogId === 'door_single' || op.catalogId === 'door_double')) {
      result.swing = {
        side: op.swing?.side === 'back' ? 'front' : 'back',
        hinge:
          op.catalogId === 'door_single'
            ? op.swing?.hinge === 'end'
              ? 'start'
              : 'end'
            : (op.swing?.hinge ?? 'start'),
      }
    }
    return result
  })

  const items = doc.items.map((item) => {
    const { host } = item
    if (host.type === 'wall') {
      const pieces = replacements.get(host.wallId)
      if (!pieces) return item
      const old = getWallGeometry(doc, host.wallId)
      if (!old) return item
      const along = pointToSegmentDistance(item.transform, old.start, old.end).t * old.length
      const piece = pieces.find((p) => along <= p.end + EPSILON)
      if (piece)
        return {
          ...item,
          host: {
            ...host,
            wallId: piece.wall.id,
            side: piece.reversed
              ? host.side === 'front'
                ? ('back' as const)
                : ('front' as const)
              : host.side,
          },
        }
    } else if (host.type === 'corner') {
      const piece = replacements
        .get(host.primaryWallId)
        ?.find(({ wall }) => wall.startId === host.cornerId || wall.endId === host.cornerId)
      if (piece) return { ...item, host: { ...host, primaryWallId: piece.wall.id } }
    }
    return item
  })

  return { walls, openings, items, wallMap }
}

/**
 * Clean up topology (split T and X junctions, deduplicate walls) and detect all minimal closed room cycles.
 * Also returns the ordered map from each input wall ID to its resulting segment IDs.
 */
export function reconcileFloorplan(doc: SceneDocument): {
  doc: SceneDocument
  wallMap: Map<string, string[]>
} {
  const corners = doc.floorplan.corners.map((c) => ({
    ...c,
    x: quantize(c.x, 0.1),
    y: quantize(c.y, 0.1),
  }))
  const cornerMap = new Map(corners.map((c) => [c.id, c]))

  insertCrossings(doc, corners, cornerMap)
  const { walls, openings, items, wallMap } = splitWalls(doc, corners, cornerMap)
  const usedCornerIds = new Set<string>()
  for (const w of walls) {
    usedCornerIds.add(w.startId)
    usedCornerIds.add(w.endId)
  }
  const activeCorners = corners.filter((c) => usedCornerIds.has(c.id))

  // 2. Build planar half-edge adjacency sorted CCW by angle
  interface HalfEdgeKey {
    from: string
    to: string
    angle: number
  }
  const outgoing = new Map<string, HalfEdgeKey[]>()
  for (const w of walls) {
    const a = cornerMap.get(w.startId)
    const b = cornerMap.get(w.endId)
    if (!a || !b) continue
    const e1: HalfEdgeKey = { from: a.id, to: b.id, angle: Math.atan2(b.y - a.y, b.x - a.x) }
    const e2: HalfEdgeKey = { from: b.id, to: a.id, angle: Math.atan2(a.y - b.y, a.x - b.x) }
    const l1 = outgoing.get(a.id) ?? []
    l1.push(e1)
    outgoing.set(a.id, l1)
    const l2 = outgoing.get(b.id) ?? []
    l2.push(e2)
    outgoing.set(b.id, l2)
  }
  for (const list of outgoing.values()) {
    list.sort((u, v) => u.angle - v.angle)
  }

  // An unfinished partition cannot bound a face. Remove its dangling edges
  // from the walk only, so drawing a single T does not erase a closed room.
  const leaves = [...outgoing.keys()].filter((id) => outgoing.get(id)?.length === 1)
  for (const id of leaves) {
    const other = outgoing.get(id)?.[0]?.to
    if (!other) continue
    outgoing.delete(id)
    const remaining = outgoing.get(other)?.filter((edge) => edge.to !== id) ?? []
    outgoing.set(other, remaining)
    if (remaining.length === 1) leaves.push(other)
  }

  // 3. Trace minimal faces by always taking the next clockwise-most turn at each vertex
  const visited = new Set<string>()
  const rawCycles: string[][] = []

  for (const [from, list] of outgoing.entries()) {
    for (const startEdge of list) {
      const startKey = `${from}->${startEdge.to}`
      if (visited.has(startKey)) continue

      const cycle: string[] = []
      let currFrom = startEdge.from
      let currTo = startEdge.to
      let guard = 0
      let closed = false

      while (guard++ < 256) {
        const key = `${currFrom}->${currTo}`
        if (visited.has(key)) break
        visited.add(key)
        cycle.push(currFrom)

        const nextList = outgoing.get(currTo)
        if (!nextList || nextList.length < 2) break
        const revIdx = nextList.findIndex((e) => e.to === currFrom)
        if (revIdx === -1) break
        // Next half-edge turning maximally left (in +Y down screen space, index - 1 yields positive-area inner faces)
        const nextEdge = nextList[(revIdx - 1 + nextList.length) % nextList.length]
        if (!nextEdge) break
        currFrom = nextEdge.from
        currTo = nextEdge.to
        if (currFrom === startEdge.from && currTo === startEdge.to) {
          closed = true
          break
        }
      }

      if (closed && cycle.length >= 3) {
        const pts = cycle.map((id) => cornerMap.get(id)).filter((c): c is Corner => c !== undefined)
        const signedArea = polygonSignedArea(pts)
        // Positive signed area in (+X right, +Y down) means clockwise interior face; discard outer infinite boundary (negative area) and tiny slivers
        if (signedArea > 5000) {
          rawCycles.push(cycle)
        }
      }
    }
  }

  // Canonicalize cycles to prevent duplicate representations
  const canonicalCycleKey = (cycle: string[]): string => {
    const sorted = [...cycle].sort()
    return sorted.join(',')
  }
  const uniqueCycles: string[][] = []
  const seenCycleKeys = new Set<string>()
  for (const c of rawCycles) {
    const k = canonicalCycleKey(c)
    if (!seenCycleKeys.has(k)) {
      seenCycleKeys.add(k)
      uniqueCycles.push(c)
    }
  }

  // 4. Match detected rooms against existing RoomMeta to preserve user names, roles, and colors
  const remainingPrior = [...doc.floorplan.rooms]
  const nextRooms: RoomMeta[] = []
  let nextIdx = 1

  for (const cycle of uniqueCycles) {
    const pts = cycle.map((id) => cornerMap.get(id)).filter((c): c is Corner => c !== undefined)
    const centroid = polygonCentroid(pts)
    const key = canonicalCycleKey(cycle)

    let matchIdx = remainingPrior.findIndex((r) => canonicalCycleKey(r.cornerIds) === key)
    if (matchIdx === -1) {
      matchIdx = remainingPrior.findIndex((r) => {
        const oldPts = r.cornerIds
          .map((id) => cornerMap.get(id))
          .filter((c): c is Corner => c !== undefined)
        return oldPts.length >= 3 && pointInPolygon(centroid, oldPts, 1)
      })
    }

    if (matchIdx !== -1) {
      const prior = remainingPrior.splice(matchIdx, 1)[0]
      if (prior) {
        nextRooms.push({
          ...prior,
          cornerIds: cycle,
        })
        continue
      }
    }

    while (
      nextRooms.some((r) => r.id === `r${nextIdx}`) ||
      doc.floorplan.rooms.some((r) => r.id === `r${nextIdx}`)
    ) {
      nextIdx++
    }
    const id = `r${nextIdx++}`
    nextRooms.push({
      id,
      name: `房间 ${nextRooms.length + 1}`,
      role: 'other',
      cornerIds: cycle,
      floorColor: '#EFE7DA',
      floorPattern: 'wood_plank',
    })
  }

  return {
    doc: {
      ...doc,
      openings,
      items,
      floorplan: {
        corners: activeCorners,
        walls,
        rooms: nextRooms,
      },
    },
    wallMap,
  }
}

/**
 * Clean up topology (split T and X junctions, deduplicate walls) and detect all minimal closed room cycles.
 * Preserves existing RoomMeta names/roles/colors whenever a detected polygon matches a prior room.
 */
export function detectRoomsAndReconcile(doc: SceneDocument): SceneDocument {
  return reconcileFloorplan(doc).doc
}

/**
 * Compute unoccupied contiguous wall intervals (in cm along wall start->end) for a room's wall.
 */
export function computeWallFreeSegments(
  doc: SceneDocument,
  roomId: string,
  wallId: string,
): WallFreeSegment[] {
  const geom = getWallGeometry(doc, wallId)
  if (!geom || isWallDivider(geom.wall)) return []

  const margin = geom.wall.thickness / 2
  const usableStart = margin
  const usableEnd = Math.max(margin, geom.length - margin)
  if (usableEnd - usableStart <= 1) return []

  const occupied: Array<[number, number]> = []

  // Subtract openings on this wall
  for (const op of doc.openings) {
    if (op.wallId !== wallId) continue
    occupied.push([op.offsetCm - op.width / 2, op.offsetCm + op.width / 2])
  }

  // Subtract floor / wall_floor / corner items in this room whose footprint lies within 30cm of this wall
  for (const item of doc.items) {
    if (item.roomId !== roomId) continue
    if (item.placementType === 'floor_mat' || item.placementType === 'surface') continue
    if (item.placementType === 'wall_mounted' && item.transform.z > 130) continue

    const corners = getOrientedBoxCorners(
      { x: item.transform.x, y: item.transform.y },
      item.dimensions.width,
      item.dimensions.depth,
      item.transform.rotationDeg,
    )
    let minDist = Number.POSITIVE_INFINITY
    let minProj = Number.POSITIVE_INFINITY
    let maxProj = Number.NEGATIVE_INFINITY

    for (const c of corners) {
      const d = pointToSegmentDistance(c, geom.start, geom.end).distance
      if (d < minDist) minDist = d
      const proj = (c.x - geom.start.x) * geom.tangent.x + (c.y - geom.start.y) * geom.tangent.y
      if (proj < minProj) minProj = proj
      if (proj > maxProj) maxProj = proj
    }

    if (minDist <= geom.wall.thickness / 2 + 20) {
      occupied.push([minProj, maxProj])
    }
  }

  // Merge occupied intervals
  occupied.sort((a, b) => a[0] - b[0])
  const merged: Array<[number, number]> = []
  for (const interval of occupied) {
    const start = Math.max(usableStart, interval[0])
    const end = Math.min(usableEnd, interval[1])
    if (end <= start) continue
    const last = merged[merged.length - 1]
    if (last && start <= last[1] + 0.5) {
      last[1] = Math.max(last[1], end)
    } else {
      merged.push([start, end])
    }
  }

  // Complement intervals within [usableStart, usableEnd]
  const free: WallFreeSegment[] = []
  let cursor = usableStart
  for (const [s, e] of merged) {
    if (s - cursor >= 10) {
      free.push({
        startCm: quantize(cursor, 0.5),
        endCm: quantize(s, 0.5),
        lengthCm: quantize(s - cursor, 0.5),
      })
    }
    cursor = Math.max(cursor, e)
  }
  if (usableEnd - cursor >= 10) {
    free.push({
      startCm: quantize(cursor, 0.5),
      endCm: quantize(usableEnd, 0.5),
      lengthCm: quantize(usableEnd - cursor, 0.5),
    })
  }
  return free
}

export interface WallTrimSpan {
  wallId: string
  trimStart: number
  trimEnd: number
  hasStartJoint: boolean
  hasEndJoint: boolean
}

export interface CornerJointEdge {
  a: Vec2
  b: Vec2
  /** Wall ID if this edge is an interior butt-seam against a wall; undefined if exposed exterior face */
  attachedWallId?: string | undefined
}

export interface CornerJoint {
  cornerId: string
  polygon: Vec2[]
  edges: CornerJointEdge[]
  incidentWallIds: string[]
  height: number
  isStructural: boolean
  color: string
}

export interface WallJointSolution {
  wallTrims: Map<string, WallTrimSpan>
  cornerJoints: CornerJoint[]
}

function intersectLines2D(p1: Vec2, d1: Vec2, p2: Vec2, d2: Vec2): Vec2 | null {
  const cross = d1.x * d2.y - d1.y * d2.x
  if (Math.abs(cross) < 1e-4) return null
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const t = (dx * d2.y - dy * d2.x) / cross
  return { x: p1.x + t * d1.x, y: p1.y + t * d1.y }
}

/**
 * Computes mathematically watertight, non-overlapping wall end trims and exact corner joint
 * core polygons for all L-corners, T-junctions, X-junctions, and arbitrary angles.
 */
export function computeWallJoints(doc: SceneDocument): WallJointSolution {
  const cornerMap = getCornerMap(doc)
  const wallTrims = new Map<string, WallTrimSpan>()
  for (const w of doc.floorplan.walls) {
    wallTrims.set(w.id, {
      wallId: w.id,
      trimStart: 0,
      trimEnd: 0,
      hasStartJoint: false,
      hasEndJoint: false,
    })
  }

  interface IncidentWall {
    wall: Wall
    isStart: boolean
    dir: Vec2
    angle: number
    halfT: number
    /** Normal rotating toward increasing angle (+X -> +Y) */
    nPlus: Vec2
    /** Normal rotating toward decreasing angle */
    nMinus: Vec2
  }

  const cornerJoints: CornerJoint[] = []

  for (const corner of doc.floorplan.corners) {
    const incident: IncidentWall[] = []
    for (const wall of doc.floorplan.walls) {
      if (isWallDivider(wall)) continue
      if (wall.startId !== corner.id && wall.endId !== corner.id) continue
      const otherId = wall.startId === corner.id ? wall.endId : wall.startId
      const other = cornerMap.get(otherId)
      if (!other) continue
      const len = dist(corner, other)
      if (len < EPSILON) continue
      const ux = (other.x - corner.x) / len
      const uy = (other.y - corner.y) / len
      incident.push({
        wall,
        isStart: wall.startId === corner.id,
        dir: { x: ux, y: uy },
        angle: Math.atan2(uy, ux),
        halfT: wall.thickness / 2,
        nPlus: { x: -uy, y: ux },
        nMinus: { x: uy, y: -ux },
      })
    }

    if (incident.length < 2) continue
    incident.sort((a, b) => a.angle - b.angle)
    const k = incident.length

    // 1. Compute exact sector junction points between wall i (nPlus side) and wall (i+1)%k (nMinus side).
    //    - Concave/interior sectors (< 180°): always use true inner intersection so both walls trim cleanly.
    //    - Collinear sectors (~180°): join directly (or step cleanly when wall thicknesses differ).
    //    - Convex/exterior reflex sectors (> 180°): use exact miter up to miterLimit, then symmetric bevel
    //      perpendicular to the outer bisector so acute corners never fold or self-intersect.
    interface SectorJunction {
      points: Vec2[]
      isInterior: boolean
      projCurr: number
      projNext: number
    }
    const sectors: SectorJunction[] = []
    for (let i = 0; i < k; i++) {
      const curr = incident[i]
      const next = incident[(i + 1) % k]
      if (!curr || !next) continue

      const pA: Vec2 = {
        x: corner.x + curr.nPlus.x * curr.halfT,
        y: corner.y + curr.nPlus.y * curr.halfT,
      }
      const pB: Vec2 = {
        x: corner.x + next.nMinus.x * next.halfT,
        y: corner.y + next.nMinus.y * next.halfT,
      }

      let sectorAngle = next.angle - curr.angle
      if (sectorAngle <= EPSILON) sectorAngle += Math.PI * 2
      const maxH = Math.max(curr.halfT, next.halfT)

      if (Math.abs(sectorAngle - Math.PI) < 1e-3) {
        const pts = dist(pA, pB) > 0.2 ? [pA, pB] : [pA]
        sectors.push({ points: pts, isInterior: false, projCurr: 0, projNext: 0 })
        continue
      }

      const hit = intersectLines2D(pA, curr.dir, pB, next.dir)
      if (sectorAngle < Math.PI) {
        if (hit) {
          const projCurr = (hit.x - corner.x) * curr.dir.x + (hit.y - corner.y) * curr.dir.y
          const projNext = (hit.x - corner.x) * next.dir.x + (hit.y - corner.y) * next.dir.y
          sectors.push({ points: [hit], isInterior: true, projCurr, projNext })
        } else {
          const pts = dist(pA, pB) > 0.2 ? [pA, pB] : [pA]
          sectors.push({ points: pts, isInterior: true, projCurr: 0, projNext: 0 })
        }
        continue
      }

      // Reflex / exterior sector (> 180°): outer corner of an acute or obtuse turn.
      const miterLimit = maxH * 6
      if (hit) {
        const hitDist = dist(corner, hit)
        if (hitDist <= miterLimit) {
          const projCurr = (hit.x - corner.x) * curr.dir.x + (hit.y - corner.y) * curr.dir.y
          const projNext = (hit.x - corner.x) * next.dir.x + (hit.y - corner.y) * next.dir.y
          sectors.push({ points: [hit], isInterior: false, projCurr, projNext })
        } else {
          // Symmetric bevel: cut perpendicular to the corner->hit outer bisector at miterLimit.
          const bx = (hit.x - corner.x) / hitDist
          const by = (hit.y - corner.y) / hitDist
          const cutOrigin: Vec2 = {
            x: corner.x + bx * miterLimit,
            y: corner.y + by * miterLimit,
          }
          const cutDir: Vec2 = { x: -by, y: bx }
          const bevA = intersectLines2D(pA, curr.dir, cutOrigin, cutDir)
          const bevB = intersectLines2D(pB, next.dir, cutOrigin, cutDir)
          const pts: Vec2[] = []
          if (bevA) pts.push(bevA)
          if (bevB && (!bevA || dist(bevA, bevB) > 0.2)) pts.push(bevB)
          if (pts.length === 0) pts.push(pA, pB)
          const projCurr = Math.max(
            ...pts.map((p) => (p.x - corner.x) * curr.dir.x + (p.y - corner.y) * curr.dir.y),
          )
          const projNext = Math.max(
            ...pts.map((p) => (p.x - corner.x) * next.dir.x + (p.y - corner.y) * next.dir.y),
          )
          sectors.push({ points: pts, isInterior: false, projCurr, projNext })
        }
      } else {
        const pts = dist(pA, pB) > 0.2 ? [pA, pB] : [pA]
        sectors.push({ points: pts, isInterior: false, projCurr: 0, projNext: 0 })
      }
    }

    // 2. Compute exact trim distance for each incident wall so it stops cleanly outside the corner core
    const trims: number[] = []
    for (let i = 0; i < k; i++) {
      const curr = incident[i]
      const secPlus = sectors[i]
      const secMinus = sectors[(i - 1 + k) % k]
      if (!curr || !secPlus || !secMinus) {
        trims.push(0)
        continue
      }
      const other = cornerMap.get(curr.isStart ? curr.wall.endId : curr.wall.startId)
      const wallLen = other ? dist(corner, other) : 0
      const rawTrim = Math.max(0, secPlus.projCurr, secMinus.projNext)
      const clampedTrim = Math.min(rawTrim, Math.max(0, wallLen / 2 - 2))
      trims.push(clampedTrim)

      const span = wallTrims.get(curr.wall.id)
      if (span) {
        if (curr.isStart) {
          span.trimStart = clampedTrim
          span.hasStartJoint = true
        } else {
          span.trimEnd = clampedTrim
          span.hasEndJoint = true
        }
      }
    }

    // 3. Build corner core polygon + track attached wall seams vs exposed exterior edges
    const rawEdges: CornerJointEdge[] = []
    const polyVerts: Vec2[] = []

    const pushVert = (p: Vec2) => {
      const prev = polyVerts[polyVerts.length - 1]
      if (!prev || dist(prev, p) > 0.2) {
        polyVerts.push(p)
      }
    }

    for (let i = 0; i < k; i++) {
      const curr = incident[i]
      const next = incident[(i + 1) % k]
      const trimCurr = trims[i] ?? 0
      const trimNext = trims[(i + 1) % k] ?? 0
      const sector = sectors[i]
      if (!curr || !next || !sector) continue

      const tMinus: Vec2 = {
        x: corner.x + curr.dir.x * trimCurr + curr.nMinus.x * curr.halfT,
        y: corner.y + curr.dir.y * trimCurr + curr.nMinus.y * curr.halfT,
      }
      const tPlus: Vec2 = {
        x: corner.x + curr.dir.x * trimCurr + curr.nPlus.x * curr.halfT,
        y: corner.y + curr.dir.y * trimCurr + curr.nPlus.y * curr.halfT,
      }
      const nextMinus: Vec2 = {
        x: corner.x + next.dir.x * trimNext + next.nMinus.x * next.halfT,
        y: corner.y + next.dir.y * trimNext + next.nMinus.y * next.halfT,
      }

      pushVert(tMinus)
      pushVert(tPlus)
      if (dist(tMinus, tPlus) > 0.2) {
        rawEdges.push({ a: tMinus, b: tPlus, attachedWallId: curr.wall.id })
      }

      // Skip interior miter point if extreme acuteness caused either wall trim to clamp before it
      const useSectorPoints =
        !sector.isInterior ||
        (sector.projCurr <= trimCurr + 0.5 && sector.projNext <= trimNext + 0.5)

      let prevPt = tPlus
      if (useSectorPoints) {
        for (const pt of sector.points) {
          if (dist(prevPt, pt) > 0.2) {
            pushVert(pt)
            rawEdges.push({ a: prevPt, b: pt })
            prevPt = pt
          }
        }
      }
      if (dist(prevPt, nextMinus) > 0.2) {
        rawEdges.push({ a: prevPt, b: nextMinus })
      }
    }

    if (polyVerts.length >= 2) {
      const first = polyVerts[0]
      const last = polyVerts[polyVerts.length - 1]
      if (first && last && dist(first, last) <= 0.2) {
        polyVerts.pop()
      }
    }

    const area = Math.abs(polygonSignedArea(polyVerts))
    if (polyVerts.length >= 3 && area > 4) {
      const maxH = Math.max(...incident.map((inc) => inc.wall.height))
      const isStructural = incident.some((inc) => inc.wall.isStructural)
      const firstWall = incident[0]?.wall
      cornerJoints.push({
        cornerId: corner.id,
        polygon: polyVerts,
        edges: rawEdges,
        incidentWallIds: incident.map((inc) => inc.wall.id),
        height: maxH,
        isStructural,
        color: firstWall?.frontSurface.color ?? '#F5F2EB',
      })
    }
  }

  return { wallTrims, cornerJoints }
}
