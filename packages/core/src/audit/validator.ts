import { getCatalogItem } from '@traceroom/catalog'
import type { SceneDocument, SceneItem, ValidationIssue } from '@traceroom/schema'
import { getDoorSwingPolygons } from '../floorplan/openings.js'
import { getWallGeometry, isFootprintWithinOpenZone } from '../floorplan/topology/queries.js'
import {
  EPSILON,
  type Vec2,
  convexPolygonsOverlap,
  getOrientedBoxCorners,
  localToWorld2D,
  pointToSegmentDistance,
} from '../geometry/math.js'
import { checkPassage } from './passage.js'

function zRangesOverlap(a: SceneItem, b: SceneItem, tol = 1): boolean {
  const aMin = a.transform.z
  const aMax = a.transform.z + a.dimensions.height
  const bMin = b.transform.z
  const bMax = b.transform.z + b.dimensions.height
  return Math.min(aMax, bMax) - Math.max(aMin, bMin) > tol
}

// Seating, bedside tables and coffee tables are intended occupants of these zones in the catalog.
function isCompanion(item: SceneItem, other: SceneItem) {
  switch (item.catalogId) {
    case 'desk':
    case 'desk_l':
    case 'dressing_table':
      return (
        other.catalogId === 'office_chair' ||
        other.catalogId === 'dining_chair' ||
        other.catalogId === 'ottoman'
      )
    case 'dining_table':
    case 'dining_table_round':
      return other.catalogId === 'dining_chair' || other.catalogId === 'office_chair'
    case 'bar_counter':
    case 'kitchen_island':
      return other.catalogId === 'bar_stool' || other.catalogId === 'dining_chair'
    case 'bed_double':
    case 'bed_single':
      return other.catalogId === 'nightstand' || other.catalogId === 'side_table'
    case 'sofa_3seat':
    case 'sofa_l':
    case 'armchair':
      return (
        other.catalogId === 'coffee_table' ||
        other.catalogId === 'coffee_table_round' ||
        other.catalogId === 'side_table' ||
        other.catalogId === 'ottoman'
      )
    default:
      return false
  }
}

function checkClearances(solids: SceneItem[]): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const boxes = solids.map((item) => ({
    item,
    corners: getOrientedBoxCorners(
      item.transform,
      item.dimensions.width,
      item.dimensions.depth,
      item.transform.rotationDeg,
    ),
  }))
  for (const { item, corners } of boxes) {
    if (item.placementType === 'wall_mounted') continue
    const clearance = getCatalogItem(item.catalogId)?.clearance
    if (!clearance) continue
    const { width, depth } = item.dimensions
    const { rotationDeg } = item.transform
    for (const [side, label, dx, dy] of [
      ['front', '前方', 0, 1],
      ['back', '后方', 0, -1],
      ['left', '左侧', -1, 0],
      ['right', '右侧', 1, 0],
    ] as const) {
      const space = clearance[side]
      if (!space) continue
      const center = localToWorld2D(
        item.transform,
        rotationDeg,
        (dx * (width + space)) / 2,
        (dy * (depth + space)) / 2,
      )
      const zone = getOrientedBoxCorners(
        center,
        dx ? space : width,
        dy ? space : depth,
        rotationDeg,
      )
      for (const { item: other, corners: footprint } of boxes) {
        if (item === other || isCompanion(item, other) || !zRangesOverlap(item, other)) continue
        if (
          !convexPolygonsOverlap(zone, footprint, EPSILON) ||
          convexPolygonsOverlap(corners, footprint, 1.5)
        )
          continue
        issues.push({
          code: 'WARN_CLEARANCE_CONFLICT',
          severity: 'warning',
          message: `「${other.name}」占用了「${item.name}」${label}的使用空间`,
          suggestion: `请在「${item.name}」${label}预留 ${space} cm 净距`,
          roomId: item.roomId,
          itemIds: [other.id, item.id],
          clearance: { side, zone, requiredCm: space },
        })
      }
    }
  }
  return issues
}

/**
 * Deterministic spatial validator covering:
 * - ERR_OVERLAP (3D bounding-box overlap with floor_mat & vertical-layer exemptions)
 * - ERR_OUT_OF_BOUNDS (item footprint outside room polygon)
 * - ERR_DOOR_BLOCKED (door swing sector interference)
 * - WARN_WINDOW_BLOCKED (tall item obstructing window opening)
 * - WARN_PASSAGE_NARROW (60 cm walking clearance) and WARN_CLEARANCE_CONFLICT (catalog zones)
 */
