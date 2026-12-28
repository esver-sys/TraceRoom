import { describe, expect, it } from 'vitest'
import { TraceRoomEngine, createOpeningDraft, resolveOpening } from '../../src/index.js'

describe('Opening placement and editing', () => {
  it('uses the same inward snap on diagonal walls in preview and on commit', () => {
    const engine = new TraceRoomEngine()
    const { wallId } = engine.addWall(0, 0, 300, 300)
    const input = { wallId, catalogId: 'door_single' as const, offsetCm: 430 }
    const { opening, error } = resolveOpening(engine.getDocument(), createOpeningDraft(input), true)
    expect(error).toBeNull()
    expect(opening.offsetCm).toBe(372)
    expect(engine.getDocument().openings).toHaveLength(0)
    expect(engine.addOpening(input).offsetCm).toBe(opening.offsetCm)
    const short = engine.addWall(600, 0, 670, 0)
    expect(() => engine.addOpening({ ...input, ...short })).toThrow('净长不足')
  })

  it('rejects overlapping additions, moves and resizes without committing, but allows touching', () => {
    const engine = new TraceRoomEngine()
    const { wallId } = engine.addWall(0, 0, 500, 0)
    const door = engine.addOpening({ wallId, catalogId: 'door_single', offsetCm: 100 })
    const window = { wallId, catalogId: 'window_standard' as const, offsetCm: 225 }
    const { id } = engine.addOpening(window)
    const before = engine.getRevision()
    expect(() => engine.addOpening(window)).toThrow('重叠')
    expect(() => engine.modifyOpening({ openingId: id, offsetCm: 224.5 })).toThrow('重叠')
    expect(() => engine.modifyOpening({ openingId: id, width: 165 })).toThrow('重叠')
    expect(() => engine.modifyOpening({ openingId: door.id, offsetCm: 5 })).toThrow('边界')
    expect(() => engine.modifyOpening({ openingId: id, height: 200 })).toThrow('墙高')
    expect(() => engine.modifyOpening({ openingId: id, width: 5 })).toThrow('宽度')
    expect(() => engine.modifyOpening({ openingId: id, sillHeight: -1 })).toThrow()
    expect(() => engine.modifyOpening({ openingId: door.id, sillHeight: 1 })).toThrow('落地')
    expect(() => engine.modifyOpening({ openingId: id, swing: door.swing })).toThrow('平开门')
    expect(() => engine.modifyOpening({ openingId: 'missing', height: 150 })).toThrow('未找到')
    engine.modifyOpening({ openingId: id, offsetCm: 225 })
    expect(engine.getRevision()).toBe(before)
  })

  it('preserves identity, emits once and undoes a complete window edit', () => {
    const engine = new TraceRoomEngine()
    const { wallId } = engine.addWall(0, 0, 0, 600)
    const before = engine.addOpening({ wallId, catalogId: 'window_floor', offsetCm: 250 })
    const revisions: number[] = []
    engine.subscribe((_, rev) => revisions.push(rev))
    const after = engine.modifyOpening({
      openingId: before.id,
      offsetCm: 340.4,
      width: 220,
      height: 210,
      sillHeight: 20,
    })
    expect(after).toEqual({ ...before, offsetCm: 340.5, width: 220, height: 210, sillHeight: 20 })
    expect(revisions).toHaveLength(1)
    engine.undo()
    expect(engine.getDocument().openings).toEqual([before])
    engine.redo()
    expect(engine.getDocument().openings).toEqual([after])
    engine.removeOpening(after.id)
    expect(engine.getDocument().openings).toHaveLength(0)
  })

  it('changes the obstructed sector with hinge and opening side', () => {
    const engine = new TraceRoomEngine()
    const { wallId } = engine.addWall(0, 0, 500, 0)
    const { id } = engine.addOpening({ wallId, catalogId: 'door_single', offsetCm: 100 })
    engine.placeAtPosition({
      catalogId: 'plant_pot',
      x: 140,
      y: 90,
      rotationDeg: 0,
      dimensions: { width: 24, depth: 24 },
    })
    const blocked = () => engine.validate().some((issue) => issue.code === 'ERR_DOOR_BLOCKED')
    expect(blocked()).toBe(false)
    engine.modifyOpening({ openingId: id, swing: { side: 'front', hinge: 'end' } })
    expect(blocked()).toBe(true)
    engine.modifyOpening({ openingId: id, swing: { side: 'back', hinge: 'end' } })
    expect(blocked()).toBe(false)
  })

  it('supports double swing doors, archways and outward bay windows with validation and SVG export', () => {
    const engine = new TraceRoomEngine()
    engine.createRectRoom({ name: '厅堂', widthCm: 600, depthCm: 450, clearExisting: true })
    const room = engine.getDigest().rooms[0]
    const northId = room?.walls.find((w) => w.direction === 'N')?.wallId
    const southId = room?.walls.find((w) => w.direction === 'S')?.wallId
    const eastId = room?.walls.find((w) => w.direction === 'E')?.wallId
    if (!northId || !southId || !eastId) throw new Error('Missing walls')

    const doubleDoor = engine.addOpening({
      wallId: northId,
      catalogId: 'door_double',
      offsetCm: 300,
      width: 160,
      swing: { side: 'front', hinge: 'start' },
    })
    expect(doubleDoor.swing?.side).toBe('front')

    // Blocking either leaf of the double door triggers ERR_DOOR_BLOCKED
    const plant = engine.placeAtPosition({
      catalogId: 'plant_pot',
      x: 355,
      y: 55,
      rotationDeg: 0,
      dimensions: { width: 24, depth: 24 },
    })
    expect(engine.validate().some((i) => i.code === 'ERR_DOOR_BLOCKED')).toBe(true)
    engine.modifyOpening({
      openingId: doubleDoor.id,
      swing: { side: 'back', hinge: 'start' },
    })
    expect(engine.validate().some((i) => i.code === 'ERR_DOOR_BLOCKED')).toBe(false)
    engine.removeItem(plant.id)

    // Archway has no swing leaf interference and rejects swing property
    const arch = engine.addOpening({ wallId: eastId, catalogId: 'door_arch', offsetCm: 225 })
    expect(arch.swing).toBeUndefined()
    expect(() =>
      engine.modifyOpening({ openingId: arch.id, swing: { side: 'front', hinge: 'start' } }),
    ).toThrow('平开门')

    // Bay window defaults to 55 cm depth, allows editing 30-90 cm and rejects out-of-range values
    const bay = engine.addOpening({ wallId: southId, catalogId: 'window_bay', offsetCm: 300 })
    expect(bay.bayDepthCm).toBe(55)
    expect(bay.sillHeight).toBe(50)
    const updatedBay = engine.modifyOpening({ openingId: bay.id, bayDepthCm: 70 })
    expect(updatedBay.bayDepthCm).toBe(70)
    expect(() => engine.modifyOpening({ openingId: bay.id, bayDepthCm: 20 })).toThrow('外挑深度')
    expect(() => engine.modifyOpening({ openingId: arch.id, bayDepthCm: 50 })).toThrow('外挑飘窗')

    const svg = engine.toSvg()
    expect(svg).toContain('<polyline points=')
    expect(svg.match(/<path d="M /g)?.length).toBe(2)
  })
})
