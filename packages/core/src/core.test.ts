import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  TraceRoomEngine,
  computeWallJoints,
  createBlankRoomDoc,
  createStarterStudioDoc,
  runLocalSmartLayout,
} from './index.js'

describe('TraceRoom Headless Spatial Kernel', () => {
  it('detects single and adjacent rooms accurately with T-junction wall splitting', () => {
    const engine = new TraceRoomEngine()
    engine.createRectRoom({
      name: '客厅',
      role: 'living_room',
      x: 0,
      y: 0,
      widthCm: 600,
      depthCm: 400,
      clearExisting: true,
    })

    let digest = engine.getDigest()
    expect(digest.rooms).toHaveLength(1)
    expect(digest.rooms[0]?.areaSqm).toBeCloseTo(24, 1)

    // Split the 600x400 room vertically down the middle at x=300 using addWall (T-junction)
    engine.addWall(300, 0, 300, 400)
    digest = engine.getDigest()
    expect(digest.rooms).toHaveLength(2)
    expect(digest.totalAreaSqm).toBeCloseTo(24, 1)
  })

  it('handles 8 placement types, vertical layering exemptions, and surface host propagation', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const room = engine.getDigest().rooms[0]
    expect(room).toBeDefined()
    if (!room) return
    const westWall = room.walls.find((w) => w.direction === 'W')
    expect(westWall).toBeDefined()
    if (!westWall) return

    // 1. Kitchen base + wall_mounted upper cabinet overlap in XY but NOT in Z -> zero collision
    const base = engine.placeAgainstWall({
      catalogId: 'kitchen_base',
      roomId: room.id,
      wallId: westWall.wallId,
      align: 'center',
      offsetCm: 0,
    })
    const upper = engine.placeAgainstWall({
      catalogId: 'kitchen_upper',
      roomId: room.id,
      wallId: westWall.wallId,
      align: 'center',
      offsetCm: 0,
    })
    expect(upper.transform.z).toBe(150)

    // 2. Rug (floor_mat) under a desk + lamp on top of desk -> zero collision
    const desk = engine.placeAtPosition({
      catalogId: 'desk',
      roomId: room.id,
      x: 320,
      y: 220,
      rotationDeg: 0,
    })
    engine.placeAtPosition({
      catalogId: 'rug',
      roomId: room.id,
      x: 320,
      y: 220,
      rotationDeg: 0,
    })
    const lamp = engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
      gapCm: 0,
    })
    expect(lamp.transform.z).toBe(desk.dimensions.height)

    const errors = engine.validate().filter((i) => i.severity === 'error')
    expect(errors).toEqual([])

    // 3. Moving desk automatically moves hosted lamp; deleting desk cascades lamp removal
    engine.modifyItem({ itemId: desk.id, x: 350, y: 240 })
    const movedLamp = engine.getDocument().items.find((i) => i.id === lamp.id)
    expect(movedLamp?.transform.x).toBe(350)
    expect(movedLamp?.transform.y).toBe(240)

    engine.removeItem(desk.id)
    expect(engine.getDocument().items.find((i) => i.id === lamp.id)).toBeUndefined()
    expect(base.id).toBeTruthy()
  })

  it('catches collisions, out-of-bounds, door swing blocks, and window obstructions', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const room = engine.getDigest().rooms[0]
    expect(room).toBeDefined()
    if (!room) return

    // Overlap two armchairs at exact same point
    engine.placeAtPosition({
      catalogId: 'armchair',
      roomId: room.id,
      x: 250,
      y: 200,
      rotationDeg: 0,
    })
    engine.placeAtPosition({
      catalogId: 'armchair',
      roomId: room.id,
      x: 260,
      y: 205,
      rotationDeg: 0,
    })

    // Place a chair blocking the North door (offsetCm 95 on y=0 wall)
    engine.placeAtPosition({
      catalogId: 'dining_table',
      roomId: room.id,
      x: 95,
      y: 45,
      rotationDeg: 0,
    })

    // Place tall wardrobe directly in front of the South window (offsetCm 250 on y=400 wall)
    const southWall = room.walls.find((w) => w.direction === 'S')
    if (southWall) {
      engine.placeAgainstWall({
        catalogId: 'wardrobe',
        roomId: room.id,
        wallId: southWall.wallId,
        align: 'center',
        offsetCm: 0,
      })
    }

    // Place out-of-bounds item
    engine.placeAtPosition({ catalogId: 'desk', roomId: room.id, x: 520, y: 200, rotationDeg: 0 })

    const codes = new Set(engine.validate().map((i) => i.code))
    expect(codes.has('ERR_OVERLAP')).toBe(true)
    expect(codes.has('ERR_DOOR_BLOCKED')).toBe(true)
    expect(codes.has('WARN_WINDOW_BLOCKED')).toBe(true)
    expect(codes.has('ERR_OUT_OF_BOUNDS')).toBe(true)
  })

  it('validates the built-in 45sqm studio template with zero errors and generates BOM & SVG', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const issues = engine.validate()
    const errors = issues.filter((i) => i.severity === 'error')
    expect(errors).toEqual([])

    const bom = engine.getBom()
    expect(bom.totalFloorAreaSqm).toBeGreaterThan(35)
    expect(bom.totalNetWallAreaSqm).toBeGreaterThan(50)
    expect(bom.items.length).toBeGreaterThan(8)

    const svg = engine.toSvg()
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('起居客厅')
    expect(svg).toContain('</svg>')
    // Verify architectural 2D door swing arc path is rendered cleanly
    expect(svg).toContain('<path d="M ')
  })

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

  it('supports atomic batch undo for local smart layout presets', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const initialSnap = engine.getDocument()
    const logs = runLocalSmartLayout(engine, 'cozy_living')
    expect(logs.length).toBeGreaterThan(2)
    expect(engine.canUndo()).toBe(true)

    // Single undo reverts the entire AI layout batch
    expect(engine.undo()).toBe(true)
    expect(engine.getDocument()).toEqual(initialSnap)
  })

  it('property test: arbitrary command sequences are byte-reversible via undo/redo', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            x: fc.integer({ min: 80, max: 420 }),
            y: fc.integer({ min: 80, max: 320 }),
            rot: fc.constantFrom(0, 90, 180, 270),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        (steps) => {
          const engine = new TraceRoomEngine(createBlankRoomDoc())
          const before = engine.getDocument()

          for (const s of steps) {
            engine.placeAtPosition({
              catalogId: 'armchair',
              x: s.x,
              y: s.y,
              rotationDeg: s.rot,
            })
          }
          const after = engine.getDocument()
          expect(after.items.length).toBe(steps.length)

          for (let i = 0; i < steps.length; i++) {
            expect(engine.undo()).toBe(true)
          }
          expect(engine.getDocument()).toEqual(before)

          for (let i = 0; i < steps.length; i++) {
            expect(engine.redo()).toBe(true)
          }
          expect(engine.getDocument()).toEqual(after)
        },
      ),
      { numRuns: 25 },
    )
  })
})
