import {
  EPSILON,
  type Vec2,
  type WallGeometry,
  getOrientedBoxCorners,
  radToDeg,
} from '@traceroom/core'
import type { SceneDocument } from '@traceroom/schema'
import type { ObjectSelection } from './types.js'

// 2D 相机始终正北向上。只选择完整框入的实体，避免误删穿过框边的长墙。
export function objectsInBox(
  doc: SceneDocument,
  walls: readonly WallGeometry[],
  a: Vec2,
  b: Vec2,
): ObjectSelection {
  const left = Math.min(a.x, b.x) - EPSILON
  const right = Math.max(a.x, b.x) + EPSILON
  const top = Math.min(a.y, b.y) - EPSILON
  const bottom = Math.max(a.y, b.y) + EPSILON
  const contains = ({ x, y }: Vec2) => x >= left && x <= right && y >= top && y <= bottom
  function containsSpan(geom: WallGeometry, offset: number, width: number) {
    const { start, tangent, wall } = geom
    const center = { x: start.x + tangent.x * offset, y: start.y + tangent.y * offset }
    return getOrientedBoxCorners(
      center,
      width,
      wall.thickness,
      radToDeg(Math.atan2(tangent.y, tangent.x)),
    ).every(contains)
  }
  const byId = new Map(walls.map((g) => [g.wall.id, g]))
  return {
    selectedWallIds: walls
      .filter((g) => containsSpan(g, g.length / 2, g.length))
      .map((g) => g.wall.id),
    selectedOpeningIds: doc.openings
      .filter((op) => {
        const g = byId.get(op.wallId)
        return g && containsSpan(g, op.offsetCm, op.width)
      })
      .map((op) => op.id),
    selectedItemIds: doc.items
      .filter(({ transform, dimensions }) =>
        getOrientedBoxCorners(
          transform,
          dimensions.width,
          dimensions.depth,
          transform.rotationDeg,
        ).every(contains),
      )
      .map((item) => item.id),
  }
}
