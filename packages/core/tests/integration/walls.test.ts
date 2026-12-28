import { describe, expect, it } from 'vitest'
import {
  TraceRoomEngine,
  checkPlacementIssues,
  createBlankRoomDoc,
  createStarterStudioDoc,
  getCollinearChainGeometry,
  getCollinearWallIds,
  getWallGeometry,
  previewWallEdit,
  previewWallEditResult,
  previewWallGroupEdit,
  previewWallGroupEditResult,
} from '../../src/index.js'

describe('T junctions and wall editing', () => {
  it.each([
    { y: 100, rotationDeg: 0, crossesWall: true },
    { y: 230, rotationDeg: 45, crossesWall: true },
    { y: 300, rotationDeg: 0, crossesWall: false },
    { y: 240, rotationDeg: 0, crossesWall: false },
  ])(
    'checks finite solid segments next to a divider at y=$y, angle=$rotationDeg',
    ({ y, rotationDeg, crossesWall }) => {
      const e = new TraceRoomEngine()
      e.createRectRoom({ name: '客餐厅', widthCm: 600, depthCm: 400 })
      e.addWall(300, 0, 300, 200)
      e.addWall(300, 200, 300, 400, { kind: 'divider' })
      const before = e.getDocument()
      const item = e.placeAtPosition({
        catalogId: 'dining_table',
        x: 295,
        y,
        rotationDeg,
        dimensions: { width: 120, depth: 80 },
      })
      const preview = checkPlacementIssues(
        before,
        { ...item, ...item.transform },
        item.host,
        item.roomId,
      )
      expect(Boolean(preview.error)).toBe(crossesWall)
      expect(e.validate().some((i) => i.code === 'ERR_OUT_OF_BOUNDS')).toBe(crossesWall)
    },
  )

  it.each([false, true])(
    'detaches furniture across variants when converting walls (group=%s)',
    (group) => {
      const e = new TraceRoomEngine()
      const { roomId } = e.createRectRoom({ name: '客餐厅', widthCm: 600, depthCm: 400 })
      const { wallId } = e.addWall(300, 0, 300, 400)
      const { wallId: other } = e.addWall(700, 0, 700, 400)
      const sofa = e.placeAgainstWall({ roomId, wallId, catalogId: 'sofa_3seat' })
      const original = e.listVariants()[0]
      if (!original) throw new Error('Missing primary variant')
      e.createVariant({ name: '开放方案' })
      const before = e.getDocument()
      if (group) e.modifyWalls({ wallIds: [wallId, other], kind: 'divider' })
      else e.modifyWall({ wallId, kind: 'divider' })
      expect(e.getDocument().variants?.every((v) => v.items[0]?.host.type === 'none')).toBe(true)
      e.undo()
      expect(e.getDocument()).toEqual(before)
      e.redo()
      e.switchVariant({ variantId: original.id })
      e.modifyWall({ wallId, shiftCm: 60 })
      expect(e.getDocument().items[0]).toMatchObject({
        host: { type: 'none' },
        transform: sofa.transform,
      })
      const placed = e.placeAtPosition({
        catalogId: 'sofa_3seat',
        x: 192.5,
        y: 200,
        rotationDeg: 90,
      })
      expect(placed.host.type).toBe('none')
    },
  )

  it('splits every crossing once, retains opening centres, and restores the whole stroke on undo', () => {
    const e = new TraceRoomEngine()
    const { wallId } = e.addWall(0, 0, 600, 0)
    e.addOpening({ wallId, catalogId: 'door_single', offsetCm: 500 })
    e.addWall(0, 220, 600, 220)
    const before = e.getDocument()
    e.addWall(200, -100, 200, 400)
    const after = e.getDocument()
    expect(after.floorplan.walls).toHaveLength(7)
    for (const y of [0, 220]) {
      const hits = after.floorplan.corners.filter((c) => c.x === 200 && c.y === y)
      expect(hits).toHaveLength(1)
      expect(
        after.floorplan.walls.filter((w) => w.startId === hits[0]?.id || w.endId === hits[0]?.id),
      ).toHaveLength(4)
    }
    const door = after.openings[0]
    if (!door) throw new Error('missing door')
    expect(getWallGeometry(after, door.wallId)?.start.x).toBe(200)
    expect(door.offsetCm).toBe(300)
    expect(new TraceRoomEngine(after).getDocument()).toEqual(after)
    e.undo()
    expect(e.getDocument()).toEqual(before)
    e.redo()
    expect(e.getDocument()).toEqual(after)
    expect(() => e.addWall(500, -100, 500, 100)).toThrow('穿过门窗')
    expect(e.getDocument()).toEqual(after)
  })
  it('shares a single vertex across diagonal strokes and a third stroke through an existing joint', () => {
    const e = new TraceRoomEngine()
    e.addWall(0, 0, 300, 300)
    e.addWall(300, 0, 0, 300)
    e.addWall(150, 0, 150, 300)
    const { walls, corners } = e.getDocument().floorplan
    expect(walls).toHaveLength(6)
    const joints = corners.filter((c) => c.x === 150 && c.y === 150)
    expect(joints).toHaveLength(1)
    expect(walls.every((w) => w.startId === joints[0]?.id || w.endId === joints[0]?.id)).toBe(true)
  })
  it('cuts both walls on an endpoint edit and on a translated wall, with the same preview and commit', () => {
    const e = new TraceRoomEngine()
    e.addWall(0, 0, 500, 0)
    const { wallId } = e.addWall(200, 80, 200, 200)
    const doc = e.getDocument()
    const g = getWallGeometry(doc, wallId)
    if (!g) throw new Error('missing wall')
    const input = { wallId, corner: { ...g.start, y: -80 } }
    const preview = previewWallEdit(doc, input)
    expect(preview.floorplan.walls).toHaveLength(4)
    e.modifyWall(input)
    expect(e.getDocument()).toEqual(preview)
    e.undo()
    const move = { wallIds: [wallId], translation: { x: 20, y: -120 } }
    const translated = previewWallGroupEdit(doc, move)
    expect(translated.floorplan.walls).toHaveLength(4)
    e.modifyWalls(move)
    expect(e.getDocument()).toEqual(translated)
  })
  it('keeps one copy of overlapping walls and returns a real ID even for a covered stroke', () => {
    const e = new TraceRoomEngine()
    e.addWall(0, 0, 400, 0)
    const extension = e.addWall(180, 0, 520, 0)
    const doc = e.getDocument()
    expect(doc.floorplan.walls).toHaveLength(3)
    expect(getWallGeometry(doc, extension.wallId)?.length).toBe(120)
    const duplicate = e.addWall(520, 0, 180, 0)
    expect(duplicate.wallId).toBe(extension.wallId)
    expect(e.getDocument()).toEqual(doc)
  })
  it('detaches only the chosen end in place, survives reload and rejoins the split vertex', () => {
    const e = new TraceRoomEngine()
    e.addWall(0, 0, 400, 0)
    const { wallId } = e.addWall(200, 0, 200, 150)
    const before = e.getDocument()
    const g = getWallGeometry(before, wallId)
    if (!g) throw new Error('missing wall')
    expect(() => e.detachWallEnd({ wallId, cornerId: g.end.id })).toThrow('没有连接')
    e.detachWallEnd({ wallId, cornerId: g.start.id })
    const after = e.getDocument()
    const detached = getWallGeometry(after, wallId)
    if (!detached) throw new Error('missing detached wall')
    expect(detached.start.id).not.toBe(g.start.id)
    expect(detached.start).toMatchObject({ x: 200, y: 0 })
    expect(detached.end).toEqual(g.end)
    expect(new TraceRoomEngine(after).getDocument()).toEqual(after)
    e.undo()
    expect(e.getDocument()).toEqual(before)
    e.redo()
    e.modifyWall({ wallId, corner: { ...detached.start, y: 40 } })
    expect(e.getDocument().floorplan.corners.find((c) => c.id === g.start.id)).toEqual(g.start)
    e.modifyWall({ wallId, corner: detached.start })
    expect(e.getDocument()).toEqual(before)
  })
  it('rejects short walls and endpoints snapped to the same corner without leaving a draft', () => {
    const engine = new TraceRoomEngine()
    const before = engine.getDocument()
    expect(() => engine.addWall(0, 0, 9, 0)).toThrow('墙体长度至少需要 10cm')
    // 11 cm clears the length check but still falls inside the 12 cm corner snap radius.
    expect(() => engine.addWall(0, 0, 11, 0)).toThrow('墙体起止点重合')
    expect(engine.getDocument()).toEqual(before)
    expect(engine.getRevision()).toBe(1)
    expect(engine.canUndo()).toBe(false)
  })

  it('preserves centres, IDs and swing on multiple successive splits, including a reversed wall', () => {
    const engine = new TraceRoomEngine()
    const { wallId } = engine.addWall(600, 0, 0, 0)
    const door = engine.addOpening({
      wallId,
      catalogId: 'door_single',
      offsetCm: 520,
      swing: { hinge: 'end', side: 'back' },
    })
    const win = engine.addOpening({ wallId, catalogId: 'window_standard', offsetCm: 280 })
    const before = engine.getDocument()
    engine.addWall(200, 0, 200, 200)
    engine.addWall(420, 0, 420, 200)
    const after = engine.getDocument()
    expect(new Set(after.floorplan.walls.map((w) => w.id)).size).toBe(5)
    const [d, w] = after.openings
    if (!d || !w) throw new Error('missing opening')
    expect(d).toEqual({ ...door, wallId: d.wallId, offsetCm: 120 })
    expect(w).toEqual({ ...win, wallId: w.wallId, offsetCm: 100 })
    expect(getWallGeometry(after, d.wallId)?.start.x).toBe(200)
    expect(getWallGeometry(after, w.wallId)?.start.x).toBe(420)
    expect(new TraceRoomEngine(after).getDocument()).toEqual(after)
    engine.undo()
    engine.undo()
    expect(engine.getDocument()).toEqual(before)
    engine.redo()
    engine.redo()
    expect(engine.getDocument()).toEqual(after)
  })

  it('rejects a cut across the hole or its joint and preserves a room with an unfinished T', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const before = engine.getDocument()
    const revision = engine.getRevision()
    expect(() => engine.addWall(95, 0, 95, 180)).toThrow('穿过门窗')
    expect(() => engine.addWall(142, 0, 142, 180)).toThrow('门窗')
    expect(engine.getRevision()).toBe(revision)
    expect(engine.getDocument()).toEqual(before)
    engine.addWall(240, 0, 240, 150)
    expect(engine.getDigest().totalAreaSqm).toBe(20)
    expect(engine.getDigest().rooms[0]?.name).toBe('主空间')
  })

  it('reassigns openings on both sides of a complete partition and merges the rooms on delete', () => {
    const engine = new TraceRoomEngine()
    engine.createRectRoom({ name: '起居室', widthCm: 500, depthCm: 400 })
    const walls = engine.getDigest().rooms[0]?.walls
    const north = walls?.find((w) => w.direction === 'N')
    const south = walls?.find((w) => w.direction === 'S')
    if (!north || !south) throw new Error('missing walls')
    for (const { wallId } of [north, south])
      engine.addOpening({ wallId, catalogId: 'door_single', offsetCm: 380 })
    const divider = engine.addWall(200, 0, 200, 400)
    expect(engine.getDocument().openings.map((o) => o.offsetCm)).toEqual([180, 80])
    expect(engine.getDigest().rooms).toHaveLength(2)
    engine.addOpening({ ...divider, catalogId: 'door_sliding', offsetCm: 200 })
    engine.removeWall(divider.wallId)
    expect(engine.getDocument().openings).toHaveLength(2)
    expect(engine.getDigest().rooms).toHaveLength(1)
    expect(engine.getDigest().totalAreaSqm).toBe(20)
  })

  it('previews a parallel translation and commits all adjacent geometry once', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const before = engine.getDocument()
    const wallId = before.openings.find((o) => o.catalogId === 'door_single')?.wallId
    if (!wallId) throw new Error('missing door')
    const input = { wallId, shiftCm: 50 }
    const preview = previewWallEdit(before, input)
    expect(engine.getDocument()).toEqual(before)
    const revision = engine.getRevision()
    engine.modifyWall(input)
    expect(engine.getRevision()).toBe(revision + 1)
    expect(engine.getDocument()).toEqual(preview)
    expect(preview.openings).toEqual(before.openings)
    expect(getWallGeometry(preview, wallId)?.start.y).toBe(50)
    expect(engine.getDigest().totalAreaSqm).toBe(17.5)
    engine.undo()
    expect(engine.getDocument()).toEqual(before)
    engine.redo()
    expect(engine.getDocument()).toEqual(preview)
  })

  it('edits the endpoint, dimensions, finishes and structural flag and rejects invalid edits atomically', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const wallId = engine.getDocument().openings.find((o) => o.catalogId === 'door_single')?.wallId
    if (!wallId) throw new Error('missing door')
    engine.modifyWall({
      wallId,
      lengthCm: 550,
      thickness: 22,
      height: 290,
      isStructural: false,
      frontColor: '#AAAAAA',
      backColor: '#BBBBBB',
    })
    const geom = getWallGeometry(engine.getDocument(), wallId)
    if (!geom) throw new Error('missing wall')
    expect(geom.length).toBe(550)
    expect(geom.wall).toMatchObject({
      thickness: 22,
      height: 290,
      isStructural: false,
      frontSurface: { color: '#AAAAAA' },
      backSurface: { color: '#BBBBBB' },
    })
    engine.modifyWall({ wallId, corner: { ...geom.end, x: 500, y: 40 } })
    expect(engine.getDigest().totalAreaSqm).toBe(19)
    const rev = engine.getRevision()
    expect(() => engine.modifyWall({ wallId, height: 190 })).toThrow('墙高')
    expect(() => engine.modifyWall({ wallId, lengthCm: 100 })).toThrow('门窗')
    expect(() => engine.modifyWall({ wallId, corner: { ...geom.end, x: 300, y: 500 } })).toThrow(
      '穿过门窗',
    )
    expect(() => engine.modifyWall({ wallId, corner: { ...geom.end, x: 0, y: 0 } })).toThrow('重合')
    expect(() => engine.modifyWall({ wallId, thickness: -1 })).toThrow()
    expect(() => engine.modifyWall({ wallId, shiftCm: 0, lengthCm: 10 })).toThrow()
    engine.modifyWall({ wallId, height: 290 })
    expect(engine.getRevision()).toBe(rev)
  })

  it('moves wall hosts and their surface items and detaches hosts on deletion', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const before = engine.getDocument()
    const child = before.items.find((i) => i.catalogId === 'monitor_setup')
    if (!child || child.host.type !== 'item') throw new Error('missing child')
    const parentId = child.host.itemId
    const parent = before.items.find((i) => i.id === parentId)
    if (!parent || parent.host.type !== 'wall') throw new Error('missing host')
    const wallId = parent.host.wallId
    engine.modifyWall({ wallId, shiftCm: 10 })
    const after = engine.getDocument()
    for (const item of [parent, child]) {
      const t = after.items.find((i) => i.id === item.id)?.transform
      if (!t) throw new Error('missing item')
      expect(Math.hypot(t.x - item.transform.x, t.y - item.transform.y)).toBeCloseTo(10)
    }
    engine.removeWall(wallId)
    expect(engine.getDocument().items.find((i) => i.id === parent.id)?.host.type).toBe('none')
  })

  it('detects collinear wall chains and commits group shift, length, height and aligned finishes atomically', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const before = engine.getDocument()
    const digest = engine.getDigest()
    const livingNorthId = digest.rooms
      .find((r) => r.name === '起居客厅')
      ?.walls.find((w) => w.direction === 'N')?.wallId
    const bedNorthId = digest.rooms
      .find((r) => r.name === '静谧主卧')
      ?.walls.find((w) => w.direction === 'N')?.wallId
    const westWallId = digest.rooms
      .find((r) => r.name === '起居客厅')
      ?.walls.find((w) => w.direction === 'W')?.wallId
    if (!livingNorthId || !bedNorthId || !westWallId) throw new Error('missing starter walls')

    const collinearIds = getCollinearWallIds(before, livingNorthId)
    expect(collinearIds).toEqual([livingNorthId, bedNorthId])
    expect(getCollinearWallIds(before, bedNorthId)).toEqual([livingNorthId, bedNorthId])

    const chain = getCollinearChainGeometry(before, [bedNorthId, livingNorthId])
    expect(chain).toMatchObject({
      wallIds: [livingNorthId, bedNorthId],
      startWallId: livingNorthId,
      endWallId: bedNorthId,
      length: 900,
    })

    // Collinear group shift moves both segments together without skewing the shared divider.
    const shiftPreview = previewWallGroupEdit(before, { wallIds: collinearIds, shiftCm: -30 })
    expect(engine.getDocument()).toEqual(before)
    const rev = engine.getRevision()
    engine.modifyWalls({ wallIds: collinearIds, shiftCm: -30 })
    expect(engine.getRevision()).toBe(rev + 1)
    expect(engine.getDocument()).toEqual(shiftPreview)
    for (const id of collinearIds) {
      const g = getWallGeometry(engine.getDocument(), id)
      expect(g?.start.y).toBe(-30)
      expect(g?.end.y).toBe(-30)
    }
    engine.undo()
    expect(engine.getDocument()).toEqual(before)

    // Total length fixes outer A and extends outer B; shared dimensions and finishes update all walls.
    engine.modifyWalls({
      wallIds: collinearIds,
      lengthCm: 940,
      height: 310,
      thickness: 20,
      isStructural: false,
      frontColor: '#D0D8D4',
      backColor: '#B8C2BC',
    })
    const afterEdit = engine.getDocument()
    expect(getCollinearChainGeometry(afterEdit, collinearIds)?.length).toBe(940)
    for (const id of collinearIds) {
      const wall = afterEdit.floorplan.walls.find((w) => w.id === id)
      expect(wall).toMatchObject({
        height: 310,
        thickness: 20,
        isStructural: false,
        frontSurface: { color: '#D0D8D4' },
        backSurface: { color: '#B8C2BC' },
      })
    }
    engine.undo()
    expect(engine.getDocument()).toEqual(before)

    // Non-collinear selection rejects shift/length but accepts shared height/thickness/finishes.
    const nonCollinear = [livingNorthId, westWallId]
    expect(getCollinearChainGeometry(before, nonCollinear)).toBeUndefined()
    expect(() => engine.modifyWalls({ wallIds: nonCollinear, shiftCm: 20 })).toThrow('共线')
    expect(() => engine.modifyWalls({ wallIds: nonCollinear, lengthCm: 600 })).toThrow('共线')
    engine.modifyWalls({ wallIds: nonCollinear, height: 300 })
    for (const id of nonCollinear) {
      expect(engine.getDocument().floorplan.walls.find((w) => w.id === id)?.height).toBe(300)
    }
  })

  it('aligns front/back colors across collinear segments with opposite start-to-end directions', () => {
    const engine = new TraceRoomEngine()
    const first = engine.addWall(0, 0, 200, 0)
    const second = engine.addWall(400, 0, 200, 0)
    const ids = getCollinearWallIds(engine.getDocument(), first.wallId)
    expect(ids).toEqual([first.wallId, second.wallId])

    engine.modifyWalls({ wallIds: ids, frontColor: '#112233', backColor: '#445566' })
    const doc = engine.getDocument()
    const w1 = doc.floorplan.walls.find((w) => w.id === first.wallId)
    const w2 = doc.floorplan.walls.find((w) => w.id === second.wallId)
    expect(w1?.frontSurface.color).toBe('#112233')
    expect(w1?.backSurface.color).toBe('#445566')
    // Second wall is reversed relative to chain tangent, so its backSurface faces the chain front.
    expect(w2?.backSurface.color).toBe('#112233')
    expect(w2?.frontSurface.color).toBe('#445566')
  })

  it('maps split and overlapping walls in preview results and rejects sliver crossings under 10 cm', () => {
    const e = new TraceRoomEngine(createStarterStudioDoc())
    const { wallId: freeVert } = e.addWall(220, -180, 220, -80)
    const beforeVert = e.getDocument()
    const gVert = getWallGeometry(beforeVert, freeVert)
    if (!gVert) throw new Error('missing vertical wall')

    // Dragging the B end past the north wall splits both walls and returns both collinear pieces.
    const crossPreview = previewWallEditResult(beforeVert, {
      wallId: freeVert,
      corner: { ...gVert.end, x: 220, y: 120 },
    })
    expect(crossPreview.wallIds).toHaveLength(2)
    expect(getCollinearChainGeometry(crossPreview.doc, crossPreview.wallIds)?.length).toBe(300)

    // Tiny sliver crossings (< 10 cm) and near-vertex uncut crossings (< 2 cm) are rejected atomically.
    expect(() =>
      previewWallEditResult(beforeVert, {
        wallId: freeVert,
        corner: { ...gVert.end, x: 220, y: 5 },
      }),
    ).toThrow('10 cm')
    expect(() =>
      previewWallEditResult(beforeVert, {
        wallId: freeVert,
        corner: { ...gVert.end, x: 220, y: 1.2 },
      }),
    ).toThrow('交点距已有墙角过近')
    expect(() => e.addWall(5, -100, 5, 100)).toThrow('10 cm')
    expect(e.getDocument()).toEqual(beforeVert)

    // Translating a horizontal wall onto the north wall maps every overlapped segment plus the extension.
    const { wallId: freeHoriz } = e.addWall(430, -80, 970, -80)
    const beforeHoriz = e.getDocument()
    const overlapPreview = previewWallGroupEditResult(beforeHoriz, {
      wallIds: [freeHoriz],
      translation: { x: 0, y: 80 },
    })
    expect(overlapPreview.wallIds).toHaveLength(3)
    expect(getCollinearChainGeometry(overlapPreview.doc, overlapPreview.wallIds)?.length).toBe(540)
    expect(
      overlapPreview.wallIds.map((id) => getWallGeometry(overlapPreview.doc, id)?.length),
    ).toEqual([90, 380, 70])

    // Full overlap reuses the existing segment instead of dropping the tracked wall ID.
    const { wallId: covered } = e.addWall(560, -140, 860, -140)
    const coveredPreview = previewWallGroupEditResult(e.getDocument(), {
      wallIds: [covered],
      translation: { x: 0, y: 140 },
    })
    expect(coveredPreview.wallIds).toHaveLength(1)
    expect(getWallGeometry(coveredPreview.doc, coveredPreview.wallIds[0] ?? '')?.length).toBe(300)
  })

  it('supports virtual room dividers without wall area, openings, joints or passage obstruction', () => {
    const engine = new TraceRoomEngine()
    engine.createRectRoom({
      name: '客餐厅',
      role: 'living_room',
      x: 0,
      y: 0,
      widthCm: 600,
      depthCm: 400,
      clearExisting: true,
    })
    const bomBefore = engine.getBom()

    const { wallId: dividerId } = engine.addWall(300, 0, 300, 400, { kind: 'divider' })
    const doc = engine.getDocument()
    expect(doc.floorplan.rooms).toHaveLength(2)
    expect(doc.floorplan.walls.find((w) => w.id === dividerId)?.kind).toBe('divider')

    // Virtual divider adds zero net wall area and never joins solid wall corners or hosts openings
    const bomAfter = engine.getBom()
    expect(bomAfter.totalFloorAreaSqm).toBeCloseTo(bomBefore.totalFloorAreaSqm, 1)
    expect(bomAfter.totalNetWallAreaSqm).toBeCloseTo(bomBefore.totalNetWallAreaSqm, 1)
    expect(() =>
      engine.addOpening({ wallId: dividerId, catalogId: 'door_single', offsetCm: 200 }),
    ).toThrow('虚拟分区线')

    const roomA = engine.getDigest().rooms[0]
    expect(roomA).toBeDefined()
    if (!roomA) throw new Error('Expected roomA')
    expect(() =>
      engine.placeAgainstWall({
        catalogId: 'sofa_3seat',
        roomId: roomA.id,
        wallId: dividerId,
        align: 'center',
      }),
    ).toThrow('虚拟分区线')

    // Furniture straddling a shared virtual divider does not trigger ERR_OUT_OF_BOUNDS
    engine.placeAtPosition({
      catalogId: 'dining_table',
      roomId: roomA.id,
      x: 295,
      y: 200,
      rotationDeg: 0,
      dimensions: { width: 120, depth: 80, height: 75 },
    })
    expect(engine.validate().filter((i) => i.code === 'ERR_OUT_OF_BOUNDS')).toEqual([])

    // Converting a solid wall with an opening into a divider is rejected; without openings it succeeds
    const northWall = roomA.walls.find((w) => w.direction === 'N')?.wallId
    if (!northWall) throw new Error('Expected north wall')
    engine.addOpening({ wallId: northWall, catalogId: 'window_standard', offsetCm: 150 })
    expect(() => engine.modifyWall({ wallId: northWall, kind: 'divider' })).toThrow('先删除门窗')

    engine.modifyWall({ wallId: dividerId, kind: 'wall' })
    expect(engine.getDocument().floorplan.walls.find((w) => w.id === dividerId)?.kind).toBe('wall')
    expect(engine.getBom().totalNetWallAreaSqm).toBeGreaterThan(bomBefore.totalNetWallAreaSqm)
  })
})
