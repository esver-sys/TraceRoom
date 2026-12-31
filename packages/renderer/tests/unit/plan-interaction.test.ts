import { TraceRoomEngine, createBlankRoomDoc, getWallGeometry } from '@traceroom/core'
import { describe, expect, it } from 'vitest'
import {
  nearestWall,
  pickOpening,
  snapDrawAngle,
  wallDragInput,
  wallDragInputWithMeta,
} from '../../src/shared/plan-geometry.js'

function plan() {
  const doc = createBlankRoomDoc()
  const walls = doc.floorplan.walls.map((w) => {
    const geom = getWallGeometry(doc, w.id)
    if (!geom) throw new Error('missing wall')
    return { geom }
  })
  return { doc, walls }
}

describe('Plan interaction without a browser', () => {
  it('matches the nearest wall, honours a locked target and scales the snap margin', () => {
    const { walls } = plan()
    const top = nearestWall(walls, { x: 100, y: 5 }, 4)
    expect(top?.offsetCm).toBeCloseTo(100)
    expect(nearestWall(walls, { x: 500, y: 100 }, 4, top?.geom.wall.id)).toBeUndefined()
    expect(nearestWall(walls, { x: 100, y: 20 }, 4)).toBeUndefined()
    expect(nearestWall(walls, { x: 100, y: 20 }, 14)?.geom.wall.id).toBe(top?.geom.wall.id)
  })

  it('picks the door opening and leaf but leaves the sector interior free for furniture', () => {
    const { doc, walls } = plan()
    const pick = (x: number, y: number) => pickOpening(walls, doc.openings, { x, y }, 1)
    expect(pick(105, 0)?.grabOffset).toBeCloseTo(10)
    expect(pick(54, 64)?.opening.catalogId).toBe('door_single')
    expect(pick(85, 40)).toBeUndefined()
    expect(pick(250, 400)?.opening.catalogId).toBe('window_standard')
  })

  it('projects diagonal drags onto the normal and preserves the corner grab offset', () => {
    const engine = new TraceRoomEngine()
    const { wallId } = engine.addWall(0, 0, 300, 400)
    const g = getWallGeometry(engine.getDocument(), wallId)
    if (!g) throw new Error('missing wall')
    const p = { x: 4, y: 6 }
    expect(wallDragInput(g, p, { x: 34, y: 46 })).toEqual({ wallId, shiftCm: 0 })
    expect(wallDragInput(g, p, { x: -36, y: 36 })).toEqual({ wallId, shiftCm: 50 })
    expect(wallDragInput(g, p, { x: 34, y: 46 }, g.start).corner).toEqual({
      ...g.start,
      x: 30,
      y: 40,
    })
  })

  it('snaps dragged corners to 0/45/90 degrees along adjacent walls and supports Shift free angle', () => {
    const { walls } = plan()
    const north = walls.find((w) => w.geom.start.y === 0 && w.geom.end.y === 0)?.geom
    if (!north) throw new Error('missing north wall')
    const startCorner = north.start.x === 0 ? north.start : north.end

    // Slight vertical hand tremor while stretching horizontally stays strictly 0 deg.
    const horiz = wallDragInputWithMeta(north, startCorner, { x: -40, y: 5.5 }, startCorner, {
      walls,
    })
    expect(horiz.snapped).toBe(true)
    expect(horiz.angleDeg).toBe(0)
    expect(horiz.input.corner).toEqual({ id: startCorner.id, x: -40, y: 0 })

    // Slight horizontal tremor while extending along the adjacent vertical wall snaps to x=0.
    const vert = wallDragInputWithMeta(north, startCorner, { x: 4.5, y: -45 }, startCorner, {
      walls,
    })
    expect(vert.snapped).toBe(true)
    expect(vert.input.corner).toEqual({ id: startCorner.id, x: 0, y: -45 })

    // Shift disables angle snapping for deliberate free angles.
    const free = wallDragInputWithMeta(north, startCorner, { x: -40, y: 5.5 }, startCorner, {
      walls,
      freeAngle: true,
    })
    expect(free.snapped).toBe(false)
    expect(free.input.corner).toEqual({ id: startCorner.id, x: -40, y: 5.5 })

    // Near-45-degree drag on an isolated wall snaps to an exact 45-degree diagonal.
    const isolated = new TraceRoomEngine()
    const { wallId } = isolated.addWall(0, 0, 200, 0)
    const g = getWallGeometry(isolated.getDocument(), wallId)
    if (!g) throw new Error('missing wall')
    const diag = wallDragInputWithMeta(g, g.start, { x: 50, y: 148 }, g.start)
    expect(diag.snapped).toBe(true)
    expect(diag.angleDeg).toBe(135)
    expect(diag.input.corner).toEqual({ id: g.start.id, x: 51, y: 149 })
  })

  it('snaps a free end to the face centerline and respects Shift for a deliberate gap', () => {
    const engine = new TraceRoomEngine()
    engine.addWall(0, 0, 500, 0)
    const { wallId } = engine.addWall(200, 150, 200, 60)
    const doc = engine.getDocument()
    const walls = doc.floorplan.walls.map((w) => {
      const geom = getWallGeometry(doc, w.id)
      if (!geom) throw new Error('missing wall')
      return { geom }
    })
    const g = getWallGeometry(doc, wallId)
    if (!g) throw new Error('missing wall')
    const drag = (freeAngle: boolean) =>
      wallDragInputWithMeta(g, g.end, { x: 200, y: 11 }, g.end, { walls, freeAngle })
    expect(drag(true).input.corner?.y).toBe(11)
    expect(drag(false).input.corner?.y).toBe(0)
    engine.modifyWall(drag(false).input)
    expect(engine.getDocument().floorplan.walls).toHaveLength(3)
  })
  it('snaps drawn walls to 0/45/90 degrees and honours freeAngle', () => {
    expect(snapDrawAngle({ x: 100, y: 100 }, { x: 250, y: 121 }, false)).toEqual({
      x: 250,
      y: 100,
    })
    expect(snapDrawAngle({ x: 100, y: 100 }, { x: 112, y: 260 }, false)).toEqual({
      x: 100,
      y: 260,
    })
    expect(snapDrawAngle({ x: 100, y: 100 }, { x: 242, y: 248 }, false)).toEqual({
      x: 250,
      y: 250,
    })
    expect(snapDrawAngle({ x: 100, y: 100 }, { x: 242, y: 248 }, true)).toEqual({
      x: 240,
      y: 250,
    })
  })
})
