import {
  type CollinearWallChain,
  type Vec2,
  type WallGeometry,
  dist,
  getWallGeometry,
  pointToSegmentDistance,
  quantize,
  radToDeg,
} from '@traceroom/core'
import type { Corner, ModifyWallInput, Opening, SceneDocument } from '@traceroom/schema'

type WallEntries = readonly { geom: WallGeometry }[]

const SNAP_45_RAD = Math.PI / 4
const CORNER_SNAP_ANGLE_DEG = 5.5
const DEFAULT_CORNER_SNAP_PERP_CM = 14

export interface WallDragOptions {
  walls?: WallEntries
  freeAngle?: boolean
  snapToleranceCm?: number
}

export interface CornerSnapResult {
  point: Vec2
  snapped: boolean
  angleDeg: number
}

export function normalizeWallAngleDeg(dx: number, dy: number): number {
  const deg = radToDeg(Math.atan2(dy, dx))
  const normalized = ((deg % 180) + 180) % 180
  return normalized >= 179.95 ? 0 : quantize(normalized, 0.1)
}

export function snapDrawAngle(anchor: Vec2, raw: Vec2, freeAngle: boolean, gridStep = 10): Vec2 {
  const qx = quantize(raw.x, gridStep)
  const qy = quantize(raw.y, gridStep)
  if (freeAngle) return { x: qx, y: qy }

  const dx = qx - anchor.x
  const dy = qy - anchor.y
  if (Math.hypot(dx, dy) < 10) return { x: qx, y: qy }

  const theta = Math.atan2(dy, dx)
  const k = Math.round(theta / SNAP_45_RAD)
  const target = k * SNAP_45_RAD
  const diffDeg = Math.abs(radToDeg(theta - target))
  const axis = ((k % 4) + 4) % 4

  if (axis === 0 && diffDeg <= 12) return { x: qx, y: anchor.y }
  if (axis === 2 && diffDeg <= 12) return { x: anchor.x, y: qy }
  if ((axis === 1 || axis === 3) && diffDeg <= 9) {
    const sx = Math.cos(target) >= 0 ? 1 : -1
    const sy = Math.sin(target) >= 0 ? 1 : -1
    const step = quantize((dx * sx + dy * sy) / 2, gridStep)
    if (step >= gridStep) {
      return {
        x: quantize(anchor.x + sx * step, 0.5),
        y: quantize(anchor.y + sy * step, 0.5),
      }
    }
  }
  return { x: qx, y: qy }
}

