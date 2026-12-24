import { describe, expect, it } from 'vitest'
import {
  TraceRoomEngine,
  createBlankRoomDoc,
  createStarterStudioDoc,
  getCollinearChainGeometry,
  getCollinearWallIds,
  getWallGeometry,
  previewWallEdit,
  previewWallGroupEdit,
} from '../../src/index.js'

describe('T junctions and wall editing', () => {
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
      '交叉',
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
})
