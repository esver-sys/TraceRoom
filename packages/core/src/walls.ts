import type {
  Corner,
  ModifyWallGroupInput,
  ModifyWallInput,
  SceneDocument,
  SceneItem,
} from '@traceroom/schema'
import {
  EPSILON,
  type Vec2,
  dist,
  getOrientedBoxCorners,
  localToWorld2D,
  normalizeAngleDeg,
  polygonSignedArea,
  quantize,
  radToDeg,
} from './math.js'
import { resolveOpening } from './openings.js'
import {
  type WallGeometry,
  computeWallJoints,
  detectRoomsAndReconcile,
  findRoomContainingPoint,
  getRoomPolygon,
  getWallGeometry,
} from './topology.js'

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

// Called on a private draft only. A new junction can consume space on an
// unchanged neighbouring wall too, so check the final trims before committing.
export function reconcileWallChange(draft: SceneDocument): SceneDocument {
  const result = detectRoomsAndReconcile(draft)
  const { wallTrims } = computeWallJoints(result)
  for (const op of result.openings) {
    const { error } = resolveOpening(result, op, false, wallTrims)
    if (error) throw new Error(`门窗 ${op.id} 无法保留，${error}`)
  }
  for (const item of result.items) {
    const room = findRoomContainingPoint(result, item.transform)
    if (room || !result.floorplan.rooms.some((r) => r.id === item.roomId)) item.roomId = room?.id
  }
  return result
}

function sideOf(g: WallGeometry, p: Vec2) {
  return (p.x - g.start.x) * g.frontNormal.x + (p.y - g.start.y) * g.frontNormal.y
}

function checkIntersections(a: WallGeometry, b: WallGeometry): void {
  const b1 = sideOf(a, b.start)
  const b2 = sideOf(a, b.end)
  const a1 = sideOf(b, a.start)
  const a2 = sideOf(b, a.end)
  if (b1 * b2 < -EPSILON && a1 * a2 < -EPSILON) throw new Error('墙体不能交叉，请先分段绘制')
  if (Math.abs(b1) < EPSILON && Math.abs(b2) < EPSILON) {
    const along = (p: Vec2) => (p.x - a.start.x) * a.tangent.x + (p.y - a.start.y) * a.tangent.y
    const u = along(b.start)
    const v = along(b.end)
    if (Math.min(a.length, Math.max(u, v)) - Math.max(0, Math.min(u, v)) > EPSILON)
      throw new Error('墙体不能重叠')
  }
}

function moveAttachments(doc: SceneDocument, before: WallGeometry, after: WallGeometry): void {
  // Keep distances measured from the fixed end. Parallel translation moves both ends equally.
  const delta = dist(before.end, after.end) < EPSILON ? after.length - before.length : 0
  for (const op of doc.openings) {
    if (op.wallId === before.wall.id) op.offsetCm = quantize(op.offsetCm + delta, 0.5)
  }
  const rotation = radToDeg(
    Math.atan2(after.tangent.y, after.tangent.x) - Math.atan2(before.tangent.y, before.tangent.x),
  )
  for (const item of doc.items) {
    const { host, transform } = item
    if (host.type !== 'wall' || host.wallId !== before.wall.id) continue
    const along =
      (transform.x - before.start.x) * before.tangent.x +
      (transform.y - before.start.y) * before.tangent.y +
      delta
    const normal =
      sideOf(before, transform) +
      ((after.wall.thickness - before.wall.thickness) / 2) * (host.side === 'front' ? 1 : -1)
    transform.x = quantize(after.start.x + along * after.tangent.x + normal * after.frontNormal.x)
    transform.y = quantize(after.start.y + along * after.tangent.y + normal * after.frontNormal.y)
    const previousAngle = transform.rotationDeg
    transform.rotationDeg = normalizeAngleDeg(previousAngle + rotation)
    syncSurfaceChildren(doc, item, transform.rotationDeg - previousAngle)
  }
}

