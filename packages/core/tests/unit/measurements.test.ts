import { describe, expect, it } from 'vitest'
import {
  TraceRoomEngine,
  createBlankRoomDoc,
  createStarterStudioDoc,
  getWallGeometry,
  measureRoomClearances,
  measureWalls,
  previewSelectionMove,
  previewWallEdit,
  resolveItemGapEdit,
  resolveWallAngleEdit,
  resolveWallGapEdit,
} from '../../src/index.js'

function footprint(x: number, y: number, rotationDeg = 0) {
  return {
    transform: { x, y, z: 0, rotationDeg },
    dimensions: { width: 80, depth: 40, height: 70 },
  }
}

describe('Room measurements', () => {
  it('measures the rotated footprint to every inner wall even beyond furniture and 320 cm', () => {
    const doc = createStarterStudioDoc()
    const result = measureRoomClearances(doc, footprint(100, 100))
    expect(result?.roomName).toBe('起居客厅')
    expect(
      Object.fromEntries((result?.rulers ?? []).map((r) => [r.direction, r.distanceCm])),
    ).toEqual({ W: 51, E: 371, N: 71, S: 311 })
    const tilted = measureRoomClearances(doc, footprint(100, 100, 45))
    expect(tilted?.rulers.find((r) => r.direction === 'W')?.distanceCm).toBe(48.6)
    expect(
      measureRoomClearances(doc, footprint(49, 200))?.rulers.find((r) => r.direction === 'W')
        ?.distanceCm,
    ).toBe(0)
    expect(
      measureRoomClearances(doc, footprint(45, 200, 12))?.rulers.find((r) => r.direction === 'W')
        ?.distanceCm,
    ).toBe(0)
    expect(measureRoomClearances(doc, footprint(610, 200))?.roomName).toBe('静谧主卧')
    expect(measureRoomClearances(doc, footprint(-80, 100))).toBeUndefined()
  })
  it('caps the nearest point at a split wall endpoint', () => {
    const e = new TraceRoomEngine(createBlankRoomDoc())
    e.addWall(220, 0, 220, 150)
    const gaps = measureRoomClearances(e.getDocument(), footprint(300, 100))?.rulers.filter(
      (r) => r.direction === 'N',
    )
    expect(gaps).toHaveLength(2)
    expect(gaps?.map((g) => g.distanceCm).sort()).toEqual([71, 81.5])
  })
  it('resolves both sides of a partition and previews wall angles and distances without mutation', () => {
    const doc = createStarterStudioDoc()
    const shared = doc.floorplan.walls.find((w) => {
      const g = getWallGeometry(doc, w.id)
      return g?.start.x === 520 && g.end.x === 520
    })
    if (!shared) throw new Error('missing partition')
    const read = (source: typeof doc) => measureWalls(source, [shared.id])[0]
    const initial = read(doc)
    expect(initial?.sides.map((s) => [s.direction, s.opposite[0]?.distanceCm])).toEqual([
      ['E', 502],
      ['W', 362],
    ])
    expect(initial?.angles.map((a) => a.angleDeg)).toEqual([90, 90, 90, 90])
    const shifted = previewWallEdit(doc, { wallId: shared.id, shiftCm: 20 })
    expect(read(shifted)?.sides.map((s) => s.opposite[0]?.distanceCm)).toEqual([482, 382])
    const tilted = previewWallEdit(doc, {
      wallId: shared.id,
      corner: { id: shared.startId, x: 480, y: 0 },
    })
    expect(read(tilted)?.angles.map((a) => a.angleDeg)).toContain(84.8)
    expect(read(tilted)?.sides.every((s) => s.opposite.length === 0)).toBe(true)
    expect(read(doc)).toEqual(initial)
  })
  it('clears a rotated footprint to exact tenths including contact and rejects invalid gaps', () => {
    const e = new TraceRoomEngine(createStarterStudioDoc())
    const gap = (value: number) =>
      e.modifyItem(resolveItemGapEdit(e.getDocument(), 'it7', 'w1', value))
    expect(() => gap(349)).toThrow('房间')
    expect(gap(0).transform.y).toBe(46)
    expect(gap(44.5).transform.y).toBe(90.5)
    e.modifyItem({ itemId: 'it7', rotationDeg: 35 })
    const item = gap(16.7)
    expect(
      measureRoomClearances(e.getDocument(), item)?.rulers.find((r) => r.wallId === 'w1')
        ?.distanceCm,
    ).toBe(16.7)
    for (const value of [-1, Number.NaN, 1.01, 500]) expect(() => gap(value)).toThrow()
  })
  it('edits opposite faces from either room and keeps the pivot fixed when setting the angle', () => {
    const doc = createStarterStudioDoc()
    const e = new TraceRoomEngine(doc)
    e.modifyWalls(resolveWallGapEdit(doc, ['w2'], 'w2', 'w4', 512.3))
    expect(
      measureWalls(e.getDocument(), ['w2'])[0]?.sides.map((s) => s.opposite[0]?.distanceCm),
    ).toEqual([512.3, 351.7])
    e.modifyWalls(resolveWallGapEdit(e.getDocument(), ['w2'], 'w2', 'w6', 362))
    expect(getWallGeometry(e.getDocument(), 'w2')?.start.x).toBe(520)
    const angle = (value: number) => resolveWallAngleEdit(doc, 'w1', 'w4', 'c1', value)
    e.modifyWall(angle(85.5))
    const next = e.getDocument()
    expect(measureWalls(next, ['w1'])[0]?.angles[0]?.angleDeg).toBe(85.5)
    expect(getWallGeometry(next, 'w4')).toEqual(getWallGeometry(doc, 'w4'))
    for (const value of [0, Number.NaN, 180.1, 45.22]) expect(() => angle(value)).toThrow()
  })
  it('moves shared corners and attached objects once and restores all in one undo', () => {
    const e = new TraceRoomEngine(createStarterStudioDoc())
    const before = e.getDocument()
    const input = {
      selectedWallIds: ['w1', 'w4'],
      selectedOpeningIds: ['op2'],
      selectedItemIds: ['it1', 'it7', 'it12', 'it13'],
      translation: { x: -20, y: -30 },
    }
    const { next } = previewSelectionMove(before, input)
    expect(e.getDocument()).toEqual(before)
    expect(getWallGeometry(next, 'w1')?.start).toMatchObject({ x: -20, y: -30 })
    expect(next.openings.find((o) => o.id === 'op2')?.offsetCm).toBe(95)
    for (const id of input.selectedItemIds) {
      const item = before.items.find((i) => i.id === id)
      if (!item) throw new Error('missing item')
      expect(next.items.find((i) => i.id === id)?.transform).toMatchObject({
        x: item.transform.x - 20,
        y: item.transform.y - 30,
      })
    }
    e.moveSelection(input)
    expect(e.getDocument().items).toEqual(next.items)
    e.undo()
    expect(e.getDocument().items).toEqual(before.items)
    expect(e.getDocument().floorplan).toEqual(before.floorplan)
  })
  it('slides a group along an unselected host wall and refuses a partial move', () => {
    const e = new TraceRoomEngine(createStarterStudioDoc())
    const input = {
      selectedWallIds: [],
      selectedOpeningIds: ['op2'],
      selectedItemIds: ['it7', 'it10'],
      translation: { x: 20, y: -30 },
    }
    e.moveSelection(input)
    expect(e.getDocument().openings.find((o) => o.id === 'op2')?.offsetCm).toBe(115)
    expect(e.getDocument().items.find((i) => i.id === 'it7')?.transform).toMatchObject({
      x: 365,
      y: 80,
    })
    e.modifyItem({ itemId: 'it10', locked: true })
    const before = e.getDocument()
    expect(() => e.moveSelection(input)).toThrow('已锁定')
    expect(e.getDocument()).toEqual(before)
  })
  it('keeps a precise endpoint even within ordinary corner snapping range', () => {
    const engine = new TraceRoomEngine()
    engine.addWall(200, 0, 200, 180)
    const { wallId } = engine.addWall(0, 0, 195.3, 0, { precise: true })
    expect(getWallGeometry(engine.getDocument(), wallId)?.length).toBe(195.3)
    expect(() => engine.addWall(0, 180, 199, 180, { precise: true })).toThrow('不足 2 cm')
  })
})