export function snapCornerPoint(
  raw: Vec2,
  anchors: readonly Vec2[],
  primaryAnchor: Vec2,
  maxPerpCm = DEFAULT_CORNER_SNAP_PERP_CM,
  maxAngleDeg = CORNER_SNAP_ANGLE_DEG,
): CornerSnapResult {
  let bestH: { y: number; perp: number } | null = null
  let bestV: { x: number; perp: number } | null = null
  let bestDiag: { point: Vec2; perp: number } | null = null

  for (const a of anchors) {
    const dx = raw.x - a.x
    const dy = raw.y - a.y
    if (Math.hypot(dx, dy) < 5) continue

    const theta = Math.atan2(dy, dx)
    const k = Math.round(theta / SNAP_45_RAD)
    const target = k * SNAP_45_RAD
    const diffDeg = Math.abs(radToDeg(theta - target))
    if (diffDeg > maxAngleDeg) continue

    const axis = ((k % 4) + 4) % 4
    if (axis === 0) {
      const perp = Math.abs(dy)
      if (perp <= maxPerpCm && (!bestH || perp < bestH.perp)) {
        bestH = { y: quantize(a.y, 0.5), perp }
      }
    } else if (axis === 2) {
      const perp = Math.abs(dx)
      if (perp <= maxPerpCm && (!bestV || perp < bestV.perp)) {
        bestV = { x: quantize(a.x, 0.5), perp }
      }
    } else {
      const sx = Math.cos(target) >= 0 ? 1 : -1
      const sy = Math.sin(target) >= 0 ? 1 : -1
      const perp = Math.abs(-dx * sy + dy * sx) / Math.SQRT2
      const step = quantize((dx * sx + dy * sy) / 2, 0.5)
      if (step >= 8 && perp <= maxPerpCm && (!bestDiag || perp < bestDiag.perp)) {
        bestDiag = {
          point: {
            x: quantize(a.x + sx * step, 0.5),
            y: quantize(a.y + sy * step, 0.5),
          },
          perp,
        }
      }
    }
  }

  let point: Vec2 = { x: quantize(raw.x, 0.5), y: quantize(raw.y, 0.5) }
  let snapped = false

  if (bestH && bestV) {
    point = { x: bestV.x, y: bestH.y }
    snapped = true
  } else {
    const candidates: Array<{ point: Vec2; perp: number; orthogonal: boolean }> = []
    if (bestH) {
      candidates.push({
        point: { x: quantize(raw.x, 0.5), y: bestH.y },
        perp: bestH.perp,
        orthogonal: true,
      })
    }
    if (bestV) {
      candidates.push({
        point: { x: bestV.x, y: quantize(raw.y, 0.5) },
        perp: bestV.perp,
        orthogonal: true,
      })
    }
    if (bestDiag) {
      candidates.push({ point: bestDiag.point, perp: bestDiag.perp, orthogonal: false })
    }
    candidates.sort((a, b) => {
      if (Math.abs(a.perp - b.perp) <= 1 && a.orthogonal !== b.orthogonal) {
        return a.orthogonal ? -1 : 1
      }
      return a.perp - b.perp
    })
    const best = candidates[0]
    if (best) {
      point = best.point
      snapped = true
    }
  }

  const angleDeg = normalizeWallAngleDeg(point.x - primaryAnchor.x, point.y - primaryAnchor.y)
  return { point, snapped, angleDeg }
}

function collectCornerAnchors(
  geom: WallGeometry,
  corner: Corner,
  walls?: WallEntries,
): { primary: Vec2; anchors: Vec2[] } {
  const primary = corner.id === geom.start.id ? geom.end : geom.start
  const anchors: Vec2[] = [primary]
  if (walls) {
    for (const entry of walls) {
      const g = entry.geom
      let other: Vec2 | null = null
      if (g.start.id === corner.id) other = g.end
      else if (g.end.id === corner.id) other = g.start
      if (other && anchors.every((existing) => dist(existing, other) > 0.5)) {
        anchors.push(other)
      }
    }
  }
  return { primary, anchors }
}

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

// Only free endpoints may snap. A shared vertex already controls all
// incident walls, and a freshly detached end must be able to pull away.
export function snapWallEnd(
  walls: WallEntries,
  geom: WallGeometry,
  corner: Corner,
  point: Vec2,
  margin: number,
) {
  const others = walls.filter(({ geom: g }) => g.wall.id !== geom.wall.id)
  if (others.some(({ geom: g }) => g.start.id === corner.id || g.end.id === corner.id)) return
  const hit = nearestWall(others, point, margin)
  if (!hit) return
  const { start, end, length } = hit.geom
  if (dist(corner, start) < 0.1 || dist(corner, end) < 0.1) return
  // Prefer an existing junction over leaving a very short sliver beside it.
  const p =
    hit.offsetCm < 10
      ? start
      : length - hit.offsetCm < 10
        ? end
        : pointToSegmentDistance(point, start, end).closest
  const fixed = corner.id === geom.start.id ? geom.end : geom.start
  if (dist(p, fixed) < 10) return
  return { x: quantize(p.x), y: quantize(p.y) }
}

