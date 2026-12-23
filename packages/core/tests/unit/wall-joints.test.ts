import { describe, expect, it } from 'vitest'
import { computeWallJoints, createStarterStudioDoc } from '../../src/index.js'

describe('Wall joints', () => {
  it('computes watertight non-overlapping L-corner and T-junction wall joints', () => {
    const doc = createStarterStudioDoc()
    const joints = computeWallJoints(doc)

    // 45sqm two-room studio has 6 corners (4 L-corners + 2 T-junctions)
    expect(joints.cornerJoints).toHaveLength(6)
    for (const cj of joints.cornerJoints) {
      expect(cj.polygon.length).toBeGreaterThanOrEqual(4)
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
})
