import { describe, expect, it } from 'vitest'
import { TraceRoomEngine, createBlankRoomDoc } from '../../src/index.js'

describe('Layout validation', () => {
  it('allows a chair in the desk working zone but reports an unrelated cabinet in its place', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 250, y: 150 })
    const front = { targetItemId: desk.id, relation: 'facing', gapCm: 15 } as const
    const chair = engine.placeRelativeTo({ ...front, catalogId: 'office_chair' })
    expect(engine.validate().map((i) => i.code)).not.toContain('WARN_CLEARANCE_CONFLICT')
    engine.removeItem(chair.id)
    engine.placeRelativeTo({ ...front, catalogId: 'wardrobe' })
    expect(engine.validate().map((i) => i.code)).toContain('WARN_CLEARANCE_CONFLICT')
  })

  it('checks rotated catalog clearance separately from collision and ignores elevated objects', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const cabinet = engine.placeAtPosition({
      catalogId: 'wardrobe',
      x: 350,
      y: 200,
      rotationDeg: 90,
    })
    const other = engine.placeRelativeTo({
      catalogId: 'plant_pot',
      targetItemId: cabinet.id,
      relation: 'in_front_of',
      gapCm: 59,
    })
    const conflicts = () => engine.validate().filter((i) => i.code === 'WARN_CLEARANCE_CONFLICT')
    expect(conflicts()).toEqual([expect.objectContaining({ itemIds: [other.id, cabinet.id] })])
    expect(conflicts()[0]?.clearance).toMatchObject({ side: 'front', requiredCm: 60 })
    expect(conflicts()[0]?.clearance?.zone.every((p) => p.x < cabinet.transform.x)).toBe(true)
    engine.modifyItem({ itemId: other.id, x: other.transform.x - 1 })
    expect(conflicts()).toEqual([])
    engine.modifyItem({ itemId: other.id, x: other.transform.x, z: 230 })
    expect(conflicts()).toEqual([])
  })

  it.each([0, 30, 59, 60, 61])('checks the full width of an off-grid %i cm passage', (gap) => {
    const engine = new TraceRoomEngine()
    const { roomId } = engine.createRectRoom({ name: '通道', widthCm: 500, depthCm: 400 })
    for (const wall of engine.getDigest().rooms[0]?.walls ?? []) {
      if (wall.direction === 'N' || wall.direction === 'S') {
        engine.addOpening({
          wallId: wall.wallId,
          catalogId: 'door_single',
          offsetCm: 250,
          width: 90,
        })
      }
    }
    const width = (482 - gap) / 2
    for (const x of [9 + width / 2, 491 - width / 2]) {
      engine.placeAtPosition({ catalogId: 'wardrobe', x, y: 150, roomId, dimensions: { width } })
    }
    const narrow = (id?: string) =>
      engine.validate(id).some((issue) => issue.code === 'WARN_PASSAGE_NARROW')
    expect(narrow()).toBe(gap < 60)
    expect(narrow(roomId)).toBe(gap < 60)
    if (gap === 30 || gap === 59) {
      const issue = engine.validate().find((i) => i.code === 'WARN_PASSAGE_NARROW')
      expect(issue?.message).toContain(`净距 ${gap} cm`)
      expect(issue?.itemIds).toEqual(['it1', 'it2'])
      expect(issue?.passage).toMatchObject({ gapCm: gap, requiredCm: 60 })
      if (!issue?.passage) throw new Error('Missing measured section')
      expect(issue.passage.end.x - issue.passage.start.x).toBe(gap)
      expect(issue.passage.end.y).toBe(issue.passage.start.y)
    }
    engine.modifyItem({ itemId: 'it1', dimensions: { width: 100 } })
    expect(narrow()).toBe(false)
  })

  it('detects an inaccessible sliding door even when the rest of the room is connected', () => {
    const engine = new TraceRoomEngine()
    engine.createRectRoom({ name: '门厅', widthCm: 500, depthCm: 400 })
    const north = engine.getDigest().rooms[0]?.walls.find((w) => w.direction === 'N')
    if (!north) throw new Error('missing north wall')
    const door = engine.addOpening({
      wallId: north.wallId,
      catalogId: 'door_sliding',
      offsetCm: 250,
      width: 150,
    })
    const wardrobe = engine.placeAtPosition({ catalogId: 'wardrobe', x: 250, y: 60 })
    engine.placeAtPosition({ catalogId: 'desk', x: 85, y: 355 })
    const passage = () => engine.validate().find((i) => i.code === 'WARN_PASSAGE_NARROW')
    expect(passage()).toMatchObject({ openingId: door.id, itemIds: [wardrobe.id] })
    engine.modifyItem({ itemId: wardrobe.id, y: 99 })
    expect(passage()).toBeUndefined()
  })

  it('measures from inner wall faces, exempts floor mats and flags unassigned furniture', () => {
    const engine = new TraceRoomEngine()
    engine.createRectRoom({ name: '通道', widthCm: 400, depthCm: 400 })
    const wardrobe = engine.placeAtPosition({
      catalogId: 'wardrobe',
      x: 170,
      y: 200,
      dimensions: { width: 324 },
    })
    engine.placeAtPosition({ catalogId: 'rug', x: 300, y: 200 })
    expect(engine.validate().map((i) => i.code)).toContain('WARN_PASSAGE_NARROW')
    expect(engine.validate().find((i) => i.code === 'WARN_PASSAGE_NARROW')?.message).toContain(
      '净距 59 cm',
    )
    engine.modifyItem({ itemId: wardrobe.id, x: 169 })
    expect(engine.validate().map((i) => i.code)).not.toContain('WARN_PASSAGE_NARROW')
    const outside = engine.placeAtPosition({ catalogId: 'sofa_3seat', x: 700, y: 220 })
    expect(engine.validate()).toContainEqual(
      expect.objectContaining({ code: 'ERR_OUT_OF_BOUNDS', itemIds: [outside.id] }),
    )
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
})
