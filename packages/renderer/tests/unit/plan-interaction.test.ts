import { TraceRoomEngine, createBlankRoomDoc, getWallGeometry } from '@traceroom/core'
import { describe, expect, it } from 'vitest'
import { nearestWall, pickOpening, wallDragInput } from '../../src/plan-interaction.js'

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
})
