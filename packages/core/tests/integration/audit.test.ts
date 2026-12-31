import type { ValidationCode } from '@traceroom/schema'
import { describe, expect, it } from 'vitest'
import {
  TraceRoomEngine,
  createBlankRoomDoc,
  createStarterStudioDoc,
  dist,
  suggestRepair,
} from '../../src/index.js'

function repair(engine: TraceRoomEngine, code: ValidationCode) {
  const before = engine.getDocument()
  const issue = engine.validate().find((i) => i.code === code)
  if (!issue) throw new Error(`Missing ${code}`)
  const result = suggestRepair(before, issue)
  expect(before).toEqual(engine.getDocument())
  return result
}

describe('Local layout repair', () => {
  it('does not squeeze a plant into a 41 cm gap between the dining zone and the inner wall', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    engine.modifyItem({ itemId: 'it10', x: 470, y: -30.5 })
    expect(repair(engine, 'ERR_OUT_OF_BOUNDS')).toEqual({ reason: 'noSpace' })
    engine.modifyItem({ itemId: 'it10', x: 210 })
    expect(repair(engine, 'ERR_OUT_OF_BOUNDS')).toEqual({
      move: { itemId: 'it10', x: 199, y: 30.5 },
    })
  })

  it('separates rotated furniture using the nearest safe axis, respecting locks', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const fixed = engine.placeAtPosition({
      catalogId: 'plant_pot',
      x: 220,
      y: 180,
      rotationDeg: 45,
    })
    const other = engine.placeAtPosition({
      catalogId: 'plant_pot',
      x: 240,
      y: 200,
      rotationDeg: 45,
    })
    engine.modifyItem({ itemId: fixed.id, locked: true })
    const result = repair(engine, 'ERR_OVERLAP')
    if (!('move' in result)) throw new Error(result.reason)
    expect(result.move.itemId).toBe(other.id)
    expect(dist(other.transform, result.move)).toBeCloseTo(42 - Math.hypot(20, 20), 1)
    const moved = engine.modifyItem(result.move)
    expect(moved.dimensions).toEqual(other.dimensions)
    expect(moved.transform.rotationDeg).toBe(45)
    expect(engine.validate()).toEqual([])
    engine.undo()
    engine.modifyItem({ itemId: other.id, locked: true })
    expect(repair(engine, 'ERR_OVERLAP')).toEqual({ reason: 'locked' })
  })

  it('brings an unassigned item inside both wall faces at a corner', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    engine.placeAtPosition({ catalogId: 'plant_pot', x: 510, y: 410 })
    const result = repair(engine, 'ERR_OUT_OF_BOUNDS')
    if (!('move' in result)) throw new Error(result.reason)
    const moved = engine.modifyItem(result.move)
    expect(moved.transform).toMatchObject({ x: 469.5, y: 369.5 })
    expect(moved.roomId).toBeTruthy()
    expect(engine.validate()).toEqual([])
  })

  it('clears a swing sector with one move and preserves the opening', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    engine.placeAtPosition({ catalogId: 'plant_pot', x: 95, y: 45 })
    const before = engine.getDocument()
    const result = repair(engine, 'ERR_DOOR_BLOCKED')
    if (!('move' in result)) throw new Error(result.reason)
    engine.modifyItem(result.move)
    expect(engine.validate().filter((i) => i.severity === 'error')).toEqual([])
    expect(engine.getDocument().openings).toEqual(before.openings)
    engine.undo()
    expect(engine.getDocument()).toEqual(before)
  })

  it('keeps the lamp attached and refuses to move its desk when the lamp is locked', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 490, y: 200 })
    const lamp = engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
    })
    const result = repair(engine, 'ERR_OUT_OF_BOUNDS')
    if (!('move' in result)) throw new Error(result.reason)
    engine.modifyItem(result.move)
    const child = engine.getDocument().items.find((i) => i.id === lamp.id)
    expect(child?.host).toEqual(lamp.host)
    expect(child?.transform.x).toBe(result.move.x)
    engine.undo()
    engine.modifyItem({ itemId: lamp.id, locked: true })
    expect(repair(engine, 'ERR_OUT_OF_BOUNDS')).toEqual({ reason: 'locked' })
  })

  it('rejects a new collision and never shifts a structural pillar', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    engine.placeAtPosition({ catalogId: 'structural_pillar', x: 460, y: 180 })
    engine.placeAtPosition({ catalogId: 'plant_pot', x: 520, y: 180 })
    expect(repair(engine, 'ERR_OUT_OF_BOUNDS')).toEqual({ reason: 'noSpace' })
    engine.modifyItem({ itemId: 'it1', x: 530 })
    expect(repair(engine, 'ERR_OUT_OF_BOUNDS')).toEqual({ reason: 'fixed' })
  })
})
