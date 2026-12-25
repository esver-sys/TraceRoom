import { describe, expect, it } from 'vitest'
import {
  TraceRoomEngine,
  createBlankRoomDoc,
  createItemPreviewDraft,
  measureItemClearances,
  snapItemPlacement,
  snapMeasurePoint,
} from '../../src/index.js'

describe('Furniture snapping, clearance rulers and measurement snapping', () => {
  it('snaps wall_floor furniture to the nearest wall, rotates inward, and double-snaps corners', () => {
    const doc = createBlankRoomDoc()
    // Blank room is 500 x 400 cm with 18 cm exterior walls (inner bounds x: [9, 491], y: [9, 391])
    // Wardrobe default dimensions are 180 x 60 cm
    const draft = createItemPreviewDraft('wardrobe', 50, 200, 0)
    if (!draft) throw new Error('Expected wardrobe draft')

    // Approaching west wall (x=0, thickness=18, inner face x=9; wardrobe depth=60 -> center x=9+30+0.5=39.5)
    const wallSnap = snapItemPlacement(doc, draft)
    expect(wallSnap.snappedWall).toBe(true)
    expect(wallSnap.snappedCorner).toBe(false)
    expect(wallSnap.rotationDeg).toBe(270) // local +Y facing +X (East into room)
    expect(wallSnap.x).toBe(39.5)
    expect(wallSnap.host).toMatchObject({ type: 'wall' })
    expect(wallSnap.guides.some((g) => g.kind === 'wall')).toBe(true)
    expect(wallSnap.error).toBeNull()

    // Approaching south-west corner (x=9, y=391; wardrobe width=180 -> halfW=90 -> y=391-90-0.5=300.5)
    const cornerDraft = createItemPreviewDraft('wardrobe', 42, 305, 0)
    if (!cornerDraft) throw new Error('Expected corner draft')
    const cornerSnap = snapItemPlacement(doc, cornerDraft)
    expect(cornerSnap.snappedWall).toBe(true)
    expect(cornerSnap.snappedCorner).toBe(true)
    expect(cornerSnap.x).toBe(39.5)
    expect(cornerSnap.y).toBe(300.5)
    expect(cornerSnap.guides.filter((g) => g.kind === 'wall')).toHaveLength(2)

    // Holding Shift disables snapping and uses 1 cm quantization
    const freeSnap = snapItemPlacement(doc, { ...draft, x: 52.4, y: 201.3 }, { disableSnap: true })
    expect(freeSnap.snappedWall).toBe(false)
    expect(freeSnap.x).toBe(52)
    expect(freeSnap.y).toBe(201)
    expect(freeSnap.rotationDeg).toBe(0)
    expect(freeSnap.guides).toHaveLength(0)
  })

  it('snaps adjacent furniture edges and centers with alignment guides', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const table = engine.placeAtPosition({
      catalogId: 'dining_table',
      x: 220,
      y: 200,
      rotationDeg: 0,
      dimensions: { width: 120, depth: 80, height: 75 },
    })
    const doc = engine.getDocument()
    const chairDraft = createItemPreviewDraft('dining_chair', 223, 290, 0)
    if (!chairDraft) throw new Error('Expected chair draft')

    const snapped = snapItemPlacement(doc, chairDraft)
    expect(snapped.snappedAlign).toBe(true)
    expect(snapped.x).toBe(table.transform.x)
    expect(snapped.guides.some((g) => g.kind === 'align')).toBe(true)
  })

  it('snaps surface items onto tabletops, clamps within edges and blocks placement off tabletops', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const desk = engine.placeAtPosition({
      catalogId: 'desk',
      x: 250,
      y: 200,
      rotationDeg: 0,
      dimensions: { width: 140, depth: 60, height: 75 },
    })
    const doc = engine.getDocument()
    const lamp = createItemPreviewDraft('lamp_table', 253, 202, 0)
    if (!lamp) throw new Error('Expected lamp draft')

    // Center snap on desk
    const onDesk = snapItemPlacement(doc, lamp)
    expect(onDesk.blockingError).toBe(false)
    expect(onDesk.error).toBeNull()
    expect(onDesk.host).toMatchObject({ type: 'item', itemId: desk.id, localX: 0, localY: 0 })
    expect(onDesk.z).toBe(75)
    expect(onDesk.guides.some((g) => g.kind === 'surface')).toBe(true)

    // Hovering far from any tabletop produces a blocking error
    const offDesk = snapItemPlacement(doc, { ...lamp, x: 80, y: 80 })
    expect(offDesk.blockingError).toBe(true)
    expect(offDesk.error).toContain('台面')
  })

  it('measures real-time four-direction clearances to inner wall faces and nearby items', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    // Blank room inner walls: west x=9, east x=491, north y=9, south y=391
    engine.placeAtPosition({
      catalogId: 'wardrobe',
      x: 420,
      y: 200,
      rotationDeg: 0,
      dimensions: { width: 80, depth: 60, height: 220 },
    })
    const doc = engine.getDocument()
    const deskDraft = createItemPreviewDraft('desk', 250, 200, 0)
    if (!deskDraft) throw new Error('Expected desk draft')
    deskDraft.dimensions = { width: 140, depth: 60, height: 75 }
    // Desk 140 x 60 centered at (250, 200) -> X: [180, 320], Y: [170, 230]
    // West wall face x=9 -> left clearance = 171 cm
    // Wardrobe left edge x=380 -> right clearance = 60 cm
    // North wall face y=9 -> back clearance = 161 cm
    // South wall face y=391 -> front clearance = 161 cm
    const rulers = measureItemClearances(doc, deskDraft)
    const byDir = new Map(rulers.map((r) => [r.direction, r]))
    expect(byDir.get('left')).toMatchObject({ distanceCm: 171, targetKind: 'wall', tight: false })
    expect(byDir.get('right')).toMatchObject({ distanceCm: 60, targetKind: 'item', tight: false })
    expect(byDir.get('back')).toMatchObject({ distanceCm: 161, targetKind: 'wall', tight: false })
    expect(byDir.get('front')).toMatchObject({ distanceCm: 161, targetKind: 'wall', tight: false })

    // Move desk closer to wardrobe so clearance drops to 30 cm -> flagged as tight (< 60 cm)
    const tightRulers = measureItemClearances(doc, { ...deskDraft, x: 280 })
    const rightTight = tightRulers.find((r) => r.direction === 'right')
    expect(rightTight).toMatchObject({ distanceCm: 30, targetKind: 'item', tight: true })
  })

  it('snaps measurement points to inner wall faces, corners, furniture corners and orthogonal rays', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    engine.placeAtPosition({
      catalogId: 'coffee_table',
      x: 200,
      y: 200,
      rotationDeg: 0,
      dimensions: { width: 100, depth: 60, height: 42 },
    })
    const doc = engine.getDocument()

    // Corner snap near (9, 9) inner wall corner
    const p1 = snapMeasurePoint(doc, { x: 13, y: 14 }, null, false, 12)
    expect(p1).toMatchObject({ snapKind: 'point', snapped: true, point: { x: 9, y: 9 } })

    // Furniture corner snap near coffee table right-top corner (250, 170)
    const p2 = snapMeasurePoint(doc, { x: 254, y: 167 }, null, false, 12)
    expect(p2).toMatchObject({ snapKind: 'point', snapped: true, point: { x: 250, y: 170 } })

    // Orthogonal ray from coffee table right edge (250, 200) toward east wall inner face (x=491)
    const p3 = snapMeasurePoint(doc, { x: 486, y: 206 }, { x: 250, y: 200 }, false, 12)
    expect(p3).toMatchObject({ snapKind: 'edge', snapped: true, point: { x: 491, y: 200 } })

    // Shift disables angle snapping
    const free = snapMeasurePoint(doc, { x: 340.2, y: 215.4 }, { x: 250, y: 200 }, true, 12)
    expect(free.snapKind).toBe('none')
    expect(free.point).toEqual({ x: 340, y: 215.5 })
  })

  it('auto-binds wall_floor items placed flush against a wall via placeAtPosition and rebinds on modifyItem', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const room = engine.getDigest().rooms[0]
    const west = room?.walls.find((w) => w.direction === 'W')
    const north = room?.walls.find((w) => w.direction === 'N')
    if (!room || !west || !north) throw new Error('Expected blank room walls')

    const draft = createItemPreviewDraft('wardrobe', 42, 200, 0)
    if (!draft) throw new Error('Expected wardrobe draft')
    const snapped = snapItemPlacement(engine.getDocument(), draft)
    const placed = engine.placeAtPosition({
      catalogId: 'wardrobe',
      roomId: snapped.roomId,
      x: snapped.x,
      y: snapped.y,
      rotationDeg: snapped.rotationDeg,
    })
    expect(placed.host).toEqual({ type: 'wall', wallId: west.wallId, side: west.side })

    // Move wardrobe flush onto the north wall (facing South, rotationDeg = 0)
    const northSnap = snapItemPlacement(engine.getDocument(), {
      ...draft,
      id: placed.id,
      x: 300,
      y: 42,
    })
    const moved = engine.modifyItem({
      itemId: placed.id,
      x: northSnap.x,
      y: northSnap.y,
      rotationDeg: northSnap.rotationDeg,
    })
    expect(moved.host).toEqual({ type: 'wall', wallId: north.wallId, side: north.side })
  })

  it('supports new tabletop hosts and companion clearances for expanded furniture items', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const sideboard = engine.placeAtPosition({
      catalogId: 'sideboard',
      x: 200,
      y: 80,
      rotationDeg: 0,
    })
    const coffeeDraft = createItemPreviewDraft('coffee_machine', 202, 81, 0)
    if (!coffeeDraft) throw new Error('Expected coffee_machine draft')
    const snappedCoffee = snapItemPlacement(engine.getDocument(), coffeeDraft)
    expect(snappedCoffee.blockingError).toBe(false)
    expect(snappedCoffee.host).toMatchObject({ type: 'item', itemId: sideboard.id })
    expect(snappedCoffee.z).toBe(sideboard.dimensions.height)

    // Companion bar stool directly in front of bar counter should not trigger clearance conflict
    const bar = engine.placeAtPosition({
      catalogId: 'bar_counter',
      x: 260,
      y: 220,
      rotationDeg: 0,
    })
    engine.placeRelativeTo({
      catalogId: 'bar_stool',
      targetItemId: bar.id,
      relation: 'facing',
      gapCm: 8,
    })
    const clearanceIssues = engine
      .validate()
      .filter((i) => i.code === 'WARN_CLEARANCE_CONFLICT' && i.itemIds.includes(bar.id))
    expect(clearanceIssues).toHaveLength(0)
  })
})
