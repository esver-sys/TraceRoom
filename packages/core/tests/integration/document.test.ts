import { describe, expect, it, vi } from 'vitest'
import { TraceRoomEngine, createBlankRoomDoc, createEmptyDocument } from '../../src/index.js'

describe('Scene documents', () => {
  it('preserves redo and returns an isolated opening when edits leave the plan unchanged', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    engine.setTitle('redo')
    engine.undo()
    const before = engine.getDocument()
    const opening = before.openings[0]
    if (!opening) throw new Error('Expected an opening')
    const revision = engine.getRevision()
    const notify = vi.fn()
    engine.subscribe(notify)
    engine.modifyWall({ wallId: opening.wallId, shiftCm: 0 })
    const unchanged = engine.modifyOpening({ openingId: opening.id, width: opening.width })
    expect(unchanged).toEqual(opening)
    unchanged.width = 1
    expect(engine.getDocument()).toEqual(before)
    expect(engine.getRevision()).toBe(revision)
    expect(engine.canRedo()).toBe(true)
    expect(notify).not.toHaveBeenCalled()
  })

  it('isolates input, output and subscriber snapshots and unsubscribes cleanly', () => {
    const initial = createEmptyDocument('first')
    const engine = new TraceRoomEngine(initial)
    initial.meta.title = 'external'
    const notify = vi.fn()
    const unsubscribe = engine.subscribe((doc, revision, label) => {
      notify(revision, label)
      doc.meta.title = 'listener'
    })
    const loaded = engine.loadDocument(createBlankRoomDoc(), 'import')
    loaded.meta.title = 'returned'
    engine.getDocument().meta.title = 'read'
    expect(engine.getDocument().meta.title).toBe('空白白描房间')
    expect(notify).toHaveBeenCalledExactlyOnceWith(2, 'import')
    unsubscribe()
    engine.undo()
    expect(engine.getDocument().meta.title).toBe('first')
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('rejects invalid documents and ignores missing targets without committing', () => {
    const engine = new TraceRoomEngine()
    const before = engine.getDocument()
    const notify = vi.fn()
    engine.subscribe(notify)
    expect(() => engine.loadDocument({ ...before, items: [null] })).toThrow()
    expect(engine.removeItem('missing')).toBe(false)
    expect(engine.removeOpening('missing')).toBe(false)
    expect(engine.removeWall('missing')).toBe(false)
    expect(engine.updateRoomStyle({ roomId: 'missing', name: 'absent' })).toBe(false)
    engine.setTheme(before.meta.theme)
    engine.setTitle('   ')
    engine.setTitle(before.meta.title)
    expect(engine.getDocument()).toEqual(before)
    expect(engine.getRevision()).toBe(1)
    expect(engine.canUndo()).toBe(false)
    expect(notify).not.toHaveBeenCalled()

    const roomEngine = new TraceRoomEngine(createBlankRoomDoc())
    const room = roomEngine.getDocument().floorplan.rooms[0]
    if (!room) throw new Error('Expected room')
    const rev = roomEngine.getRevision()
    expect(
      roomEngine.updateRoomStyle({
        roomId: room.id,
        name: `  ${room.name}  `,
        role: room.role,
        floorColor: room.floorColor,
        floorPattern: room.floorPattern,
      }),
    ).toBe(true)
    expect(roomEngine.getRevision()).toBe(rev)
    expect(roomEngine.canUndo()).toBe(false)
  })

  it('publishes quantized daylight changes immediately without adding a history entry', () => {
    const engine = new TraceRoomEngine()
    const notify = vi.fn()
    engine.subscribe(notify)
    engine.setSunSettings(4, false)
    expect(engine.getDocument().meta).toMatchObject({ sunTime: 6, showSunPatch: false })
    engine.setSunSettings(21, true)
    expect(engine.getDocument().meta.sunTime).toBe(19)
    expect(engine.canUndo()).toBe(false)
    engine.runBatch('style', (e) => {
      e.setTitle('  sunlight  ')
      e.setSunSettings(11.33, false)
      expect(notify).toHaveBeenLastCalledWith(e.getDocument(), 5, '调整日光投影')
    })
    expect(engine.getDocument().meta).toMatchObject({ title: 'sunlight', sunTime: 11.25 })
    expect(notify).toHaveBeenLastCalledWith(engine.getDocument(), 5, 'style')
    engine.undo()
    expect(engine.getDocument().meta.sunTime).toBe(19)
  })

  it('applies wall paint only to the room-facing surface of a shared wall', () => {
    const engine = new TraceRoomEngine()
    const { roomId } = engine.createRectRoom({ name: 'A', widthCm: 400, depthCm: 300 })
    const adjacent = engine.createRectRoom({ name: 'B', x: 400, widthCm: 400, depthCm: 300 })
    const before = engine.getDocument()
    const shared = engine
      .getDigest()
      .rooms.find((room) => room.id === roomId)
      ?.walls.find((wall) => wall.direction === 'E')
    expect(shared).toBeDefined()
    expect(
      engine.updateRoomStyle({
        roomId,
        name: 'studio',
        floorPattern: 'tile',
        wallColor: '#FEDCBA',
      }),
    ).toBe(true)
    const plan = engine.getDocument().floorplan
    expect(plan.rooms.find((room) => room.id === roomId)).toMatchObject({
      name: 'studio',
      floorPattern: 'tile',
    })
    const wall = plan.walls.find((w) => w.id === shared?.wallId)
    expect(wall?.frontSurface.color).toBe('#FEDCBA')
    expect(wall?.backSurface).toEqual(
      before.floorplan.walls.find((w) => w.id === shared?.wallId)?.backSurface,
    )
    engine.updateRoomStyle({ roomId: adjacent.roomId, wallColor: '#123456' })
    const painted = engine.getDocument().floorplan.walls.find((w) => w.id === shared?.wallId)
    expect(painted?.frontSurface.color).toBe('#FEDCBA')
    expect(painted?.backSurface.color).toBe('#123456')
    engine.undo()
    expect(engine.getDocument().floorplan).toEqual(plan)
    engine.undo()
    expect(engine.getDocument()).toEqual(before)
  })
})
