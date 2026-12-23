import { describe, expect, it } from 'vitest'
import { TraceRoomEngine, createBlankRoomDoc } from '../../src/index.js'

describe('Layout validation', () => {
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