export function wallDragInputWithMeta(
  geom: WallGeometry,
  origin: Vec2,
  pt: Vec2,
  corner?: Corner,
  options?: WallDragOptions,
): { input: ModifyWallInput; snapped?: boolean; angleDeg?: number } {
  const dx = pt.x - origin.x
  const dy = pt.y - origin.y
  const wallId = geom.wall.id
  if (!corner) {
    return {
      input: {
        wallId,
        shiftCm: quantize(dx * geom.frontNormal.x + dy * geom.frontNormal.y, 0.5),
      },
    }
  }

  const raw: Vec2 = { x: corner.x + dx, y: corner.y + dy }
  const { primary, anchors } = collectCornerAnchors(geom, corner, options?.walls)
  if (options?.freeAngle) {
    const point = { x: quantize(raw.x, 0.5), y: quantize(raw.y, 0.5) }
    return {
      input: { wallId, corner: { id: corner.id, x: point.x, y: point.y } },
      snapped: false,
      angleDeg: normalizeWallAngleDeg(point.x - primary.x, point.y - primary.y),
    }
  }

  const snap = snapCornerPoint(
    raw,
    anchors,
    primary,
    options?.snapToleranceCm ?? DEFAULT_CORNER_SNAP_PERP_CM,
  )
  const joint =
    options?.walls &&
    snapWallEnd(options.walls, geom, corner, snap.point, (options.snapToleranceCm ?? 12) / 2)
  const point = joint ?? snap.point
  return {
    input: { wallId, corner: { id: corner.id, x: point.x, y: point.y } },
    snapped: Boolean(joint) || snap.snapped,
    angleDeg: normalizeWallAngleDeg(point.x - primary.x, point.y - primary.y),
  }
}

export function wallDragInput(
  geom: WallGeometry,
  origin: Vec2,
  pt: Vec2,
  corner?: Corner,
  options?: WallDragOptions,
): ModifyWallInput {
  return wallDragInputWithMeta(geom, origin, pt, corner, options).input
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
    if (opening.catalogId === 'door_single') {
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
    } else if (opening.catalogId === 'door_double') {
      const radius = Math.max(16, (opening.width - 8) / 2)
      const normal = (opening.swing?.side === 'back' ? -y : y) - half
      if (normal >= 0 && normal <= radius + pad) {
        for (const along of [opening.width / 2 - 4 + x, opening.width / 2 - 4 - x]) {
          if (
            along >= -pad &&
            (along <= 4 + pad || Math.abs(Math.hypot(along, normal) - radius) <= pad)
          ) {
            return { opening, geom, grabOffset: x }
          }
        }
      }
    }
  }
}

// A shared corner needs exactly one handle. Editing either incident wall
// updates every adjoining segment through the engine's corner ID.
export function wallCornerHandles(
  doc: SceneDocument,
  ids: readonly string[],
  chain: CollinearWallChain | undefined,
  displayHeight: (id: string, height: number) => number,
) {
  const geoms = ids.map((id) => getWallGeometry(doc, id)).filter((g): g is WallGeometry => !!g)
  const seed = geoms[0]
  if (!seed) return []
  const corners = new Map<string, { geom: WallGeometry; corner: Corner; planeY: number }>()
  const pending = new Set(geoms)
  function visit(geom: WallGeometry) {
    pending.delete(geom)
    const planeY = displayHeight(geom.wall.id, geom.wall.height)
    for (const corner of [geom.start, geom.end]) {
      if ((corners.get(corner.id)?.planeY ?? -1) < planeY)
        corners.set(corner.id, { geom, corner, planeY })
    }
  }
  visit(seed)
  while (pending.size) {
    const count = pending.size
    for (const g of pending) if (corners.has(g.start.id) || corners.has(g.end.id)) visit(g)
    if (count === pending.size) return []
  }
  if (chain) {
    const planeY = Math.max(...Array.from(corners.values(), (h) => h.planeY))
    for (const id of [chain.start.id, chain.end.id]) {
      const h = corners.get(id)
      if (h) h.planeY = planeY
    }
  }
  return [...corners.values()]
}
