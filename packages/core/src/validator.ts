import { getCatalogItem } from '@traceroom/catalog'
import type { Opening, SceneDocument, SceneItem, ValidationIssue } from '@traceroom/schema'
import {
  EPSILON,
  type Vec2,
  convexPolygonsOverlap,
  getOrientedBoxCorners,
  localToWorld2D,
  pointInPolygon,
  pointToSegmentDistance,
} from './math.js'
import { checkPassage } from './passage.js'
import { getRoomPolygon, getWallGeometry } from './topology.js'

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
        })
      }
    }
  }
  return issues
}

function getDoorSwingPolygon(doc: SceneDocument, op: Opening): Vec2[] | undefined {
  if (op.catalogId !== 'door_single') return undefined
  const geom = getWallGeometry(doc, op.wallId)
  if (!geom) return undefined
  const side = op.swing?.side ?? 'front'
  const normal = side === 'front' ? geom.frontNormal : geom.backNormal
  const halfW = op.width / 2
  const halfT = geom.wall.thickness / 2
  // Sample the sweep from the actual hinge. A bounding rectangle would give
  // identical interference results for both hinge positions.
  const direction = op.swing?.hinge === 'end' ? -1 : 1
  const along = op.offsetCm - direction * halfW
  const pivot = {
    x: geom.start.x + geom.tangent.x * along + normal.x * halfT,
    y: geom.start.y + geom.tangent.y * along + normal.y * halfT,
  }
  const polygon = [pivot]
  const radius = op.width + 2
  for (let i = 0; i <= 24; i++) {
    const angle = (i / 24) * (Math.PI / 2)
    const x = direction * radius * Math.cos(angle)
    const y = radius * Math.sin(angle)
    polygon.push({
      x: pivot.x + geom.tangent.x * x + normal.x * y,
      y: pivot.y + geom.tangent.y * x + normal.y * y,
    })
  }
  return polygon
}

/**
 * Deterministic spatial validator covering:
 * - ERR_OVERLAP (3D bounding-box overlap with floor_mat & vertical-layer exemptions)
 * - ERR_OUT_OF_BOUNDS (item footprint outside room polygon)
 * - ERR_DOOR_BLOCKED (door swing sector interference)
 * - WARN_WINDOW_BLOCKED (tall item obstructing window opening)
 * - WARN_PASSAGE_NARROW (60 cm walking clearance) and WARN_CLEARANCE_CONFLICT (catalog zones)
 */
export function validateLayout(doc: SceneDocument, filterRoomId?: string): ValidationIssue[] {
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
    const roomPoly = getRoomPolygon(doc, room)
    const corners = footprints.get(item.id)
    if (!corners) continue
    const outCount = corners.filter((c) => !pointInPolygon(c, roomPoly, 3.5)).length
    if (outCount > 0) {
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

    if (op.catalogId === 'door_single') {
      const sweepPoly = getDoorSwingPolygon(doc, op)
      if (sweepPoly) {
        for (const item of items) {
          if (item.placementType === 'floor_mat') continue
          if (item.transform.z >= op.height) continue
          const polyItem = footprints.get(item.id)
          if (!polyItem) continue
          if (convexPolygonsOverlap(sweepPoly, polyItem, 2)) {
            issues.push({
              code: 'ERR_DOOR_BLOCKED',
              severity: 'error',
              message: `「${item.name}」(${item.id}) 侵入单开门(${op.id})的 90° 开启扫掠区`,
              suggestion: `请将 ${item.id} 移出门口 ${Math.round(op.width)}cm 净空区域`,
              roomId: item.roomId,
              itemIds: [item.id],
              openingId: op.id,
            })
          }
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
    const passage = checkPassage(doc, room, solids)
    if (passage) issues.push(passage)
  }

  return issues
}
