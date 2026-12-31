import type { SceneDocument, SceneItem } from '@traceroom/schema'
import { getDoorSwingPolygons } from '../floorplan/openings.js'
import { isFootprintWithinOpenZone } from '../floorplan/topology/queries.js'
import { convexPolygonsOverlap, getOrientedBoxCorners } from '../geometry/math.js'
import type { ItemPlacementDraft } from './draft.js'
import { zRangesOverlap } from './placement-geometry.js'
import { surfaceOffset } from './surface.js'

export function checkPlacementIssues(
  doc: SceneDocument,
  draft: ItemPlacementDraft,
  host: SceneItem['host'],
  roomId: string | undefined,
): { error: string | null; blockingError: boolean } {
  const footprint = getOrientedBoxCorners(
    { x: draft.x, y: draft.y },
    draft.dimensions.width,
    draft.dimensions.depth,
    draft.rotationDeg,
    0.5,
  )

  if (draft.placementType === 'surface') {
    if (host.type !== 'item') {
      return { error: '请移动到书桌、床头柜、茶几或餐桌台面上', blockingError: true }
    }
    const parent = doc.items.find((i) => i.id === host.itemId)
    if (!parent) {
      return { error: '未找到台面宿主', blockingError: true }
    }
    if (!surfaceOffset(parent, { x: draft.x, y: draft.y }, draft.dimensions, draft.rotationDeg)) {
      return { error: '物品超出台面范围', blockingError: true }
    }
    for (const other of doc.items) {
      if (other.id === draft.id) continue
      if (other.host.type !== 'item' || other.host.itemId !== parent.id) continue
      const otherFootprint = getOrientedBoxCorners(
        other.transform,
        other.dimensions.width,
        other.dimensions.depth,
        other.transform.rotationDeg,
        0.5,
      )
      if (convexPolygonsOverlap(footprint, otherFootprint, 1)) {
        return { error: `与台面上的「${other.name}」重叠`, blockingError: false }
      }
    }
    return { error: null, blockingError: false }
  }

  // 1. Pairwise solid overlap
  if (draft.placementType !== 'floor_mat') {
    for (const other of doc.items) {
      if (other.id === draft.id) continue
      if (other.placementType === 'floor_mat') continue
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
      const otherFootprint = getOrientedBoxCorners(
        other.transform,
        other.dimensions.width,
        other.dimensions.depth,
        other.transform.rotationDeg,
        0.5,
      )
      if (convexPolygonsOverlap(footprint, otherFootprint, 1.5)) {
        return { error: `与「${other.name}」存在重叠`, blockingError: false }
      }
    }
  }

  // 2. Door swing interference
  if (draft.placementType !== 'floor_mat') {
    for (const op of doc.openings) {
      if (draft.z >= op.height) continue
      const sweeps = getDoorSwingPolygons(doc, op)
      if (sweeps.some((sweep) => convexPolygonsOverlap(sweep, footprint, 2))) {
        return {
          error:
            op.catalogId === 'door_double'
              ? '侵入双开门 90° 开启净空区'
              : '侵入单开门 90° 开启净空区',
          blockingError: false,
        }
      }
    }
  }

  // 3. Room containment for floor items
  if (draft.placementType !== 'wall_mounted' && doc.floorplan.rooms.length > 0) {
    const room = roomId ? doc.floorplan.rooms.find((r) => r.id === roomId) : undefined
    if (!room) {
      return { error: '位置超出闭合房间范围', blockingError: false }
    }
    if (!isFootprintWithinOpenZone(doc, room, footprint)) {
      return { error: `超出房间「${room.name}」边界或穿墙`, blockingError: false }
    }
  }

  return { error: null, blockingError: false }
}
