import type { SceneDocument } from '@traceroom/schema'
import { getWallGeometry, isWallDivider } from '../floorplan/topology/queries.js'
import {
  EPSILON,
  type Vec2,
  getOrientedBoxCorners,
  localToWorld2D,
  quantize,
} from '../geometry/math.js'
import type { ClearanceRuler } from './draft.js'
import type { ItemPlacementDraft } from './draft.js'
import { zRangesOverlap } from './placement-geometry.js'
import { getWallFaceSegments } from './placement-geometry.js'

interface ObstacleSegment {
  a: Vec2
  b: Vec2
  kind: 'wall' | 'item' | 'surface_edge'
}

/**
 * Clips a 2D segment in local band coordinates (u along edge, v outward from edge)
 * to u in [-bandHalf, +bandHalf] and returns the minimum positive clearance v and anchor u.
 */
function findBandClearance(
  a: Vec2,
  b: Vec2,
  center: Vec2,
  tangent: Vec2,
  normal: Vec2,
  bandHalf: number,
  edgeOffset: number,
): { distance: number; anchorU: number } | null {
  const u1 = (a.x - center.x) * tangent.x + (a.y - center.y) * tangent.y
  const v1 = (a.x - center.x) * normal.x + (a.y - center.y) * normal.y - edgeOffset
  const u2 = (b.x - center.x) * tangent.x + (b.y - center.y) * tangent.y
  const v2 = (b.x - center.x) * normal.x + (b.y - center.y) * normal.y - edgeOffset

  const minU = -bandHalf + 0.5
  const maxU = bandHalf - 0.5
  if (minU >= maxU) return null

  let t0 = 0
  let t1 = 1
  const du = u2 - u1
  if (Math.abs(du) < EPSILON) {
    if (u1 < minU || u1 > maxU) return null
  } else {
    const tA = (minU - u1) / du
    const tB = (maxU - u1) / du
    t0 = Math.max(t0, Math.min(tA, tB))
    t1 = Math.min(t1, Math.max(tA, tB))
    if (t0 > t1) return null
  }

  const ua = u1 + du * t0
  const va = v1 + (v2 - v1) * t0
  const ub = u1 + du * t1
  const vb = v1 + (v2 - v1) * t1

  // Ignore segments fully behind or crossing into the item footprint
  if (va < -0.5 && vb < -0.5) return null
  if (Math.min(va, vb) < -0.5) return null

  const minV = Math.min(va, vb)
  if (minV < 0.5) return null

  const anchorU = Math.abs(va - vb) <= 0.5 ? (ua + ub) / 2 : va <= vb ? ua : ub
  return { distance: minV, anchorU }
}

