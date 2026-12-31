import type { SceneDocument, Wall } from '@traceroom/schema'
import { EPSILON, type Vec2, dist, polygonSignedArea } from '../geometry/math.js'
import { isWallDivider } from './topology/queries.js'
import { getCornerMap } from './topology/queries.js'

export interface WallTrimSpan {
  wallId: string
  trimStart: number
  trimEnd: number
  hasStartJoint: boolean
  hasEndJoint: boolean
}

export interface CornerJointEdge {
  a: Vec2
  b: Vec2
  /** Wall ID if this edge is an interior butt-seam against a wall; undefined if exposed exterior face */
  attachedWallId?: string | undefined
}

export interface CornerJoint {
  cornerId: string
  polygon: Vec2[]
  edges: CornerJointEdge[]
  incidentWallIds: string[]
  height: number
  isStructural: boolean
  color: string
}

export interface WallJointSolution {
  wallTrims: Map<string, WallTrimSpan>
  cornerJoints: CornerJoint[]
}

function intersectLines2D(p1: Vec2, d1: Vec2, p2: Vec2, d2: Vec2): Vec2 | null {
  const cross = d1.x * d2.y - d1.y * d2.x
  if (Math.abs(cross) < 1e-4) return null
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const t = (dx * d2.y - dy * d2.x) / cross
  return { x: p1.x + t * d1.x, y: p1.y + t * d1.y }
}

/**
 * Computes mathematically watertight, non-overlapping wall end trims and exact corner joint
 * core polygons for all L-corners, T-junctions, X-junctions, and arbitrary angles.
 */
