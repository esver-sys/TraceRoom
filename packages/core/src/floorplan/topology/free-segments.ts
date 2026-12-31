import type { SceneDocument, WallFreeSegment } from '@traceroom/schema'
import { getOrientedBoxCorners, pointToSegmentDistance, quantize } from '../../geometry/math.js'
import { isWallDivider } from './queries.js'
import { getWallGeometry } from './queries.js'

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
