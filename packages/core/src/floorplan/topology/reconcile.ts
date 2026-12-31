import type { Corner, RoomMeta, SceneDocument, Wall } from '@traceroom/schema'
import {
  EPSILON,
  dist,
  pointInPolygon,
  pointToSegmentDistance,
  polygonCentroid,
  polygonSignedArea,
  quantize,
} from '../../geometry/math.js'
import { isWallDivider } from './queries.js'
import { getWallGeometry } from './queries.js'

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