// Shared by the transient 2D preview and the engine. Never mutate the published document.
export function previewWallEdit(doc: SceneDocument, input: ModifyWallInput): SceneDocument {
  const original = getWallGeometry(doc, input.wallId)
  if (!original) throw new Error(`未找到墙体 ${input.wallId}`)
  const next = structuredClone(doc)
  const geom = getWallGeometry(next, input.wallId)
  if (!geom) throw new Error('墙体缺少端点')
  const { start, end, wall, frontNormal, tangent } = geom
  if (input.corner) {
    const target = [start, end].find((c) => c.id === input.corner?.id)
    if (!target) throw new Error('角点不属于该墙体')
    target.x = quantize(input.corner.x)
    target.y = quantize(input.corner.y)
  } else if (input.shiftCm !== undefined) {
    for (const c of [start, end]) {
      c.x = quantize(c.x + input.shiftCm * frontNormal.x)
      c.y = quantize(c.y + input.shiftCm * frontNormal.y)
    }
  } else if (input.lengthCm !== undefined) {
    end.x = quantize(start.x + tangent.x * input.lengthCm)
    end.y = quantize(start.y + tangent.y * input.lengthCm)
  }

  if (input.thickness !== undefined) wall.thickness = input.thickness
  if (input.height !== undefined) wall.height = input.height
  if (input.isStructural !== undefined) wall.isStructural = input.isStructural
  if (input.frontColor !== undefined) wall.frontSurface.color = input.frontColor
  if (input.backColor !== undefined) wall.backSurface.color = input.backColor
  const moved = [start, end].filter(
    (c) => dist(c, c.id === start.id ? original.start : original.end) > EPSILON,
  )
  if (
    moved.length === 0 &&
    wall.thickness === original.wall.thickness &&
    wall.height === original.wall.height
  ) {
    if (
      wall.isStructural === original.wall.isStructural &&
      wall.frontSurface.color === original.wall.frontSurface.color &&
      wall.backSurface.color === original.wall.backSurface.color
    )
      return doc
    return next
  }

  for (const c of moved) {
    if (next.floorplan.corners.some((other) => other.id !== c.id && dist(c, other) < 2)) {
      throw new Error('角点不能重合')
    }
  }
  const walls = next.floorplan.walls.map((w) => {
    const g = getWallGeometry(next, w.id)
    if (!g) throw new Error('墙体端点不能重合')
    return g
  })
  for (const g of walls) {
    if (g.wall !== wall && !moved.includes(g.start) && !moved.includes(g.end)) continue
    if (g.length < 10 - EPSILON) throw new Error('墙体长度至少需要 10 cm')
    for (const other of walls) if (other !== g) checkIntersections(g, other)
    const prior = getWallGeometry(doc, g.wall.id)
    if (prior && (moved.length || prior.wall.thickness !== g.wall.thickness)) {
      moveAttachments(next, prior, g)
    }
  }
  // A large pointer jump must not turn a room inside out or collapse it below the face threshold.
  for (const room of next.floorplan.rooms) {
    if (polygonSignedArea(getRoomPolygon(next, room)) <= 5000)
      throw new Error('移动后房间过小或翻转')
  }
  return reconcileWallChange(next)
}

const COLLINEAR_CROSS_TOL = 0.015
const COLLINEAR_LINE_TOL_CM = 1.5

export interface CollinearWallChain {
  wallIds: string[]
  start: Corner
  end: Corner
  startWallId: string
  endWallId: string
  length: number
  tangent: Vec2
  frontNormal: Vec2
  backNormal: Vec2
  maxThickness: number
  maxHeight: number
}

function areCollinearWalls(a: WallGeometry, b: WallGeometry): boolean {
  const cross = Math.abs(b.tangent.x * a.frontNormal.x + b.tangent.y * a.frontNormal.y)
  if (cross > COLLINEAR_CROSS_TOL) return false
  return (
    Math.abs(sideOf(a, b.start)) <= COLLINEAR_LINE_TOL_CM &&
    Math.abs(sideOf(a, b.end)) <= COLLINEAR_LINE_TOL_CM
  )
}

/**
 * Returns all wall IDs connected to `wallId` that lie along the same continuous straight line,
 * ordered from one outer end to the other.
 */
