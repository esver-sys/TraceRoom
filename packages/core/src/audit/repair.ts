import { getCatalogItem } from '@traceroom/catalog'
import type { SceneDocument, SceneItem, ValidationIssue } from '@traceroom/schema'
import { modifyItem } from '../engine/commands/items.js'
import { getDoorSwingPolygons } from '../floorplan/openings.js'
import {
  getRoomWalls,
  getWallGeometry,
  getWallRoomSide,
  isWallDivider,
} from '../floorplan/topology/queries.js'
import {
  EPSILON,
  type Vec2,
  convexPolygonsOverlap,
  dist,
  getOrientedBoxCorners,
  quantize,
  radToDeg,
} from '../geometry/math.js'
import { validateLayout } from './validator.js'

export function itemFootprint(item: SceneItem, center: Vec2 = item.transform) {
  return getOrientedBoxCorners(
    center,
    item.dimensions.width,
    item.dimensions.depth,
    item.transform.rotationDeg,
  )
}

// Coordinates change during a drag. Identify the same conflict by its participants and side.
export function issueKey(issue: ValidationIssue) {
  return JSON.stringify([
    issue.code,
    issue.roomId,
    issue.openingId,
    issue.itemIds,
    issue.clearance?.side,
  ])
}

export type RepairMove = Vec2 & { itemId: string }
export type RepairResult = { move: RepairMove } | { reason: 'locked' | 'fixed' | 'noSpace' }

function dot(a: Vec2, b: Vec2) {
  return a.x * b.x + a.y * b.y
}

// Test the separating axes of both outlines, including the edges of a door's sweep.
// The smallest valid translation need not be along a world axis for rotated furniture.
function separationMoves(box: Vec2[], obstacles: Vec2[][]) {
  const moves: Vec2[] = []
  for (const polygon of [box, ...obstacles]) {
    for (const [i, a] of polygon.entries()) {
      const b = polygon[(i + 1) % polygon.length]
      if (!b) continue
      const length = dist(a, b)
      if (length < EPSILON) continue
      const normal = { x: (b.y - a.y) / length, y: (a.x - b.x) / length }
      const fixed = obstacles.flat().map((p) => dot(p, normal))
      const moving = box.map((p) => dot(p, normal))
      for (const delta of [
        Math.max(...fixed) - Math.min(...moving),
        Math.min(...fixed) - Math.max(...moving),
      ]) {
        moves.push({ x: normal.x * delta, y: normal.y * delta })
      }
    }
  }
  return moves
}

function boundaryMoves(doc: SceneDocument, item: SceneItem) {
  const moves: Vec2[] = []
  const box = itemFootprint(item)
  for (const room of doc.floorplan.rooms) {
    if (item.roomId && item.roomId !== room.id) continue
    const offsets = []
    for (const wall of getRoomWalls(doc, room)) {
      if (isWallDivider(wall)) continue
      const side = getWallRoomSide(doc, wall.id, room.id)
      if (!side) continue
      const { inwardNormal: n, geom } = side
      const delta =
        dot(geom.start, n) + wall.thickness / 2 + 0.5 - Math.min(...box.map((p) => dot(p, n)))
      if (delta <= EPSILON) continue
      moves.push({ x: n.x * delta, y: n.y * delta })
      // At a corner, satisfy both inner faces in the same translation.
      for (const { normal, shift } of offsets) {
        const det = n.x * normal.y - n.y * normal.x
        if (Math.abs(det) < EPSILON) continue
        moves.push({
          x: (delta * normal.y - shift * n.y) / det,
          y: (n.x * shift - normal.x * delta) / det,
        })
      }
      offsets.push({ normal: n, shift: delta })
    }
  }
  return moves
}

