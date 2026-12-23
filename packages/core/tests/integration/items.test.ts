import { describe, expect, it } from 'vitest'
import { TraceRoomEngine, createBlankRoomDoc } from '../../src/index.js'

describe('Furniture commands', () => {
  it('keeps dimensions editable for a loaded item missing from the current catalog', () => {
    const engine = new TraceRoomEngine()
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 100, y: 100 })
    const doc = engine.getDocument()
    doc.items = [{ ...desk, catalogId: 'retired_desk' }]
    engine.loadDocument(doc)
    const updated = engine.modifyItem({ itemId: desk.id, dimensions: { width: 250 } })
    expect(updated.dimensions).toEqual({ ...desk.dimensions, width: 250 })
    const revision = engine.getRevision()
    expect(() => engine.placeAtPosition({ catalogId: 'retired_desk', x: 0, y: 0 })).toThrow(
      '未找到家具原型 retired_desk',
    )
    expect(engine.getRevision()).toBe(revision)
  })

  it.each([
    ['in_front_of', 133.5, 103, 90],
    ['behind', 266.5, 103, 90],
    ['facing', 133.5, 103, 270],
    ['left_of', 208.5, 47, 90],
    ['right_of', 208.5, 253, 90],
  ] as const)('uses the rotated local axes for %s', (relation, x, y, rotationDeg) => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 200, y: 150, rotationDeg: 90 })
    const chair = engine.placeRelativeTo({
      catalogId: 'dining_chair',
      targetItemId: desk.id,
      relation,
      gapCm: 10,
      align: 'start',
    })
    expect(chair.transform).toEqual({ x, y, z: 0, rotationDeg })
    expect(chair.host).toEqual({ type: 'none' })
    expect(chair.roomId).toBe(desk.roomId)
  })

  it('locks edits and preserves omitted dimensions and color slots on unlock', () => {
    const engine = new TraceRoomEngine()
    const item = engine.placeAtPosition({
      catalogId: 'desk',
      x: 12.36,
      y: 83.22,
      rotationDeg: -90,
      dimensions: { width: 300 },
      colors: { primary: '#112233' },
    })
    expect(item.transform).toEqual({ x: 12.4, y: 83.2, z: 0, rotationDeg: 270 })
    expect(item.dimensions.width).toBe(220)
    engine.modifyItem({ itemId: item.id, locked: true })
    const revision = engine.getRevision()
    expect(() => engine.modifyItem({ itemId: item.id, x: 56 })).toThrow('已锁定')
    expect(engine.getRevision()).toBe(revision)
    const updated = engine.modifyItem({
      itemId: item.id,
      locked: false,
      dimensions: { height: 1 },
      colors: { accent: '#445566' },
    })
    expect(updated.dimensions).toEqual({ ...item.dimensions, height: 70 })
    expect(updated.colors).toEqual({ ...item.colors, accent: '#445566' })
    expect(updated.locked).toBe(false)
  })

  it('rotates an offset surface child with its host and updates room and elevation', () => {
    const engine = new TraceRoomEngine()
    engine.createRectRoom({ name: 'A', widthCm: 400, depthCm: 300 })
    const { roomId } = engine.createRectRoom({ name: 'B', x: 400, widthCm: 400, depthCm: 300 })
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 180, y: 150 })
    const lamp = engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
      align: 'end',
    })
    expect(lamp.host).toEqual({ type: 'item', itemId: desk.id, localX: 57, localY: 0 })
    engine.modifyItem({
      itemId: desk.id,
      x: 600,
      z: 5,
      rotationDeg: 90,
      dimensions: { height: 80 },
    })
    expect(engine.getDocument().items.find((i) => i.id === lamp.id)).toMatchObject({
      roomId,
      transform: { x: 600, y: 207, z: 85, rotationDeg: 90 },
    })
    engine.removeItem(desk.id)
    expect(engine.getDocument().items).toEqual([])
    engine.undo()
    expect(engine.getDocument().items).toHaveLength(2)
  })
})