export function getCollinearWallIds(doc: SceneDocument, wallId: string): string[] {
  const seed = getWallGeometry(doc, wallId)
  if (!seed) return []
  const all = doc.floorplan.walls
    .map((w) => getWallGeometry(doc, w.id))
    .filter((g): g is WallGeometry => g !== undefined)
  const visited = new Set<string>([seed.wall.id])
  const queue: WallGeometry[] = [seed]

  while (queue.length > 0) {
    const cur = queue.pop()
    if (!cur) break
    for (const candidate of all) {
      if (visited.has(candidate.wall.id)) continue
      const sharesCorner =
        candidate.start.id === cur.start.id ||
        candidate.start.id === cur.end.id ||
        candidate.end.id === cur.start.id ||
        candidate.end.id === cur.end.id
      if (sharesCorner && areCollinearWalls(seed, candidate)) {
        visited.add(candidate.wall.id)
        queue.push(candidate)
      }
    }
  }

  const ordered = Array.from(visited)
    .map((id) => getWallGeometry(doc, id))
    .filter((g): g is WallGeometry => g !== undefined)
    .map((g) => {
      const pStart =
        (g.start.x - seed.start.x) * seed.tangent.x + (g.start.y - seed.start.y) * seed.tangent.y
      const pEnd =
        (g.end.x - seed.start.x) * seed.tangent.x + (g.end.y - seed.start.y) * seed.tangent.y
      return { id: g.wall.id, mid: (pStart + pEnd) / 2 }
    })
    .sort((u, v) => u.mid - v.mid)
  return ordered.map((item) => item.id)
}

/**
 * Computes combined outer-endpoint geometry when `wallIds` form a single continuous collinear chain.
 */
export function getCollinearChainGeometry(
  doc: SceneDocument,
  wallIds: readonly string[],
): CollinearWallChain | undefined {
  const uniqueIds = Array.from(new Set(wallIds))
  if (uniqueIds.length === 0) return undefined
  const geoms = uniqueIds
    .map((id) => getWallGeometry(doc, id))
    .filter((g): g is WallGeometry => g !== undefined)
  if (geoms.length !== uniqueIds.length) return undefined
  const seed = geoms[0]
  if (!seed) return undefined

  for (const g of geoms) {
    if (!areCollinearWalls(seed, g)) return undefined
  }

  const proj = (c: Corner) =>
    (c.x - seed.start.x) * seed.tangent.x + (c.y - seed.start.y) * seed.tangent.y

  const segments = geoms
    .map((g) => {
      const ps = proj(g.start)
      const pe = proj(g.end)
      return ps <= pe
        ? { geom: g, low: g.start, high: g.end, pLow: ps, pHigh: pe }
        : { geom: g, low: g.end, high: g.start, pLow: pe, pHigh: ps }
    })
    .sort((a, b) => a.pLow - b.pLow)

  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1]
    const curr = segments[i]
    if (!prev || !curr || prev.high.id !== curr.low.id) return undefined
  }

  const first = segments[0]
  const last = segments[segments.length - 1]
  if (!first || !last) return undefined
  const start = first.low
  const end = last.high
  const length = dist(start, end)
  if (length < EPSILON) return undefined
  const tx = (end.x - start.x) / length
  const ty = (end.y - start.y) / length
  return {
    wallIds: segments.map((s) => s.geom.wall.id),
    start,
    end,
    startWallId: first.geom.wall.id,
    endWallId: last.geom.wall.id,
    length,
    tangent: { x: tx, y: ty },
    frontNormal: { x: -ty, y: tx },
    backNormal: { x: ty, y: -tx },
    maxThickness: Math.max(...segments.map((s) => s.geom.wall.thickness)),
    maxHeight: Math.max(...segments.map((s) => s.geom.wall.height)),
  }
}

export function isCollinearWallGroup(doc: SceneDocument, wallIds: readonly string[]): boolean {
  return getCollinearChainGeometry(doc, wallIds) !== undefined
}

/**
 * Atomically previews edits across multiple selected walls (collinear translation/total length,
 * or shared height/thickness/structural/surface finishes).
 */