/** Search a bounded set of translations on private command drafts. Never edit the live document. */
export function suggestRepair(doc: SceneDocument, issue: ValidationIssue): RepairResult {
  if (issue.severity !== 'error') return { reason: 'fixed' }
  const involved = doc.items.filter((item) => issue.itemIds.includes(item.id))
  const opening = doc.openings.find((op) => op.id === issue.openingId)
  const candidates: { move: RepairMove; distance: number; item: SceneItem; refined: boolean }[] = []
  const seen = new Set<string>()
  function enqueue(item: SceneItem, offsets: Vec2[], from?: RepairMove) {
    const start = from ?? item.transform
    for (const offset of offsets) {
      const move = {
        itemId: item.id,
        x: quantize(start.x + offset.x),
        y: quantize(start.y + offset.y),
      }
      const distance = dist(move, item.transform)
      const key = JSON.stringify(move)
      if (distance < EPSILON || seen.has(key)) continue
      seen.add(key)
      candidates.push({ move, distance, item, refined: !!from })
    }
  }
  let locked = false
  let movable = false
  for (const item of involved) {
    if (
      item.locked ||
      doc.items.some(
        (child) => child.host.type === 'item' && child.host.itemId === item.id && child.locked,
      )
    ) {
      locked = true
      continue
    }
    if (
      item.host.type === 'item' ||
      item.host.type === 'corner' ||
      item.placementType === 'wall_mounted' ||
      getCatalogItem(item.catalogId)?.category === 'structure'
    )
      continue
    movable = true
    const obstacles = opening
      ? getDoorSwingPolygons(doc, opening)
      : involved.filter((i) => i !== item).map((i) => itemFootprint(i))
    const offsets =
      issue.code === 'ERR_OUT_OF_BOUNDS'
        ? boundaryMoves(doc, item)
        : separationMoves(itemFootprint(item), obstacles)
    enqueue(item, offsets)
  }
  if (!movable) return { reason: locked ? 'locked' : 'fixed' }
  const target = issueKey(issue)
  const previous = new Set(validateLayout(doc).map(issueKey))
  if (!previous.delete(target)) return { reason: 'noSpace' }
  // The validator allows some wall penetration for manual edits. Keep proposals off solid walls.
  const walls = doc.floorplan.walls.flatMap((wall) => {
    const g = getWallGeometry(doc, wall.id)
    if (!g || isWallDivider(wall)) return []
    const center = { x: (g.start.x + g.end.x) / 2, y: (g.start.y + g.end.y) / 2 }
    return [
      getOrientedBoxCorners(
        center,
        g.length,
        wall.thickness,
        radToDeg(Math.atan2(g.tangent.y, g.tangent.x)),
      ),
    ]
  })
  // Limit full grid checks for large plans and finely tessellated swing arcs.
  let checks = 0
  while (candidates.length && checks < 32) {
    candidates.sort((a, b) => a.distance - b.distance)
    const candidate = candidates.shift()
    if (!candidate) break
    const { move, item, refined } = candidate
    const box = itemFootprint(item, move)
    if (walls.some((wall) => convexPolygonsOverlap(box, wall, 0.1))) continue
    const { next, value } = modifyItem(doc, move)
    if (!next || (item.roomId && value.roomId !== item.roomId)) continue
    if (
      item.host.type === 'wall' &&
      (value.host.type !== 'wall' ||
        item.host.wallId !== value.host.wallId ||
        item.host.side !== value.host.side)
    )
      continue
    checks++
    const conflicts = validateLayout(next).filter((i) => !previous.has(issueKey(i)))
    if (!conflicts.length) return { move }
    // A geometrically clear landing may still occupy a cabinet or table's usage zone.
    // Try the edges of that zone once, always moving the same item.
    if (refined) continue
    for (const conflict of conflicts) {
      if (!conflict.clearance || !conflict.itemIds.includes(item.id)) continue
      const { zone } = conflict.clearance
      const blocker = next.items.find((i) => i.id === conflict.itemIds[0])
      if (!blocker) continue
      const offsets =
        blocker.id === item.id
          ? separationMoves(box, [zone])
          : separationMoves(zone, [itemFootprint(blocker)])
      enqueue(item, offsets, move)
    }
  }
  return { reason: 'noSpace' }
}
