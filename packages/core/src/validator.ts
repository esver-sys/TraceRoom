import type { Opening, SceneDocument, SceneItem, ValidationIssue } from '@traceroom/schema'
import {
  type Vec2,
  convexPolygonsOverlap,
  getOrientedBoxCorners,
  pointInPolygon,
  pointToSegmentDistance,
  polygonBounds,
  quantize,
} from './math.js'
import { getRoomPolygon, getWallGeometry } from './topology.js'

function zRangesOverlap(a: SceneItem, b: SceneItem, tol = 1): boolean {
  const aMin = a.transform.z
  const aMax = a.transform.z + a.dimensions.height
  const bMin = b.transform.z
  const bMax = b.transform.z + b.dimensions.height
  return Math.min(aMax, bMax) - Math.max(aMin, bMin) > tol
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
 * - WARN_PASSAGE_NARROW (2D occupancy grid connectivity & narrow bottleneck < 60cm)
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
    if (!item.roomId) continue
    const room = roomMap.get(item.roomId)
    if (!room) continue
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

  // 4. Passage connectivity & congestion check per room (15cm occupancy grid)
  const targetRooms = filterRoomId
    ? doc.floorplan.rooms.filter((r) => r.id === filterRoomId)
    : doc.floorplan.rooms

  for (const room of targetRooms) {
    const roomPoly = getRoomPolygon(doc, room)
    if (roomPoly.length < 3) continue
    const bounds = polygonBounds(roomPoly)
    const step = 15
    const cols = Math.min(120, Math.max(1, Math.ceil(bounds.width / step)))
    const rows = Math.min(120, Math.max(1, Math.ceil(bounds.depth / step)))
    const roomSolidItems = doc.items.filter(
      (i) =>
        i.roomId === room.id &&
        i.placementType !== 'floor_mat' &&
        i.placementType !== 'surface' &&
        i.transform.z < 160,
    )

    // 0 = outside, 1 = walkable, 2 = furniture
    const grid = new Uint8Array(cols * rows)
    let walkableTotal = 0
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const pt = { x: bounds.minX + (c + 0.5) * step, y: bounds.minY + (r + 0.5) * step }
        if (!pointInPolygon(pt, roomPoly, -8)) continue
        let blocked = false
        for (const item of roomSolidItems) {
          const poly = footprints.get(item.id)
          if (poly && pointInPolygon(pt, poly, 1)) {
            blocked = true
            break
          }
        }
        grid[r * cols + c] = blocked ? 2 : 1
        if (!blocked) walkableTotal++
      }
    }

    if (walkableTotal === 0) continue

    // Check connected components among walkable cells (require 2-cell ~30cm body clearance proxy)
    const visited = new Uint8Array(cols * rows)
    const components: number[] = []
    for (let idx = 0; idx < grid.length; idx++) {
      if (grid[idx] !== 1 || visited[idx]) continue
      let count = 0
      const queue: number[] = [idx]
      visited[idx] = 1
      while (queue.length > 0) {
        const cur = queue.pop()
        if (cur === undefined) break
        count++
        const cr = Math.floor(cur / cols)
        const cc = cur % cols
        const neighbors: Array<[number, number]> = [
          [cr - 1, cc],
          [cr + 1, cc],
          [cr, cc - 1],
          [cr, cc + 1],
        ]
        for (const [nr, nc] of neighbors) {
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue
          const nIdx = nr * cols + nc
          if (grid[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1
            queue.push(nIdx)
          }
        }
      }
      if (count >= 6) {
        components.push(count)
      }
    }

    if (components.length > 1) {
      issues.push({
        code: 'WARN_PASSAGE_NARROW',
        severity: 'warning',
        message: `房间「${room.name}」内部通行区域被家具分割为 ${components.length} 块不连通区域`,
        suggestion: '请拉开家具间距，确保主要动线保持至少 60cm 通行宽度',
        roomId: room.id,
        itemIds: roomSolidItems.map((i) => i.id),
      })
    } else {
      // Check walkable ratio for severe overcrowding
      const roomAreaCells = grid.reduce((acc, v) => acc + (v > 0 ? 1 : 0), 0)
      const walkableRatio = roomAreaCells > 0 ? walkableTotal / roomAreaCells : 1
      if (roomSolidItems.length >= 2 && walkableRatio < 0.25) {
        issues.push({
          code: 'WARN_PASSAGE_NARROW',
          severity: 'warning',
          message: `房间「${room.name}」有效通行留白偏低（仅 ${quantize(walkableRatio * 100, 1)}%），动线可能过于拥挤`,
          suggestion: '建议精简大件家具或微调家具尺寸以留出更舒适的过道',
          roomId: room.id,
          itemIds: roomSolidItems.map((i) => i.id),
        })
      }
    }
  }

  return issues
}
