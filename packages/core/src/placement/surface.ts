import type { SceneDocument, SceneItem } from '@traceroom/schema'
import {
  EPSILON,
  type Vec2,
  getOrientedBoxCorners,
  localToWorld2D,
  normalizeAngleDeg,
  quantize,
} from '../geometry/math.js'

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
    { x: quantize(local.x), y: quantize(local.y) },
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

export function syncSurfaceChildren(doc: SceneDocument, item: SceneItem, rotationDelta = 0): void {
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
    // Preserve the child's own orientation relative to the tabletop.
    child.transform.rotationDeg = normalizeAngleDeg(child.transform.rotationDeg + rotationDelta)
    child.roomId = item.roomId
  }
}