export function validateLayout(
  doc: SceneDocument,
  filterRoomId?: string,
  options?: { skipPassage?: boolean },
): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const items = filterRoomId ? doc.items.filter((i) => i.roomId === filterRoomId) : doc.items

  const footprints = new Map<string, [Vec2, Vec2, Vec2, Vec2]>()
  for (const item of items) {
    footprints.set(
      item.id,
      getOrientedBoxCorners(
        { x: item.transform.x, y: item.transform.y },
        item.dimensions.width,
        item.dimensions.depth,
        item.transform.rotationDeg,
        0.5,
      ),
    )
  }

  // 1. Pairwise solid item overlap
  for (let i = 0; i < items.length; i++) {
    const a = items[i]
    if (!a || a.placementType === 'floor_mat') continue
    const polyA = footprints.get(a.id)
    if (!polyA) continue

    for (let j = i + 1; j < items.length; j++) {
      const b = items[j]
      if (!b || b.placementType === 'floor_mat') continue
      // Exempt parent-child surface hosting
      if (
        (a.host.type === 'item' && a.host.itemId === b.id) ||
        (b.host.type === 'item' && b.host.itemId === a.id)
      ) {
        continue
      }
      if (!zRangesOverlap(a, b, 1)) continue
      const polyB = footprints.get(b.id)
      if (!polyB) continue
      if (convexPolygonsOverlap(polyA, polyB, 1.5)) {
        issues.push({
          code: 'ERR_OVERLAP',
          severity: 'error',
          message: `「${a.name}」(${a.id}) 与「${b.name}」(${b.id}) 存在空间重叠碰撞`,
          suggestion: `请移动 ${b.id} 或缩小尺寸，使其与 ${a.id} 保持净距`,
          roomId: a.roomId ?? b.roomId,
          itemIds: [a.id, b.id],
        })
      }
    }
  }

  // 2. Room boundary containment check
  const roomMap = new Map(doc.floorplan.rooms.map((r) => [r.id, r]))
  for (const item of items) {
    if (item.placementType === 'surface' || item.placementType === 'wall_mounted') continue
    const room = item.roomId ? roomMap.get(item.roomId) : undefined
    if (!room) {
      if (roomMap.size > 0) {
        issues.push({
          code: 'ERR_OUT_OF_BOUNDS',
          severity: 'error',
          message: `「${item.name}」(${item.id}) 未归属任何闭合房间`,
          suggestion: '请将物品移入房间或检查墙体是否闭合',
          itemIds: [item.id],
        })
      }
      continue
    }
    const corners = footprints.get(item.id)
    if (!corners) continue
    if (!isFootprintWithinOpenZone(doc, room, corners)) {
      issues.push({
        code: 'ERR_OUT_OF_BOUNDS',
        severity: 'error',
        message: `「${item.name}」(${item.id}) 超出房间「${room.name}」边界或穿墙`,
        suggestion: `请向房间内侧平移 ${item.id}，或调整其宽度/深度`,
        roomId: room.id,
        itemIds: [item.id],
      })
    }
  }

  // 3. Door swing interference & window obstruction
  for (const op of doc.openings) {
    const geom = getWallGeometry(doc, op.wallId)
    if (!geom) continue

    const sweepPolys = getDoorSwingPolygons(doc, op)
    if (sweepPolys.length > 0) {
      const doorLabel = op.catalogId === 'door_double' ? '双开门' : '单开门'
      const sweepRadius =
        op.catalogId === 'door_double' ? Math.round(op.width / 2) : Math.round(op.width)
      for (const item of items) {
        if (item.placementType === 'floor_mat') continue
        if (item.transform.z >= op.height) continue
        const polyItem = footprints.get(item.id)
        if (!polyItem) continue
        if (sweepPolys.some((sweepPoly) => convexPolygonsOverlap(sweepPoly, polyItem, 2))) {
          issues.push({
            code: 'ERR_DOOR_BLOCKED',
            severity: 'error',
            message: `「${item.name}」(${item.id}) 侵入${doorLabel}(${op.id})的 90° 开启扫掠区`,
            suggestion: `请将 ${item.id} 移出门口 ${sweepRadius}cm 净空区域`,
            roomId: item.roomId,
            itemIds: [item.id],
            openingId: op.id,
          })
        }
      }
    }

    if (op.placementType === 'in_wall') {
      const winStart = op.offsetCm - op.width / 2
      const winEnd = op.offsetCm + op.width / 2
      for (const item of items) {
        if (item.placementType === 'floor_mat' || item.placementType === 'surface') continue
        const topZ = item.transform.z + item.dimensions.height
        if (topZ <= op.sillHeight + 15) continue
        const corners = footprints.get(item.id)
        if (!corners) continue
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
        const overlapLen = Math.min(maxProj, winEnd) - Math.max(minProj, winStart)
        if (minDist <= geom.wall.thickness / 2 + 25 && overlapLen > 15) {
          issues.push({
            code: 'WARN_WINDOW_BLOCKED',
            severity: 'warning',
            message: `高大物品「${item.name}」(${item.id}) 遮挡了窗户(${op.id})约 ${Math.round(overlapLen)}cm 采光面`,
            suggestion: `建议将 ${item.id} 移至实墙段，或改用低于窗台(${op.sillHeight}cm)的矮柜/书桌`,
            roomId: item.roomId,
            itemIds: [item.id],
            openingId: op.id,
          })
        }
      }
    }
  }

  for (const room of doc.floorplan.rooms) {
    if (filterRoomId && room.id !== filterRoomId) continue
    const solids = items.filter(
      (item) =>
        item.roomId === room.id &&
        item.placementType !== 'floor_mat' &&
        item.placementType !== 'surface' &&
        item.transform.z < 160,
    )
    issues.push(...checkClearances(solids))
    if (options?.skipPassage) continue
    const passage = checkPassage(doc, room, solids)
    if (passage) issues.push(passage)
  }

  return issues
}
