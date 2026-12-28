import { describe, expect, it } from 'vitest'
import {
  STARTER_TEMPLATES,
  TraceRoomEngine,
  createBlankRoomDoc,
  createStarterStudioDoc,
  createStarterTemplateDoc,
  runLocalSmartLayout,
} from '../../src/index.js'

describe('TraceRoomEngine', () => {
  it('filters the catalog by category and available space without editing the scene', () => {
    const engine = new TraceRoomEngine()
    const items = engine.listCatalog({ category: 'dining', maxWidth: 40, maxDepth: 42 })
    expect(items.map((item) => item.id)).toEqual(['dining_chair', 'bar_stool'])
    expect(engine.getRevision()).toBe(1)
    expect(engine.canUndo()).toBe(false)
  })

  it('detects single and adjacent rooms accurately with T-junction wall splitting', () => {
    const engine = new TraceRoomEngine()
    engine.createRectRoom({
      name: '客厅',
      role: 'living_room',
      x: 0,
      y: 0,
      widthCm: 600,
      depthCm: 400,
      clearExisting: true,
    })

    let digest = engine.getDigest()
    expect(digest.rooms).toHaveLength(1)
    expect(digest.rooms[0]?.areaSqm).toBeCloseTo(24, 1)

    // Split the 600x400 room vertically down the middle at x=300 using addWall (T-junction)
    engine.addWall(300, 0, 300, 400)
    digest = engine.getDigest()
    expect(digest.rooms).toHaveLength(2)
    expect(digest.totalAreaSqm).toBeCloseTo(24, 1)
  })

  it('handles 8 placement types, vertical layering exemptions, and surface host propagation', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const room = engine.getDigest().rooms[0]
    expect(room).toBeDefined()
    if (!room) return
    const westWall = room.walls.find((w) => w.direction === 'W')
    expect(westWall).toBeDefined()
    if (!westWall) return

    // 1. Kitchen base + wall_mounted upper cabinet overlap in XY but NOT in Z -> zero collision
    const base = engine.placeAgainstWall({
      catalogId: 'kitchen_base',
      roomId: room.id,
      wallId: westWall.wallId,
      align: 'center',
      offsetCm: 0,
    })
    const upper = engine.placeAgainstWall({
      catalogId: 'kitchen_upper',
      roomId: room.id,
      wallId: westWall.wallId,
      align: 'center',
      offsetCm: 0,
    })
    expect(upper.transform.z).toBe(150)

    // 2. Rug (floor_mat) under a desk + lamp on top of desk -> zero collision
    const desk = engine.placeAtPosition({
      catalogId: 'desk',
      roomId: room.id,
      x: 320,
      y: 220,
      rotationDeg: 0,
    })
    engine.placeAtPosition({
      catalogId: 'rug',
      roomId: room.id,
      x: 320,
      y: 220,
      rotationDeg: 0,
    })
    const lamp = engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
      gapCm: 0,
    })
    expect(lamp.transform.z).toBe(desk.dimensions.height)

    const errors = engine.validate().filter((i) => i.severity === 'error')
    expect(errors).toEqual([])

    // 3. Moving desk automatically moves hosted lamp; deleting desk cascades lamp removal
    engine.modifyItem({ itemId: desk.id, x: 350, y: 240 })
    const movedLamp = engine.getDocument().items.find((i) => i.id === lamp.id)
    expect(movedLamp?.transform.x).toBe(350)
    expect(movedLamp?.transform.y).toBe(240)

    engine.removeItem(desk.id)
    expect(engine.getDocument().items.find((i) => i.id === lamp.id)).toBeUndefined()
    expect(base.id).toBeTruthy()
  })

  it('validates the built-in 45sqm studio template with zero errors and generates BOM & SVG', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const issues = engine.validate()
    const errors = issues.filter((i) => i.severity === 'error')
    expect(errors).toEqual([])

    const bom = engine.getBom()
    expect(bom.totalFloorAreaSqm).toBeGreaterThan(35)
    expect(bom.totalNetWallAreaSqm).toBeGreaterThan(50)
    expect(bom.items.length).toBeGreaterThan(8)

    const svg = engine.toSvg()
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('起居客厅')
    expect(svg).toContain('</svg>')
    // Verify architectural 2D door swing arc path is rendered cleanly
    expect(svg).toContain('<path d="M ')
  })

  it('supports atomic batch undo for local smart layout presets', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const initialSnap = engine.getDocument()
    const logs = runLocalSmartLayout(engine, 'cozy_living')
    expect(logs.length).toBeGreaterThan(2)
    expect(engine.canUndo()).toBe(true)

    // Single undo reverts the entire AI layout batch
    expect(engine.undo()).toBe(true)
    expect(engine.getDocument()).toEqual(initialSnap)
  })

  it.each(STARTER_TEMPLATES)(
    'rearranges only the living room on solid walls in $id',
    ({ create }) => {
      const engine = new TraceRoomEngine(create())
      const before = engine.getDocument()
      const previousIssues = engine.validate()
      const living = before.floorplan.rooms.find((r) => r.role === 'living_room')
      if (!living) throw new Error('Missing living room')
      runLocalSmartLayout(engine, 'cozy_living')
      const after = engine.getDocument()
      const kept = before.items.filter(
        (i) => i.roomId !== living.id || i.catalogId === 'structural_pillar',
      )
      expect(after.items).toEqual(expect.arrayContaining(kept))
      const furniture = after.items.filter((i) => i.roomId === living.id)
      expect(furniture).not.toEqual(before.items.filter((i) => i.roomId === living.id))
      for (const catalogId of ['sofa_3seat', 'tv_stand', 'tv_wall', 'wall_art']) {
        const host = furniture.find((i) => i.catalogId === catalogId)?.host
        if (host?.type !== 'wall') throw new Error(`Missing wall for ${catalogId}`)
        expect(after.floorplan.walls.find((w) => w.id === host.wallId)?.kind).toBe('wall')
      }
      const issues = engine.validate()
      expect(issues.filter((i) => i.severity === 'error')).toEqual([])
      expect(previousIssues).toEqual(expect.arrayContaining(issues))
    },
  )

  it('does not clear a dining room when a multi-room plan has no living room', () => {
    const engine = new TraceRoomEngine(createStarterTemplateDoc('two_bedroom'))
    const living = engine.getDigest().rooms.find((r) => r.role === 'living_room')
    if (!living) throw new Error('Missing living room')
    engine.updateRoomStyle({ roomId: living.id, role: 'study' })
    const before = engine.getDocument()
    expect(() => runLocalSmartLayout(engine, 'cozy_living')).toThrow('起居客厅')
    expect(engine.getDocument()).toEqual(before)
  })

  it('rolls back a layout without a usable pair of solid walls', () => {
    const engine = new TraceRoomEngine()
    engine.createRectRoom({ name: '客厅', role: 'living_room', widthCm: 600, depthCm: 400 })
    engine.placeAtPosition({ catalogId: 'coffee_table', x: 200, y: 200 })
    const walls = engine.getDocument().floorplan.walls
    engine.modifyWalls({ wallIds: walls.slice(0, 3).map((w) => w.id), kind: 'divider' })
    const before = engine.getDocument()
    expect(() => runLocalSmartLayout(engine, 'cozy_living')).toThrow('实体墙段')
    expect(engine.getDocument()).toEqual(before)
  })

  it('validates all built-in starter templates with zero blocking errors', () => {
    expect(STARTER_TEMPLATES).toHaveLength(6)
    const failures: Array<{ id: string; errors: unknown[] }> = []
    for (const template of STARTER_TEMPLATES) {
      const doc = createStarterTemplateDoc(template.id)
      const engine = new TraceRoomEngine(doc)
      const errors = engine.validate().filter((i) => i.severity === 'error')
      if (errors.length > 0) failures.push({ id: template.id, errors })
      expect(engine.getDigest().rooms.length, `template ${template.id} rooms`).toBeGreaterThan(0)
      expect(engine.getBom().totalFloorAreaSqm, `template ${template.id} area`).toBeGreaterThan(15)
      expect(engine.toSvg()).toContain('</svg>')
    }
    expect(failures).toEqual([])
  })
})
