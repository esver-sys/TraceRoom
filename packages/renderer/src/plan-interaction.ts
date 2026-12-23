import { type Vec2, type WallGeometry, pointToSegmentDistance, quantize } from '@traceroom/core'
import type { Corner, ModifyWallInput, Opening } from '@traceroom/schema'

type WallEntries = readonly { geom: WallGeometry }[]

// The caller converts the screen tolerance to cm so zoom does not change the hit target.
export function nearestWall(walls: WallEntries, point: Vec2, margin: number, onlyWallId?: string) {
  let best: { geom: WallGeometry; distance: number; offsetCm: number } | undefined
  for (const { geom } of walls) {
    if (onlyWallId && geom.wall.id !== onlyWallId) continue
    const { distance, t } = pointToSegmentDistance(point, geom.start, geom.end)
    if (distance <= geom.wall.thickness / 2 + margin && (!best || distance < best.distance)) {
      best = { geom, distance, offsetCm: t * geom.length }
    }
  }
  return best
}

export function wallDragInput(
  geom: WallGeometry,
  origin: Vec2,
  pt: Vec2,
  corner?: Corner,
): ModifyWallInput {
  const dx = pt.x - origin.x
  const dy = pt.y - origin.y
  const wallId = geom.wall.id
  return corner
    ? {
        wallId,
        corner: {
          id: corner.id,
          x: quantize(corner.x + dx, 0.5),
          y: quantize(corner.y + dy, 0.5),
        },
      }
    : { wallId, shiftCm: quantize(dx * geom.frontNormal.x + dy * geom.frontNormal.y, 0.5) }
}

export function pickOpening(
  walls: WallEntries,
  openings: readonly Opening[],
  point: Vec2,
  cmPerPixel: number,
) {
  const pad = 5 * cmPerPixel
  for (const opening of openings) {
    const geom = walls.find((w) => w.geom.wall.id === opening.wallId)?.geom
    if (!geom) continue
    const dx = point.x - geom.start.x
    const dy = point.y - geom.start.y
    const x = dx * geom.tangent.x + dy * geom.tangent.y - opening.offsetCm
    const y = dx * geom.frontNormal.x + dy * geom.frontNormal.y
    const half = geom.wall.thickness / 2
    if (Math.abs(x) > opening.width / 2 + pad) continue
    if (Math.abs(y) <= half + pad) return { opening, geom, grabOffset: x }
    if (opening.catalogId !== 'door_single') continue
    // Also pick the visible leaf and arc, without blocking furniture inside the sector.
    const radius = opening.width - 8
    const along = radius / 2 + (opening.swing?.hinge === 'end' ? -x : x)
    const normal = (opening.swing?.side === 'back' ? -y : y) - half
    if (
      normal >= 0 &&
      normal <= radius + pad &&
      along >= -pad &&
      (along <= 4 + pad || Math.abs(Math.hypot(along, normal) - radius) <= pad)
    ) {
      return { opening, geom, grabOffset: x }
    }
  }
}