export function previewWallGroupEdit(
  doc: SceneDocument,
  input: ModifyWallGroupInput,
): SceneDocument {
  const uniqueIds = Array.from(new Set(input.wallIds))
  if (uniqueIds.length === 0) throw new Error('请至少选择一段墙体')
  const firstId = uniqueIds[0]
  if (uniqueIds.length === 1 && firstId) {
    return previewWallEdit(doc, {
      wallId: firstId,
      ...(input.lengthCm !== undefined ? { lengthCm: input.lengthCm } : {}),
      ...(input.shiftCm !== undefined ? { shiftCm: input.shiftCm } : {}),
      ...(input.thickness !== undefined ? { thickness: input.thickness } : {}),
      ...(input.height !== undefined ? { height: input.height } : {}),
      ...(input.isStructural !== undefined ? { isStructural: input.isStructural } : {}),
      ...(input.frontColor !== undefined ? { frontColor: input.frontColor } : {}),
      ...(input.backColor !== undefined ? { backColor: input.backColor } : {}),
    })
  }

  const chain = getCollinearChainGeometry(doc, uniqueIds)
  if ((input.shiftCm !== undefined || input.lengthCm !== undefined) && !chain) {
    throw new Error('只有共线墙体支持整体平移或调总长')
  }

  const next = structuredClone(doc)
  const targetSet = new Set(uniqueIds)
  const targetWalls = next.floorplan.walls.filter((w) => targetSet.has(w.id))
  if (targetWalls.length !== uniqueIds.length) throw new Error('部分选中墙体不存在')

  const cornerMap = new Map(next.floorplan.corners.map((c) => [c.id, c]))
  const origCornerMap = new Map(doc.floorplan.corners.map((c) => [c.id, c]))
  const refNormal = chain?.frontNormal ?? getWallGeometry(doc, uniqueIds[0] ?? '')?.frontNormal

  if (input.shiftCm !== undefined && chain) {
    const cornerIds = new Set<string>()
    for (const w of targetWalls) {
      cornerIds.add(w.startId)
      cornerIds.add(w.endId)
    }
    for (const cid of cornerIds) {
      const c = cornerMap.get(cid)
      if (!c) continue
      c.x = quantize(c.x + input.shiftCm * chain.frontNormal.x)
      c.y = quantize(c.y + input.shiftCm * chain.frontNormal.y)
    }
  } else if (input.lengthCm !== undefined && chain) {
    const endCorner = cornerMap.get(chain.end.id)
    if (!endCorner) throw new Error('墙体缺少端点')
    endCorner.x = quantize(chain.start.x + chain.tangent.x * input.lengthCm)
    endCorner.y = quantize(chain.start.y + chain.tangent.y * input.lengthCm)
  }

  let geometryChanged = false
  let styleChanged = false

  for (const w of targetWalls) {
    const orig = doc.floorplan.walls.find((ow) => ow.id === w.id)
    const origGeom = getWallGeometry(doc, w.id)
    const reversed =
      refNormal && origGeom
        ? origGeom.frontNormal.x * refNormal.x + origGeom.frontNormal.y * refNormal.y < 0
        : false
    if (input.thickness !== undefined && w.thickness !== input.thickness) {
      w.thickness = input.thickness
      geometryChanged = true
    }
    if (input.height !== undefined && w.height !== input.height) {
      w.height = input.height
      geometryChanged = true
    }
    if (input.isStructural !== undefined && w.isStructural !== input.isStructural) {
      w.isStructural = input.isStructural
      styleChanged = true
    }
    if (input.frontColor !== undefined) {
      const side = reversed ? w.backSurface : w.frontSurface
      if (side.color !== input.frontColor) {
        side.color = input.frontColor
        styleChanged = true
      }
    }
    if (input.backColor !== undefined) {
      const side = reversed ? w.frontSurface : w.backSurface
      if (side.color !== input.backColor) {
        side.color = input.backColor
        styleChanged = true
      }
    }
    if (orig && (orig.thickness !== w.thickness || orig.height !== w.height)) {
      geometryChanged = true
    }
  }

  const moved = next.floorplan.corners.filter((c) => {
    const oc = origCornerMap.get(c.id)
    return oc ? dist(c, oc) > EPSILON : false
  })

  if (moved.length === 0 && !geometryChanged) {
    return styleChanged ? next : doc
  }

  for (const c of moved) {
    if (next.floorplan.corners.some((other) => other.id !== c.id && dist(c, other) < 2)) {
      throw new Error('角点不能重合')
    }
  }

  const movedIds = new Set(moved.map((c) => c.id))
  const walls = next.floorplan.walls.map((w) => {
    const g = getWallGeometry(next, w.id)
    if (!g) throw new Error('墙体端点不能重合')
    return g
  })

  for (const g of walls) {
    if (!targetSet.has(g.wall.id) && !movedIds.has(g.start.id) && !movedIds.has(g.end.id)) continue
    if (g.length < 10 - EPSILON) throw new Error('墙体长度至少需要 10 cm')
    for (const other of walls) if (other !== g) checkIntersections(g, other)
    const prior = getWallGeometry(doc, g.wall.id)
    if (
      prior &&
      (movedIds.has(g.start.id) ||
        movedIds.has(g.end.id) ||
        prior.wall.thickness !== g.wall.thickness)
    ) {
      moveAttachments(next, prior, g)
    }
  }

  for (const room of next.floorplan.rooms) {
    if (polygonSignedArea(getRoomPolygon(next, room)) <= 5000)
      throw new Error('移动后房间过小或翻转')
  }
  return reconcileWallChange(next)
}
