import { describe, expect, it } from 'vitest'
import { TraceRoomEngine, createBlankRoomDoc } from '../../src/index.js'

describe('Furniture commands', () => {
  it('keeps manually adjusted local offsets and relative angles through host changes', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 200, y: 150, rotationDeg: 90 })
    const lamp = engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
    })
    const moved = engine.modifyItem({ itemId: lamp.id, y: 180, rotationDeg: 120 })
    expect(moved.host).toMatchObject({ localX: 30, localY: 0 })
    engine.modifyItem({ itemId: desk.id, name: '新名字', colors: { primary: '#ffffff' } })
    expect(engine.getDocument().items[1]).toEqual(moved)
    engine.modifyItem({ itemId: desk.id, x: 300, rotationDeg: 180 })
    expect(engine.getDocument().items[1]?.transform).toEqual({
      x: 270,
      y: 150,
      rotationDeg: 210,
      z: 75,
    })
    engine.undo()
    expect(engine.getDocument().items[1]).toEqual(moved)
  })

  it('rejects unsupported placement and edits that would leave a tabletop without committing', () => {
    const engine = new TraceRoomEngine()
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 200, y: 150 })
    const lamp = engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
      align: 'end',
    })
    const revision = engine.getRevision()
    expect(() => engine.placeAtPosition({ catalogId: 'lamp_table', x: 0, y: 0 })).toThrow('台面')
    expect(() =>
      engine.placeRelativeTo({
        catalogId: 'monitor_setup',
        targetItemId: lamp.id,
        relation: 'on_top_of',
      }),
    ).toThrow('超出台面')
    expect(() => engine.modifyItem({ itemId: lamp.id, x: 280 })).toThrow('超出台面')
    expect(() => engine.modifyItem({ itemId: lamp.id, z: 0 })).toThrow('高度')
    expect(() => engine.modifyItem({ itemId: desk.id, dimensions: { width: 100 } })).toThrow(
      '超出台面',
    )
    expect(engine.getRevision()).toBe(revision)
  })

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

  it('keeps wall hosting on slides along the same wall and detaches once moved away', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const room = engine.getDigest().rooms[0]
    const west = room?.walls.find((w) => w.direction === 'W')
    if (!room || !west) throw new Error('Expected room and west wall')

    const sofa = engine.placeAgainstWall({
      catalogId: 'sofa_3seat',
      roomId: room.id,
      wallId: west.wallId,
      align: 'center',
    })
    expect(sofa.host).toMatchObject({ type: 'wall', wallId: west.wallId })

    // Sliding along the same wall (even with minor grid quantization) keeps wall hosting.
    const slid = engine.modifyItem({
      itemId: sofa.id,
      x: Math.round(sofa.transform.x / 5) * 5,
      y: sofa.transform.y + 30,
    })
    expect(slid.host).toEqual(sofa.host)

    // In-place edits also preserve wall hosting.
    const resized = engine.modifyItem({
      itemId: sofa.id,
      dimensions: { width: 200 },
      name: '布艺沙发',
    })
    expect(resized.host).toEqual(sofa.host)

    // No-op edits do not advance revision or push history.
    const revBeforeNoop = engine.getRevision()
    const historyCountBeforeNoop = engine.getHistoryMeta().count
    engine.modifyItem({ itemId: sofa.id, x: resized.transform.x, y: resized.transform.y })
    expect(engine.getRevision()).toBe(revBeforeNoop)
    expect(engine.getHistoryMeta().count).toBe(historyCountBeforeNoop)

    // Dragging the item to the middle of the room detaches wall hosting.
    const moved = engine.modifyItem({ itemId: sofa.id, x: 260, y: 200 })
    expect(moved.host).toEqual({ type: 'none' })

    // Shifting the original wall afterwards must not pull the detached sofa.
    engine.modifyWall({ wallId: west.wallId, shiftCm: -30 })
    const afterWallShift = engine.getDocument().items.find((i) => i.id === sofa.id)
    expect(afterWallShift?.transform).toEqual(moved.transform)
  })

  it('keeps wall_mounted items bound along their wall, rebinds on another wall, and detaches in open space', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const room = engine.getDigest().rooms[0]
    const west = room?.walls.find((w) => w.direction === 'W')
    const north = room?.walls.find((w) => w.direction === 'N')
    if (!room || !west || !north) throw new Error('Expected room with west and north walls')

    const art = engine.placeAgainstWall({
      catalogId: 'wall_art',
      roomId: room.id,
      wallId: west.wallId,
      align: 'center',
    })
    expect(art.host).toMatchObject({ type: 'wall', wallId: west.wallId })

    // Nudging along the west wall preserves the original wall host (keeping 3D cutaway sync).
    const nudged = engine.modifyItem({ itemId: art.id, x: 10, y: art.transform.y + 40 })
    expect(nudged.host).toEqual(art.host)

    // Moving onto the north wall first (still facing East) detaches, then rotating to face South rebinds to north wall.
    const onNorthWrongRot = engine.modifyItem({ itemId: art.id, x: 300, y: 11.5 })
    expect(onNorthWrongRot.host).toEqual({ type: 'none' })
    const rebound = engine.modifyItem({ itemId: art.id, rotationDeg: 0 })
    expect(rebound.host).toEqual({ type: 'wall', wallId: north.wallId, side: north.side })

    // Moving into open space detaches cleanly.
    const detached = engine.modifyItem({ itemId: art.id, x: 250, y: 200 })
    expect(detached.host).toEqual({ type: 'none' })
  })
})
