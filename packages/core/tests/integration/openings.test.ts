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
    expect(() => engine.modifyOpening({ openingId: id, swing: door.swing })).toThrow('单开门')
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
})
