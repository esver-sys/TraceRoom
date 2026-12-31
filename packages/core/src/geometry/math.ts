export const EPSILON = 1e-4

export interface Vec2 {
  x: number
  y: number
}

export function quantize(value: number, step = 0.1): number {
  const inv = 1 / step
  const rounded = Math.round(value * inv) / inv
  const cleaned = Number(rounded.toFixed(6))
  return Object.is(cleaned, -0) ? 0 : cleaned
}

export function normalizeAngleDeg(deg: number): number {
  const m = ((deg % 360) + 360) % 360
  return m === 360 ? 0 : quantize(m, 0.1)
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

/**
 * Canonical floorplan rotation (matches Three.js with mesh.rotation.y = -degToRad(rotationDeg)):
 * At rotationDeg = 0, local +X = East (+X), local +Y = Front (+Y floorplan / +Z Three.js).
 */
export function localToWorld2D(
  center: Vec2,
  rotationDeg: number,
  localX: number,
  localY: number,
): Vec2 {
  const rad = degToRad(rotationDeg)
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return {
    x: center.x + localX * cos - localY * sin,
    y: center.y + localX * sin + localY * cos,
  }
}

export function getOrientedBoxCorners(
  center: Vec2,
  width: number,
  depth: number,
  rotationDeg: number,
  shrink = 0,
): [Vec2, Vec2, Vec2, Vec2] {
  const hw = Math.max(0.5, width / 2 - shrink)
  const hd = Math.max(0.5, depth / 2 - shrink)
  return [
    localToWorld2D(center, rotationDeg, -hw, -hd),
    localToWorld2D(center, rotationDeg, hw, -hd),
    localToWorld2D(center, rotationDeg, hw, hd),
    localToWorld2D(center, rotationDeg, -hw, hd),
  ]
}

export function polygonSignedArea(pts: readonly Vec2[]): number {
  let area = 0
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    if (!a || !b) continue
    area += a.x * b.y - b.x * a.y
  }
  return area / 2
}

export function polygonPerimeter(pts: readonly Vec2[]): number {
  let total = 0
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    if (!a || !b) continue
    total += dist(a, b)
  }
  return total
}

export function polygonBounds(pts: readonly Vec2[]): {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  depth: number
} {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const p of pts) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, depth: 0 }
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, depth: maxY - minY }
}

export function polygonCentroid(pts: readonly Vec2[]): Vec2 {
  if (pts.length === 0) return { x: 0, y: 0 }
  let sx = 0
  let sy = 0
  for (const p of pts) {
    sx += p.x
    sy += p.y
  }
  return { x: sx / pts.length, y: sy / pts.length }
}

export function pointToSegmentDistance(
  p: Vec2,
  a: Vec2,
  b: Vec2,
): { distance: number; t: number; closest: Vec2 } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq < EPSILON) {
    return { distance: dist(p, a), t: 0, closest: { x: a.x, y: a.y } }
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  const closest = { x: a.x + t * dx, y: a.y + t * dy }
  return { distance: dist(p, closest), t, closest }
}

/**
 * Ray-casting point-in-polygon with boundary tolerance (cm).
 */
export function pointInPolygon(p: Vec2, polygon: readonly Vec2[], edgeTolerance = 0.5): boolean {
  const n = polygon.length
  if (n < 3) return false
  for (let i = 0; i < n; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % n]
    if (!a || !b) continue
    if (pointToSegmentDistance(p, a, b).distance <= edgeTolerance) {
      return true
    }
  }
  let inside = false
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = polygon[i]
    const pj = polygon[j]
    if (!pi || !pj) continue
    const intersect =
      pi.y > p.y !== pj.y > p.y &&
      p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x
    if (intersect) inside = !inside
  }
  return inside
}

/**
 * Separating Axis Theorem (SAT) overlap test for two convex polygons (with optional penetration tolerance).
 */
export function convexPolygonsOverlap(
  polyA: readonly Vec2[],
  polyB: readonly Vec2[],
  minOverlap = 0.5,
): boolean {
  const checkAxes = (poly: readonly Vec2[]): boolean => {
    const n = poly.length
    for (let i = 0; i < n; i++) {
      const a = poly[i]
      const b = poly[(i + 1) % n]
      if (!a || !b) continue
      const ex = b.x - a.x
      const ey = b.y - a.y
      const len = Math.hypot(ex, ey)
      if (len < EPSILON) continue
      const nx = -ey / len
      const ny = ex / len

      let minA = Number.POSITIVE_INFINITY
      let maxA = Number.NEGATIVE_INFINITY
      for (const p of polyA) {
        const proj = p.x * nx + p.y * ny
        if (proj < minA) minA = proj
        if (proj > maxA) maxA = proj
      }

      let minB = Number.POSITIVE_INFINITY
      let maxB = Number.NEGATIVE_INFINITY
      for (const p of polyB) {
        const proj = p.x * nx + p.y * ny
        if (proj < minB) minB = proj
        if (proj > maxB) maxB = proj
      }

      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB)
      if (overlap <= minOverlap) {
        return false
      }
    }
    return true
  }
  return checkAxes(polyA) && checkAxes(polyB)
}

/**
 * Converts a desired facing direction vector (dx, dy) into item rotationDeg
 * where local front (0, +1) maps to (dx, dy).
 */
export function frontVectorToRotationDeg(dx: number, dy: number): number {
  // local (0, +1) rotated by rad gives (-sin(rad), cos(rad))
  const rad = Math.atan2(-dx, dy)
  return normalizeAngleDeg(radToDeg(rad))
}