export function computeWallJoints(doc: SceneDocument): WallJointSolution {
  const cornerMap = getCornerMap(doc)
  const wallTrims = new Map<string, WallTrimSpan>()
  for (const w of doc.floorplan.walls) {
    wallTrims.set(w.id, {
      wallId: w.id,
      trimStart: 0,
      trimEnd: 0,
      hasStartJoint: false,
      hasEndJoint: false,
    })
  }

  interface IncidentWall {
    wall: Wall
    isStart: boolean
    dir: Vec2
    angle: number
    halfT: number
    /** Normal rotating toward increasing angle (+X -> +Y) */
    nPlus: Vec2
    /** Normal rotating toward decreasing angle */
    nMinus: Vec2
  }

  const cornerJoints: CornerJoint[] = []

  for (const corner of doc.floorplan.corners) {
    const incident: IncidentWall[] = []
    for (const wall of doc.floorplan.walls) {
      if (isWallDivider(wall)) continue
      if (wall.startId !== corner.id && wall.endId !== corner.id) continue
      const otherId = wall.startId === corner.id ? wall.endId : wall.startId
      const other = cornerMap.get(otherId)
      if (!other) continue
      const len = dist(corner, other)
      if (len < EPSILON) continue
      const ux = (other.x - corner.x) / len
      const uy = (other.y - corner.y) / len
      incident.push({
        wall,
        isStart: wall.startId === corner.id,
        dir: { x: ux, y: uy },
        angle: Math.atan2(uy, ux),
        halfT: wall.thickness / 2,
        nPlus: { x: -uy, y: ux },
        nMinus: { x: uy, y: -ux },
      })
    }

    if (incident.length < 2) continue
    incident.sort((a, b) => a.angle - b.angle)
    const k = incident.length

    // 1. Compute exact sector junction points between wall i (nPlus side) and wall (i+1)%k (nMinus side).
    //    - Concave/interior sectors (< 180°): always use true inner intersection so both walls trim cleanly.
    //    - Collinear sectors (~180°): join directly (or step cleanly when wall thicknesses differ).
    //    - Convex/exterior reflex sectors (> 180°): use exact miter up to miterLimit, then symmetric bevel
    //      perpendicular to the outer bisector so acute corners never fold or self-intersect.
    interface SectorJunction {
      points: Vec2[]
      isInterior: boolean
      projCurr: number
      projNext: number
    }
    const sectors: SectorJunction[] = []
    for (let i = 0; i < k; i++) {
      const curr = incident[i]
      const next = incident[(i + 1) % k]
      if (!curr || !next) continue

      const pA: Vec2 = {
        x: corner.x + curr.nPlus.x * curr.halfT,
        y: corner.y + curr.nPlus.y * curr.halfT,
      }
      const pB: Vec2 = {
        x: corner.x + next.nMinus.x * next.halfT,
        y: corner.y + next.nMinus.y * next.halfT,
      }

      let sectorAngle = next.angle - curr.angle
      if (sectorAngle <= EPSILON) sectorAngle += Math.PI * 2
      const maxH = Math.max(curr.halfT, next.halfT)

      if (Math.abs(sectorAngle - Math.PI) < 1e-3) {
        const pts = dist(pA, pB) > 0.2 ? [pA, pB] : [pA]
        sectors.push({ points: pts, isInterior: false, projCurr: 0, projNext: 0 })
        continue
      }

      const hit = intersectLines2D(pA, curr.dir, pB, next.dir)
      if (sectorAngle < Math.PI) {
        if (hit) {
          const projCurr = (hit.x - corner.x) * curr.dir.x + (hit.y - corner.y) * curr.dir.y
          const projNext = (hit.x - corner.x) * next.dir.x + (hit.y - corner.y) * next.dir.y
          sectors.push({ points: [hit], isInterior: true, projCurr, projNext })
        } else {
          const pts = dist(pA, pB) > 0.2 ? [pA, pB] : [pA]
          sectors.push({ points: pts, isInterior: true, projCurr: 0, projNext: 0 })
        }
        continue
      }

      // Reflex / exterior sector (> 180°): outer corner of an acute or obtuse turn.
      const miterLimit = maxH * 6
      if (hit) {
        const hitDist = dist(corner, hit)
        if (hitDist <= miterLimit) {
          const projCurr = (hit.x - corner.x) * curr.dir.x + (hit.y - corner.y) * curr.dir.y
          const projNext = (hit.x - corner.x) * next.dir.x + (hit.y - corner.y) * next.dir.y
          sectors.push({ points: [hit], isInterior: false, projCurr, projNext })
        } else {
          // Symmetric bevel: cut perpendicular to the corner->hit outer bisector at miterLimit.
          const bx = (hit.x - corner.x) / hitDist
          const by = (hit.y - corner.y) / hitDist
          const cutOrigin: Vec2 = {
            x: corner.x + bx * miterLimit,
            y: corner.y + by * miterLimit,
          }
          const cutDir: Vec2 = { x: -by, y: bx }
          const bevA = intersectLines2D(pA, curr.dir, cutOrigin, cutDir)
          const bevB = intersectLines2D(pB, next.dir, cutOrigin, cutDir)
          const pts: Vec2[] = []
          if (bevA) pts.push(bevA)
          if (bevB && (!bevA || dist(bevA, bevB) > 0.2)) pts.push(bevB)
          if (pts.length === 0) pts.push(pA, pB)
          const projCurr = Math.max(
            ...pts.map((p) => (p.x - corner.x) * curr.dir.x + (p.y - corner.y) * curr.dir.y),
          )
          const projNext = Math.max(
            ...pts.map((p) => (p.x - corner.x) * next.dir.x + (p.y - corner.y) * next.dir.y),
          )
          sectors.push({ points: pts, isInterior: false, projCurr, projNext })
        }
      } else {
        const pts = dist(pA, pB) > 0.2 ? [pA, pB] : [pA]
        sectors.push({ points: pts, isInterior: false, projCurr: 0, projNext: 0 })
      }
    }

    // 2. Compute exact trim distance for each incident wall so it stops cleanly outside the corner core
    const trims: number[] = []
    for (let i = 0; i < k; i++) {
      const curr = incident[i]
      const secPlus = sectors[i]
      const secMinus = sectors[(i - 1 + k) % k]
      if (!curr || !secPlus || !secMinus) {
        trims.push(0)
        continue
      }
      const other = cornerMap.get(curr.isStart ? curr.wall.endId : curr.wall.startId)
      const wallLen = other ? dist(corner, other) : 0
      const rawTrim = Math.max(0, secPlus.projCurr, secMinus.projNext)
      const clampedTrim = Math.min(rawTrim, Math.max(0, wallLen / 2 - 2))
      trims.push(clampedTrim)

      const span = wallTrims.get(curr.wall.id)
      if (span) {
        if (curr.isStart) {
          span.trimStart = clampedTrim
          span.hasStartJoint = true
        } else {
          span.trimEnd = clampedTrim
          span.hasEndJoint = true
        }
      }
    }

    // 3. Build corner core polygon + track attached wall seams vs exposed exterior edges
    const rawEdges: CornerJointEdge[] = []
    const polyVerts: Vec2[] = []

    const pushVert = (p: Vec2) => {
      const prev = polyVerts[polyVerts.length - 1]
      if (!prev || dist(prev, p) > 0.2) {
        polyVerts.push(p)
      }
    }

    for (let i = 0; i < k; i++) {
      const curr = incident[i]
      const next = incident[(i + 1) % k]
      const trimCurr = trims[i] ?? 0
      const trimNext = trims[(i + 1) % k] ?? 0
      const sector = sectors[i]
      if (!curr || !next || !sector) continue

      const tMinus: Vec2 = {
        x: corner.x + curr.dir.x * trimCurr + curr.nMinus.x * curr.halfT,
        y: corner.y + curr.dir.y * trimCurr + curr.nMinus.y * curr.halfT,
      }
      const tPlus: Vec2 = {
        x: corner.x + curr.dir.x * trimCurr + curr.nPlus.x * curr.halfT,
        y: corner.y + curr.dir.y * trimCurr + curr.nPlus.y * curr.halfT,
      }
      const nextMinus: Vec2 = {
        x: corner.x + next.dir.x * trimNext + next.nMinus.x * next.halfT,
        y: corner.y + next.dir.y * trimNext + next.nMinus.y * next.halfT,
      }

      pushVert(tMinus)
      pushVert(tPlus)
      if (dist(tMinus, tPlus) > 0.2) {
        rawEdges.push({ a: tMinus, b: tPlus, attachedWallId: curr.wall.id })
      }

      // Skip interior miter point if extreme acuteness caused either wall trim to clamp before it
      const useSectorPoints =
        !sector.isInterior ||
        (sector.projCurr <= trimCurr + 0.5 && sector.projNext <= trimNext + 0.5)

      let prevPt = tPlus
      if (useSectorPoints) {
        for (const pt of sector.points) {
          if (dist(prevPt, pt) > 0.2) {
            pushVert(pt)
            rawEdges.push({ a: prevPt, b: pt })
            prevPt = pt
          }
        }
      }
      if (dist(prevPt, nextMinus) > 0.2) {
        rawEdges.push({ a: prevPt, b: nextMinus })
      }
    }

    if (polyVerts.length >= 2) {
      const first = polyVerts[0]
      const last = polyVerts[polyVerts.length - 1]
      if (first && last && dist(first, last) <= 0.2) {
        polyVerts.pop()
      }
    }

    const area = Math.abs(polygonSignedArea(polyVerts))
    if (polyVerts.length >= 3 && area > 4) {
      const maxH = Math.max(...incident.map((inc) => inc.wall.height))
      const isStructural = incident.some((inc) => inc.wall.isStructural)
      const firstWall = incident[0]?.wall
      cornerJoints.push({
        cornerId: corner.id,
        polygon: polyVerts,
        edges: rawEdges,
        incidentWallIds: incident.map((inc) => inc.wall.id),
        height: maxH,
        isStructural,
        color: firstWall?.frontSurface.color ?? '#F5F2EB',
      })
    }
  }

  return { wallTrims, cornerJoints }
}