export function measureItemClearances(
  doc: SceneDocument,
  draft: ItemPlacementDraft,
  options?: {
    surfaceHostId?: string | undefined
    maxDistanceCm?: number | undefined
  },
): ClearanceRuler[] {
  const maxDistanceCm = options?.maxDistanceCm ?? 320
  const center: Vec2 = { x: draft.x, y: draft.y }
  const segments: ObstacleSegment[] = []

  if (draft.placementType === 'surface') {
    const parent = options?.surfaceHostId
      ? doc.items.find((i) => i.id === options.surfaceHostId)
      : undefined
    if (!parent) return []
    const hostCorners = getOrientedBoxCorners(
      parent.transform,
      parent.dimensions.width,
      parent.dimensions.depth,
      parent.transform.rotationDeg,
    )
    for (let i = 0; i < 4; i++) {
      const a = hostCorners[i]
      const b = hostCorners[(i + 1) % 4]
      if (a && b) segments.push({ a, b, kind: 'surface_edge' })
    }
    for (const other of doc.items) {
      if (other.id === draft.id) continue
      if (other.host.type !== 'item' || other.host.itemId !== parent.id) continue
      const c = getOrientedBoxCorners(
        other.transform,
        other.dimensions.width,
        other.dimensions.depth,
        other.transform.rotationDeg,
      )
      for (let i = 0; i < 4; i++) {
        const a = c[i]
        const b = c[(i + 1) % 4]
        if (a && b) segments.push({ a, b, kind: 'item' })
      }
    }
  } else {
    for (const wall of doc.floorplan.walls) {
      if (isWallDivider(wall)) continue
      const geom = getWallGeometry(doc, wall.id)
      if (!geom) continue
      for (const face of getWallFaceSegments(geom)) {
        segments.push({ a: face.a, b: face.b, kind: 'wall' })
      }
    }
    if (draft.placementType !== 'floor_mat') {
      for (const other of doc.items) {
        if (other.id === draft.id) continue
        if (other.placementType === 'floor_mat' || other.placementType === 'surface') continue
        if (other.host.type === 'item' && other.host.itemId === draft.id) continue
        if (
          !zRangesOverlap(
            draft.z,
            draft.dimensions.height,
            other.transform.z,
            other.dimensions.height,
          )
        ) {
          continue
        }
        const c = getOrientedBoxCorners(
          other.transform,
          other.dimensions.width,
          other.dimensions.depth,
          other.transform.rotationDeg,
        )
        for (let i = 0; i < 4; i++) {
          const a = c[i]
          const b = c[(i + 1) % 4]
          if (a && b) segments.push({ a, b, kind: 'item' })
        }
      }
    }
  }

  const axisFront = localToWorld2D({ x: 0, y: 0 }, draft.rotationDeg, 0, 1)
  const axisBack = { x: -axisFront.x, y: -axisFront.y }
  const axisRight = localToWorld2D({ x: 0, y: 0 }, draft.rotationDeg, 1, 0)
  const axisLeft = { x: -axisRight.x, y: -axisRight.y }

  const directions: ReadonlyArray<{
    direction: ClearanceRuler['direction']
    normal: Vec2
    tangent: Vec2
    bandHalf: number
    edgeOffset: number
  }> = [
    {
      direction: 'front',
      normal: axisFront,
      tangent: axisRight,
      bandHalf: draft.dimensions.width / 2,
      edgeOffset: draft.dimensions.depth / 2,
    },
    {
      direction: 'back',
      normal: axisBack,
      tangent: axisRight,
      bandHalf: draft.dimensions.width / 2,
      edgeOffset: draft.dimensions.depth / 2,
    },
    {
      direction: 'right',
      normal: axisRight,
      tangent: axisFront,
      bandHalf: draft.dimensions.depth / 2,
      edgeOffset: draft.dimensions.width / 2,
    },
    {
      direction: 'left',
      normal: axisLeft,
      tangent: axisFront,
      bandHalf: draft.dimensions.depth / 2,
      edgeOffset: draft.dimensions.width / 2,
    },
  ]

  const isPassageObstacle =
    draft.placementType !== 'floor_mat' &&
    draft.placementType !== 'surface' &&
    draft.placementType !== 'wall_mounted'
  const rulers: ClearanceRuler[] = []

  for (const dir of directions) {
    let best: {
      distance: number
      anchorU: number
      targetKind: ClearanceRuler['targetKind']
    } | null = null
    for (const seg of segments) {
      const hit = findBandClearance(
        seg.a,
        seg.b,
        center,
        dir.tangent,
        dir.normal,
        dir.bandHalf,
        dir.edgeOffset,
      )
      if (!hit || hit.distance > maxDistanceCm) continue
      if (!best || hit.distance < best.distance) {
        best = { distance: hit.distance, anchorU: hit.anchorU, targetKind: seg.kind }
      }
    }
    if (!best) continue
    const distanceCm = quantize(best.distance, 0.5)
    if (distanceCm < 1) continue
    const from: Vec2 = {
      x: quantize(center.x + dir.tangent.x * best.anchorU + dir.normal.x * dir.edgeOffset, 0.1),
      y: quantize(center.y + dir.tangent.y * best.anchorU + dir.normal.y * dir.edgeOffset, 0.1),
    }
    const to: Vec2 = {
      x: quantize(from.x + dir.normal.x * best.distance, 0.1),
      y: quantize(from.y + dir.normal.y * best.distance, 0.1),
    }
    rulers.push({
      direction: dir.direction,
      from,
      to,
      distanceCm,
      targetKind: best.targetKind,
      tight:
        isPassageObstacle &&
        best.targetKind !== 'surface_edge' &&
        distanceCm >= 15 &&
        distanceCm < 60,
    })
  }

  return rulers
}
