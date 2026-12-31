import type { WallGeometry } from '../floorplan/topology/queries.js'
import { type Vec2, getOrientedBoxCorners, normalizeAngleDeg } from '../geometry/math.js'

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

export function zRangesOverlap(aZ: number, aH: number, bZ: number, bH: number, tol = 1): boolean {
  return Math.min(aZ + aH, bZ + bH) - Math.max(aZ, bZ) > tol
}

export function isAxisAlignedDeg(deg: number): boolean {
  const n = normalizeAngleDeg(deg)
  const mod = n % 90
  return mod <= 1 || mod >= 89
}

export function axisHalfExtents(
  width: number,
  depth: number,
  rotationDeg: number,
): { hx: number; hy: number } {
  const n = normalizeAngleDeg(rotationDeg)
  const swapped = Math.abs(n - 90) <= 1 || Math.abs(n - 270) <= 1
  return swapped ? { hx: depth / 2, hy: width / 2 } : { hx: width / 2, hy: depth / 2 }
}

export function projectedHalfExtent(
  width: number,
  depth: number,
  rotationDeg: number,
  axis: Vec2,
): number {
  const corners = getOrientedBoxCorners({ x: 0, y: 0 }, width, depth, rotationDeg)
  let maxProj = 0
  for (const c of corners) {
    const p = Math.abs(c.x * axis.x + c.y * axis.y)
    if (p > maxProj) maxProj = p
  }
  return maxProj
}

export function getWallFaceSegments(
  geom: WallGeometry,
): Array<{ a: Vec2; b: Vec2; side: 'front' | 'back' }> {
  const halfT = geom.wall.thickness / 2
  return [
    {
      side: 'front',
      a: {
        x: geom.start.x + geom.frontNormal.x * halfT,
        y: geom.start.y + geom.frontNormal.y * halfT,
      },
      b: {
        x: geom.end.x + geom.frontNormal.x * halfT,
        y: geom.end.y + geom.frontNormal.y * halfT,
      },
    },
    {
      side: 'back',
      a: {
        x: geom.start.x + geom.backNormal.x * halfT,
        y: geom.start.y + geom.backNormal.y * halfT,
      },
      b: {
        x: geom.end.x + geom.backNormal.x * halfT,
        y: geom.end.y + geom.backNormal.y * halfT,
      },
    },
  ]
}
