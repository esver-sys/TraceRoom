import type { SceneDocument } from '@traceroom/schema'
import { getWallGeometry } from '../floorplan/topology/queries.js'
import { computeWallJoints } from '../floorplan/wall-joints.js'
import {
  EPSILON,
  type Vec2,
  dist,
  getOrientedBoxCorners,
  pointToSegmentDistance,
  quantize,
  radToDeg,
} from '../geometry/math.js'
import { getWallFaceSegments } from '../placement/placement-geometry.js'

export interface MeasureSnapResult {
  point: Vec2
  snapKind: 'point' | 'edge' | 'angle' | 'none'
  snapped: boolean
}

function intersectRayWithSegment(
  origin: Vec2,
  dir: Vec2,
  a: Vec2,
  b: Vec2,
): { point: Vec2; rayT: number } | null {
  const sx = b.x - a.x
  const sy = b.y - a.y
  const denom = dir.x * sy - dir.y * sx
  if (Math.abs(denom) < EPSILON) return null
  const qpx = a.x - origin.x
  const qpy = a.y - origin.y
  const rayT = (qpx * sy - qpy * sx) / denom
  const segU = (qpx * dir.y - qpy * dir.x) / denom
  if (rayT < 0 || segU < -EPSILON || segU > 1 + EPSILON) return null
  return {
    point: { x: origin.x + dir.x * rayT, y: origin.y + dir.y * rayT },
    rayT,
  }
}

export function snapMeasurePoint(
  doc: SceneDocument,
  raw: Vec2,
  anchor: Vec2 | null,
  freeAngle: boolean,
  snapRadiusCm = 12,
): MeasureSnapResult {
  const snapPoints: Vec2[] = []
  const snapEdges: Array<{ a: Vec2; b: Vec2 }> = []

  for (const c of doc.floorplan.corners) {
    snapPoints.push({ x: c.x, y: c.y })
  }
  const { cornerJoints } = computeWallJoints(doc)
  for (const joint of cornerJoints) {
    for (const v of joint.polygon) {
      snapPoints.push({ x: v.x, y: v.y })
    }
  }
  for (const wall of doc.floorplan.walls) {
    const geom = getWallGeometry(doc, wall.id)
    if (!geom) continue
    for (const face of getWallFaceSegments(geom)) {
      snapPoints.push(face.a, face.b)
      snapEdges.push({ a: face.a, b: face.b })
    }
    snapEdges.push({ a: geom.start, b: geom.end })
  }
  for (const op of doc.openings) {
    const geom = getWallGeometry(doc, op.wallId)
    if (!geom) continue
    const halfT = geom.wall.thickness / 2
    for (const along of [op.offsetCm - op.width / 2, op.offsetCm + op.width / 2]) {
      for (const normal of [geom.frontNormal, geom.backNormal]) {
        snapPoints.push({
          x: geom.start.x + geom.tangent.x * along + normal.x * halfT,
          y: geom.start.y + geom.tangent.y * along + normal.y * halfT,
        })
      }
    }
  }
  for (const item of doc.items) {
    if (item.placementType === 'floor_mat') continue
    const corners = getOrientedBoxCorners(
      item.transform,
      item.dimensions.width,
      item.dimensions.depth,
      item.transform.rotationDeg,
    )
    for (let i = 0; i < 4; i++) {
      const a = corners[i]
      const b = corners[(i + 1) % 4]
      if (!a || !b) continue
      snapPoints.push(a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      snapEdges.push({ a, b })
    }
  }

  // 1. Point snap (highest priority)
  let bestPt: { point: Vec2; d: number } | null = null
  for (const pt of snapPoints) {
    const d = dist(raw, pt)
    if (d <= snapRadiusCm && (!bestPt || d < bestPt.d)) {
      bestPt = { point: { x: quantize(pt.x, 0.1), y: quantize(pt.y, 0.1) }, d }
    }
  }
  if (bestPt) {
    return { point: bestPt.point, snapKind: 'point', snapped: true }
  }

  // 2. Orthogonal/45deg constrained ray-to-edge snap when measuring from an anchor
  if (anchor && !freeAngle) {
    const dx = raw.x - anchor.x
    const dy = raw.y - anchor.y
    const rawLen = Math.hypot(dx, dy)
    if (rawLen >= 5) {
      const theta = Math.atan2(dy, dx)
      const snap45 = Math.PI / 4
      const k = Math.round(theta / snap45)
      const target = k * snap45
      const diffDeg = Math.abs(radToDeg(theta - target))
      const axis = ((k % 4) + 4) % 4
      const allowAngle = axis === 0 || axis === 2 ? diffDeg <= 10 : diffDeg <= 7
      if (allowAngle) {
        const dir = { x: Math.cos(target), y: Math.sin(target) }
        const projectedLen = dx * dir.x + dy * dir.y
        const anglePoint: Vec2 = {
          x: quantize(anchor.x + dir.x * projectedLen, 0.5),
          y: quantize(anchor.y + dir.y * projectedLen, 0.5),
        }
        let bestRayHit: { point: Vec2; d: number } | null = null
        for (const edge of snapEdges) {
          const hit = intersectRayWithSegment(anchor, dir, edge.a, edge.b)
          if (!hit) continue
          const d = dist(hit.point, anglePoint)
          if (d <= snapRadiusCm && (!bestRayHit || d < bestRayHit.d)) {
            bestRayHit = {
              point: { x: quantize(hit.point.x, 0.1), y: quantize(hit.point.y, 0.1) },
              d,
            }
          }
        }
        if (bestRayHit) {
          return { point: bestRayHit.point, snapKind: 'edge', snapped: true }
        }
        return { point: anglePoint, snapKind: 'angle', snapped: true }
      }
    }
  }

  // 3. Nearest edge footpoint snap
  let bestEdge: { point: Vec2; d: number } | null = null
  const edgeTol = snapRadiusCm * 0.85
  for (const edge of snapEdges) {
    const hit = pointToSegmentDistance(raw, edge.a, edge.b)
    if (hit.distance <= edgeTol && (!bestEdge || hit.distance < bestEdge.d)) {
      bestEdge = {
        point: { x: quantize(hit.closest.x, 0.1), y: quantize(hit.closest.y, 0.1) },
        d: hit.distance,
      }
    }
  }
  if (bestEdge) {
    return { point: bestEdge.point, snapKind: 'edge', snapped: true }
  }

  return {
    point: { x: quantize(raw.x, freeAngle ? 0.5 : 1), y: quantize(raw.y, freeAngle ? 0.5 : 1) },
    snapKind: 'none',
    snapped: false,
  }
}
