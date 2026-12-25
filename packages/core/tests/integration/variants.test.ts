import { describe, expect, it } from 'vitest'
import { TraceRoomEngine, createStarterStudioDoc } from '../../src/index.js'

describe('Design variants, room merge and history timeline', () => {
  it('derives, switches, renames, compares and deletes variants with clean undo/redo', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const initialItems = engine.getDocument().items.length

    // Single implicit variant before explicit branching keeps legacy document shape intact
    expect(engine.getDocument().variants).toBeUndefined()
    expect(engine.listVariants()).toEqual([
      expect.objectContaining({
        id: 'v1',
        name: '主方案',
        isActive: true,
        itemCount: initialItems,
      }),
    ])

    // Derive an empty variant from the shared floorplan
    const v2 = engine.createVariant({ name: '极简办公版', clearItems: true })
    expect(v2.id).toBe('v2')
    expect(engine.getDocument().items).toHaveLength(0)
    expect(engine.getDocument().activeVariantId).toBe('v2')
    engine.setTheme('blueprint')

    const living = engine.getDigest().rooms[0]
    if (!living) throw new Error('Expected living room')
    const desk = engine.placeAtPosition({
      catalogId: 'desk',
      roomId: living.id,
      x: 240,
      y: 200,
      rotationDeg: 0,
    })
    const lamp = engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
      align: 'center',
    })
    expect(engine.getDocument().items).toHaveLength(2)

    // Switch back to primary variant -> restores original items and paper_oak theme
    engine.switchVariant({ variantId: 'v1' })
    expect(engine.getDocument().meta.theme).toBe('paper_oak')
    expect(engine.getDocument().items).toHaveLength(initialItems)

    // Rename v2 and compare v1 vs v2
    engine.renameVariant('v2', '蓝图办公版')
    const cmp = engine.compareVariants('v1', 'v2')
    expect(cmp.left.name).toBe('主方案')
    expect(cmp.right.name).toBe('蓝图办公版')
    expect(cmp.themeDiffers).toBe(true)
    expect(cmp.left.svg).toContain('<svg')
    expect(cmp.right.svg).toContain('<svg')
    expect(cmp.rooms.some((r) => r.roomId === living.id && r.hasDifferences)).toBe(true)

    // Delete v2 leaves only v1; deleting last variant is rejected
    expect(engine.deleteVariant('v2')).toBe(true)
    expect(engine.listVariants()).toHaveLength(1)
    expect(() => engine.deleteVariant('v1')).toThrow('至少需要保留一个方案分支')

    // Undo restores v2 and the lamp on desk
    engine.undo()
    expect(engine.listVariants()).toHaveLength(2)
    engine.switchVariant({ variantId: 'v2' })
    expect(engine.getDocument().items.map((i) => i.id)).toContain(lamp.id)
  })

  it('merges a single room layout from another variant with short-ID conflict remapping and surface child preservation', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const rooms = engine.getDigest().rooms
    const living = rooms[0]
    const bedroom = rooms[1]
    if (!living || !bedroom) throw new Error('Expected two rooms in starter studio')

    const originalBedroomItems = engine.getDocument().items.filter((i) => i.roomId === bedroom.id)

    // Create variant B with empty rooms, add a custom desk + lamp in living room (reusing it1, it2 IDs!)
    const vB = engine.createVariant({ name: '方案 B', clearItems: true })
    engine.updateRoomStyle({
      roomId: living.id,
      name: '阳光工作室',
      floorColor: '#E7ECE6',
      floorPattern: 'grid',
    })
    const desk = engine.placeAtPosition({
      catalogId: 'desk',
      roomId: living.id,
      x: 260,
      y: 220,
      rotationDeg: 0,
      name: '工作长桌',
    })
    engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
      align: 'center',
      name: '工作台灯',
    })

    // Switch back to main variant (v1) and merge ONLY living room from vB
    engine.switchVariant({ variantId: 'v1' })
    const result = engine.mergeVariantRoom({
      sourceVariantId: vB.id,
      roomId: living.id,
      includeRoomStyle: true,
    })
    expect(result).toEqual({ mergedItemCount: 2, roomName: '阳光工作室' })

    const after = engine.getDocument()
    // Living room replaced by vB's 2 items + style, while bedroom items remain intact
    const livingAfter = after.items.filter((i) => i.roomId === living.id)
    const bedroomAfter = after.items.filter((i) => i.roomId === bedroom.id)
    expect(livingAfter.map((i) => i.name).sort()).toEqual(['工作台灯', '工作长桌'])
    expect(bedroomAfter).toEqual(originalBedroomItems)
    expect(after.floorplan.rooms.find((r) => r.id === living.id)).toMatchObject({
      name: '阳光工作室',
      floorColor: '#E7ECE6',
      floorPattern: 'grid',
    })

    // Verify all item IDs are unique and the merged lamp still references the merged desk's remapped ID
    const allIds = after.items.map((i) => i.id)
    expect(new Set(allIds).size).toBe(allIds.length)
    const mergedDesk = livingAfter.find((i) => i.name === '工作长桌')
    const mergedLamp = livingAfter.find((i) => i.name === '工作台灯')
    expect(mergedDesk).toBeDefined()
    expect(mergedLamp?.host).toMatchObject({ type: 'item', itemId: mergedDesk?.id })

    // Moving the merged desk moves the merged lamp together
    if (mergedDesk) {
      engine.modifyItem({ itemId: mergedDesk.id, x: 300 })
      const movedLamp = engine.getDocument().items.find((i) => i.id === mergedLamp?.id)
      expect(movedLamp?.transform.x).toBe(300)
      engine.undo()
    }

    // One undo reverts the entire room merge atomically
    engine.undo()
    const restored = engine.getDocument()
    expect(restored.floorplan.rooms.find((r) => r.id === living.id)?.name).toBe('起居客厅')
    expect(restored.items.filter((i) => i.roomId === living.id).length).toBeGreaterThan(2)
  })

  it('exposes history timeline entries and jumps multiple steps cleanly', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    engine.setTitle('第一步')
    engine.setTheme('blueprint')
    engine.setTitle('第三步')

    const timeline = engine.getHistoryTimeline()
    expect(timeline.map((e) => [e.delta, e.kind, e.label])).toEqual([
      [-1, 'undo', '重命名方案'],
      [-2, 'undo', '切换主题为 blueprint'],
      [-3, 'undo', '重命名方案'],
    ])

    expect(engine.jumpHistory(-2)).toBe(2)
    expect(engine.getDocument().meta.title).toBe('第一步')
    expect(engine.getDocument().meta.theme).toBe('paper_oak')

    const afterJump = engine.getHistoryTimeline()
    expect(afterJump.filter((e) => e.kind === 'redo')).toHaveLength(2)
    expect(engine.jumpHistory(2)).toBe(2)
    expect(engine.getDocument().meta.title).toBe('第三步')
    expect(engine.getDocument().meta.theme).toBe('blueprint')
  })
})
