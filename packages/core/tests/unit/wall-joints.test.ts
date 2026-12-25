import { describe, expect, it } from 'vitest'
import {
  TraceRoomEngine,
  type Vec2,
  computeWallJoints,
  createStarterStudioDoc,
  dist,
  polygonSignedArea,
} from '../../src/index.js'

function segmentsProperlyIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const cross = (p: Vec2, q: Vec2, r: Vec2) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  const d1 = cross(a, b, c)
  const d2 = cross(a, b, d)
  const d3 = cross(c, d, a)
  const d4 = cross(c, d, b)
  return d1 * d2 < -1e-4 && d3 * d4 < -1e-4
}

function hasSelfIntersection(poly: readonly Vec2[]): boolean {
  const n = poly.length
  for (let i = 0; i < n; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % n]
    if (!a || !b) continue
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const c = poly[j]
      const d = poly[(j + 1) % n]
      if (!c || !d) continue
      if (segmentsProperlyIntersect(a, b, c, d)) return true
    }
  }
  return false
}

describe('Wall joints', () => {
  it('computes watertight non-overlapping L-corner and T-junction wall joints', () => {
    const doc = createStarterStudioDoc()
    const joints = computeWallJoints(doc)

    // 45sqm two-room studio has 6 corners (4 L-corners + 2 T-junctions)
    expect(joints.cornerJoints).toHaveLength(6)
    for (const cj of joints.cornerJoints) {
      expect(cj.polygon.length).toBeGreaterThanOrEqual(4)
      expect(hasSelfIntersection(cj.polygon)).toBe(false)
      const exposedEdges = cj.edges.filter((e) => !e.attachedWallId)
      const attachedEdges = cj.edges.filter((e) => Boolean(e.attachedWallId))
      expect(attachedEdges.length).toBe(cj.incidentWallIds.length)
      expect(exposedEdges.length).toBeGreaterThanOrEqual(1)
    }

    // Every wall in the closed two-room graph is trimmed by half-thickness (9cm) at both ends
    for (const wall of doc.floorplan.walls) {
      const trim = joints.wallTrims.get(wall.id)
      expect(trim).toBeDefined()
      expect(trim?.trimStart).toBeCloseTo(wall.thickness / 2, 1)
      expect(trim?.trimEnd).toBeCloseTo(wall.thickness / 2, 1)
    }
  })

  it('produces clean watertight miter joints on acute (~25 deg) triangular corners without folding', () => {
    const engine = new TraceRoomEngine()
    // Build a triangular room with a ~25 deg acute corner at (440, 200)
    engine.addWall(0, 100, 0, 300)
    engine.addWall(0, 100, 440, 200)
    engine.addWall(0, 300, 440, 200)
    const doc = engine.getDocument()
    const joints = computeWallJoints(doc)

    expect(joints.cornerJoints).toHaveLength(3)
    const tipCorner = doc.floorplan.corners.find((c) => Math.abs(c.x - 440) < 1)
    if (!tipCorner) throw new Error('Expected acute tip corner')
    const tipJoint = joints.cornerJoints.find((cj) => cj.cornerId === tipCorner.id)
    if (!tipJoint) throw new Error('Expected joint for acute corner')

    // All corners must be simple non-self-intersecting polygons
    for (const cj of joints.cornerJoints) {
      expect(hasSelfIntersection(cj.polygon)).toBe(false)
      expect(Math.abs(polygonSignedArea(cj.polygon))).toBeGreaterThan(20)
    }

    // At ~25.6 deg: exact inner trim is halfT / tan(halfAngle)
    const sampleWall = doc.floorplan.walls.find((x) => tipJoint.incidentWallIds.includes(x.id))
    const halfT = (sampleWall?.thickness ?? 14) / 2
    const halfAngle = Math.atan2(100, 440)
    const expectedTrim = halfT / Math.tan(halfAngle)
    const expectedOuterDist = halfT / Math.sin(halfAngle)
    for (const wid of tipJoint.incidentWallIds) {
      const w = doc.floorplan.walls.find((x) => x.id === wid)
      const trim = joints.wallTrims.get(wid)
      if (!w || !trim) throw new Error('Expected incident wall trim')
      const tipTrim = w.startId === tipCorner.id ? trim.trimStart : trim.trimEnd
      expect(tipTrim).toBeCloseTo(expectedTrim, 1)
    }

    // Outer tip vertex lies symmetrically on the bisector at x = 440 + halfT / sin(halfAngle)
    const outerTip = tipJoint.polygon.reduce((best, p) => (p.x > best.x ? p : best))
    expect(outerTip.x).toBeCloseTo(440 + expectedOuterDist, 1)
    expect(outerTip.y).toBeCloseTo(200, 1)
    expect(tipJoint.polygon).toHaveLength(4)
  })

  it('applies a symmetric bevel without self-intersection on extreme (<15 deg) acute corners', () => {
    const engine = new TraceRoomEngine()
    // ~10 deg ultra-acute vertex at (1000, 200)
    engine.addWall(0, 112, 0, 288)
    engine.addWall(0, 112, 1000, 200)
    engine.addWall(0, 288, 1000, 200)
    const doc = engine.getDocument()
    const joints = computeWallJoints(doc)

    const tipCorner = doc.floorplan.corners.find((c) => Math.abs(c.x - 1000) < 1)
    if (!tipCorner) throw new Error('Expected ultra-acute tip corner')
    const tipJoint = joints.cornerJoints.find((cj) => cj.cornerId === tipCorner.id)
    if (!tipJoint) throw new Error('Expected joint for ultra-acute corner')

    const sampleWall = doc.floorplan.walls.find((x) => tipJoint.incidentWallIds.includes(x.id))
    const halfT = (sampleWall?.thickness ?? 14) / 2
    const miterLimit = halfT * 6

    expect(hasSelfIntersection(tipJoint.polygon)).toBe(false)
    // Symmetric bevel caps the outer spike at miterLimit (6 * halfT), producing 5 vertices
    expect(tipJoint.polygon).toHaveLength(5)
    const outerVerts = tipJoint.polygon.filter((p) => p.x > 1000)
    expect(outerVerts).toHaveLength(2)
    expect(outerVerts[0]?.x).toBeCloseTo(1000 + miterLimit, 1)
    expect(outerVerts[1]?.x).toBeCloseTo(1000 + miterLimit, 1)
    // Symmetric across y = 200
    expect(Math.abs((outerVerts[0]?.y ?? 0) - 200)).toBeCloseTo(
      Math.abs((outerVerts[1]?.y ?? 0) - 200),
      1,
    )
    expect(dist(outerVerts[0] ?? { x: 0, y: 0 }, outerVerts[1] ?? { x: 0, y: 0 })).toBeGreaterThan(
      2,
    )
  })
})
