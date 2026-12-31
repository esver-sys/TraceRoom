import type { Corner, SceneDocument } from '@traceroom/schema'
import { EPSILON, type Vec2, dist } from '../geometry/math.js'
import { type WallGeometry, getWallGeometry, sideOf } from './topology/queries.js'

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
      if (
        sharesCorner &&
        candidate.wall.kind === seed.wall.kind &&
        areCollinearWalls(seed, candidate)
      ) {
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
