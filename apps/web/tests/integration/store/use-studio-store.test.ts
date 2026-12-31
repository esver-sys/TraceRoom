import { getCollinearWallIds } from '@traceroom/core'
import { afterEach, describe, expect, it } from 'vitest'
import { useStudioStore } from '../../../src/store/use-studio-store.js'

const initial = useStudioStore.getInitialState()
const state = useStudioStore.getState
const wall = initial.doc.floorplan.walls[0]
const opening = initial.doc.openings[0]
const item = initial.doc.items[0]
if (!wall || !opening || !item) throw new Error('Incomplete studio fixture')

afterEach(() => {
  state().setSelectedItemId(null)
  state().setViewMode('3d')
})

describe('Studio selection and editing', () => {
  it('discards a pending repair on any intervening engine edit', () => {
    const { engine, doc } = state()
    const plant = doc.items.find((i) => i.catalogId === 'plant_pot')
    if (!plant) throw new Error('Missing plant')
    engine.modifyItem({ itemId: plant.id, x: 210, y: -35 })
    const issue = state().issues.find((i) => i.code === 'ERR_OUT_OF_BOUNDS')
    if (!issue) throw new Error('Missing boundary issue')
    const revision = engine.getRevision()
    state().inspectIssue(issue, true)
    expect(state().audit?.repair).toMatchObject({ move: { itemId: plant.id, x: 199, y: 30.5 } })
    expect(engine.getRevision()).toBe(revision)
    engine.modifyItem({ itemId: plant.id, locked: true })
    expect(state().audit).toBeNull()
    state().acceptRepair()
    expect(engine.getRevision()).toBe(revision + 1)
    engine.undo()
    engine.undo()
    expect(state().doc).toEqual(doc)
  })

  it('toggles mixed selections and restores cascaded deletions with one undo', () => {
    const { doc, engine } = state()
    const child = doc.items.find((i) => i.host.type === 'item')
    if (!child || child.host.type !== 'item') throw new Error('Expected surface item')
    const host = child.host.itemId
    state().setSelectedItemId(host)
    state().setSelectedItemId(child.id, true)
    state().setSelectedOpeningId(opening.id, true)
    state().selectWall(opening.wallId, { toggle: true })
    expect(state()).toMatchObject({
      selectedItemId: null,
      selectedOpeningId: null,
      selectedWallId: null,
      selectedWallIds: [opening.wallId],
      selectedOpeningIds: [opening.id],
      selectedItemIds: [host, child.id],
    })
    state().selectWall(opening.wallId, { toggle: true })
    expect(state().selectedWallIds).toEqual([])
    state().selectBox(
      {
        selectedWallIds: [opening.wallId],
        selectedItemIds: [host],
        selectedOpeningIds: [opening.id],
      },
      true,
    )
    expect(state().selectedItemIds).toEqual([host, child.id])
    expect(state().selectedOpeningIds).toEqual([opening.id])
    state().removeSelection()
    expect(state().doc.items.some((i) => i.id === host || i.id === child.id)).toBe(false)
    expect(state().doc.openings.some((o) => o.id === opening.id)).toBe(false)
    expect(state().doc.floorplan.walls.some((w) => w.id === opening.wallId)).toBe(false)
    expect(state()).toMatchObject({
      selectedWallIds: [],
      selectedItemIds: [],
      selectedOpeningIds: [],
    })
    engine.undo()
    expect(state().doc).toEqual(doc)
  })

  it('keeps walls, items and openings mutually exclusive', () => {
    state().setViewMode('2d')
    state().setSelectedItemId(item.id)
    state().setSelectedWallId(wall.id)
    expect(state()).toMatchObject({
      selectedItemId: null,
      selectedWallId: wall.id,
      rightTab: 'inspector',
    })
    state().setSelectedOpeningId(opening.id)
    expect(state().selectedWallId).toBeNull()
    state().setSelectedItemId(item.id)
    expect(state().selectedOpeningId).toBeNull()
  })

  it('exits constrained placement while preserving wall and opening selection on a 3D switch', () => {
    state().setSelectedWallId(wall.id)
    state().setTool({ catalogId: 'window_standard', wallId: wall.id })
    expect(state()).toMatchObject({
      viewMode: '2d',
      selectedWallId: null,
      tool: { wallId: wall.id },
    })
    state().setViewMode('3d')
    expect(state().tool).toBe('select')
    state().setViewMode('2d')
    state().setSelectedWallId(wall.id)
    state().setViewMode('3d')
    expect(state().selectedWallId).toBe(wall.id)
    state().setSelectedOpeningId(opening.id)
    state().setViewMode('2d')
    expect(state().selectedOpeningId).toBe(opening.id)
  })

  it('refreshes areas and clears obsolete selections on engine changes', () => {
    state().setViewMode('2d')
    state().setSelectedWallId(wall.id)
    const { engine } = state()
    engine.modifyWall({ wallId: wall.id, shiftCm: -20 })
    expect(state().bom.totalFloorAreaSqm).not.toBe(initial.bom.totalFloorAreaSqm)
    expect(state().selectedWallId).toBe(wall.id)
    engine.removeWall(wall.id)
    expect(state().selectedWallId).toBeNull()
    engine.undo()
    engine.undo()
    expect(state().doc).toEqual(initial.doc)
  })

  it('clears stale item, room and highlight selections when removed or undone', () => {
    const { engine } = state()
    const room = state().doc.floorplan.rooms[0]
    if (!room) throw new Error('Expected room')

    state().setSelectedItemId(item.id)
    state().setHighlightedAddedIds([item.id])
    engine.removeItem(item.id)
    expect(state().selectedItemId).toBeNull()
    expect(state().highlightedAddedIds).toEqual([])
    engine.undo()

    state().setSelectedRoomId(room.id)
    const sharedWall = state().doc.floorplan.walls.find((w) => {
      const hasOpening = state().doc.openings.some(
        (op) => op.wallId === w.id && op.catalogId === 'door_single' && op.offsetCm === 360,
      )
      return hasOpening
    })
    if (!sharedWall) throw new Error('Expected shared divider wall')
    engine.removeWall(sharedWall.id)
    expect(state().doc.floorplan.rooms.some((r) => r.id === state().selectedRoomId)).toBe(
      state().selectedRoomId !== null,
    )
    engine.undo()
    expect(state().doc).toEqual(initial.doc)
  })

  it('keeps a duplicate attached to a rotated desk through motion and deletion', () => {
    const { engine } = state()
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 200, y: 200, rotationDeg: 90 })
    const lamp = engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
      align: 'center',
    })
    state().setSelectedItemId(lamp.id)
    const copy = state().duplicateSelectedItem()
    expect(copy?.host).toMatchObject({ type: 'item', itemId: desk.id })
    engine.modifyItem({ itemId: desk.id, x: 300, rotationDeg: 0 })
    const moved = state().doc.items.find((i) => i.id === copy?.id)
    expect(moved?.transform.x).toBe(327)
    expect(moved?.transform.y).toBe(200)
    engine.removeItem(desk.id)
    expect(state().doc.items.some((i) => i.id === copy?.id)).toBe(false)
    for (let i = 0; i < 5; i++) engine.undo()
    expect(state().doc).toEqual(initial.doc)
  })

  it('duplicates the selected item in a single undoable step and clears selection on undo', () => {
    const { engine } = state()
    const beforeCount = state().doc.items.length
    state().setSelectedItemId(item.id)
    const duplicated = state().duplicateSelectedItem()
    expect(duplicated).not.toBeNull()
    if (!duplicated) return
    expect(duplicated.id).not.toBe(item.id)
    expect(duplicated.catalogId).toBe(item.catalogId)
    expect(duplicated.dimensions).toEqual(item.dimensions)
    expect(duplicated.colors).toEqual(item.colors)
    expect(state().selectedItemId).toBe(duplicated.id)
    expect(state().doc.items).toHaveLength(beforeCount + 1)
    expect(state().undoLabel).toBe(`复制「${item.name}」`)

    engine.undo()
    expect(state().doc.items).toHaveLength(beforeCount)
    expect(state().selectedItemId).toBeNull()
    expect(state().doc).toEqual(initial.doc)
  })

  it('switches between single, collinear chain and Shift-toggled multi-wall selections and deletes atomically', () => {
    const { engine } = state()
    const collinearIds = getCollinearWallIds(state().doc, wall.id)
    expect(collinearIds).toHaveLength(2)
    const secondId = collinearIds.find((id) => id !== wall.id)
    if (!secondId) throw new Error('Expected collinear neighbor wall')

    // Single select -> collinear chain select keeps clicked anchor while selecting all collinear segments.
    state().selectWall(secondId)
    expect(state().selectedWallId).toBe(secondId)
    expect(state().selectedWallIds).toEqual([secondId])

    state().selectWall(secondId, { chain: true })
    expect(state().selectedWallId).toBe(secondId)
    expect(state().selectedWallIds).toEqual(collinearIds)

    // Switch back to single segment via inspector helper, then toggle second segment with Shift.
    state().setSelectedWallIds([secondId])
    expect(state().selectedWallIds).toEqual([secondId])

    state().selectWall(wall.id, { toggle: true })
    expect(state().selectedWallIds).toEqual([secondId, wall.id])
    state().selectWall(wall.id, { toggle: true })
    expect(state().selectedWallIds).toEqual([secondId])

    // Deleting a multi-wall selection commits as a single undoable step.
    state().setSelectedWallIds(collinearIds)
    const beforeWalls = state().doc.floorplan.walls.length
    state().removeSelectedWall()
    expect(state().doc.floorplan.walls).toHaveLength(beforeWalls - 2)
    expect(state().selectedWallId).toBeNull()
    expect(state().selectedWallIds).toEqual([])
    engine.undo()
    expect(state().doc.floorplan.walls).toHaveLength(beforeWalls)
    expect(state().doc).toEqual(initial.doc)
  })

  it('preserves item placement across 2D/3D switches, exits measure in 3D, and toggles sidebars and snapping', () => {
    state().setViewMode('3d')
    state().setTool({ kind: 'item', catalogId: 'sofa_3seat' })
    expect(state().viewMode).toBe('3d')
    expect(state().tool).toEqual({ kind: 'item', catalogId: 'sofa_3seat' })
    state().setViewMode('2d')
    expect(state().tool).toEqual({ kind: 'item', catalogId: 'sofa_3seat' })
    state().setViewMode('3d')
    expect(state().tool).toEqual({ kind: 'item', catalogId: 'sofa_3seat' })

    state().setTool('measure')
    expect(state().viewMode).toBe('2d')
    expect(state().tool).toBe('measure')
    state().setViewMode('3d')
    expect(state().tool).toBe('select')

    expect(state().snappingEnabled).toBe(true)
    state().toggleSnapping()
    expect(state().snappingEnabled).toBe(false)
    state().setSnappingEnabled(true)
    expect(state().snappingEnabled).toBe(true)

    expect(state().leftSidebarCollapsed).toBe(false)
    state().toggleLeftSidebar()
    expect(state().leftSidebarCollapsed).toBe(true)
    state().setLeftTab('audit')
    expect(state().leftSidebarCollapsed).toBe(false)
    expect(state().leftTab).toBe('audit')

    state().toggleRightSidebar()
    expect(state().rightSidebarCollapsed).toBe(true)
    state().setRightSidebarCollapsed(false)
    expect(state().rightSidebarCollapsed).toBe(false)
  })

  it('tracks unsaved changes, toggles auto-save, imports as a new project ID and jumps history timeline', async () => {
    const { engine } = state()
    state().loadTemplate('studio')
    expect(state().hasUnsavedChanges).toBe(false)
    expect(state().autoSaveEnabled).toBe(true)

    state().setAutoSaveEnabled(false)
    expect(state().autoSaveEnabled).toBe(false)

    engine.setTitle('测试项目 A')
    engine.setTheme('blueprint')
    expect(state().hasUnsavedChanges).toBe(true)

    const exported = state().doc
    const originalId = exported.meta.id

    // Timeline reflects recent operations and supports multi-step jumping
    expect(state().historyTimeline.length).toBeGreaterThanOrEqual(2)
    state().jumpHistory(-1)
    expect(state().doc.meta.theme).toBe('paper_oak')

    // Importing JSON (even with legacy variants) always creates a brand-new project ID
    await state().importProjectDocument(
      { ...exported, activeVariantId: 'v1', variants: [] },
      'exported.traceroom.json',
    )
    expect(state().doc.meta.id).not.toBe(originalId)
    expect(state().doc.meta.title).toBe('测试项目 A')
    expect(state().doc.meta.theme).toBe('blueprint')
    expect(state().hasUnsavedChanges).toBe(false)

    state().setAutoSaveEnabled(true)
    state().loadTemplate('studio')
  })

  it('tracks split wall segments after crossing edits and restores single selection on undo', () => {
    const { engine } = state()
    state().loadTemplate('studio')
    const { wallId } = engine.addWall(220, -180, 220, -80)
    const wall = state().doc.floorplan.walls.find((w) => w.id === wallId)
    if (!wall) throw new Error('Expected vertical wall')

    state().selectWall(wallId)
    state().commitWallEdit({ wallId, corner: { id: wall.endId, x: 220, y: 120 } })
    expect(state().selectedWallIds).toHaveLength(2)
    expect(state().selectedWallIds).toContain(wallId)

    state().undo()
    expect(state().selectedWallIds).toEqual([wallId])
    state().loadTemplate('studio')
  })

  it('loads expanded starter templates and switches draw_divider tool cleanly', () => {
    for (const id of ['two_bedroom', 'three_bedroom', 'open_l_plan', 'compact_loft'] as const) {
      state().loadTemplate(id)
      expect(state().issues.filter((i) => i.severity === 'error')).toEqual([])
      expect(state().doc.floorplan.rooms.length).toBeGreaterThanOrEqual(3)
    }
    state().setTool('draw_divider')
    expect(state().viewMode).toBe('2d')
    expect(state().tool).toBe('draw_divider')
    state().setViewMode('3d')
    expect(state().tool).toBe('select')
    state().loadTemplate('studio')
  })

  it('calibrates local floorplan underlay around the midpoint without mutating SceneDocument', () => {
    state().loadTemplate('studio')
    const docBefore = JSON.stringify(state().doc)
    const sampleUrl = 'data:image/png;base64,iVBORw0KGgo='

    state().setUnderlay({
      imageDataUrl: sampleUrl,
      naturalWidth: 1000,
      naturalHeight: 800,
      cmPerPixel: 0.5,
      offsetX: 250,
      offsetY: 200,
      rotationDeg: 0,
      opacity: 0.45,
      visible: true,
      locked: false,
    })
    expect(state().viewMode).toBe('2d')
    expect(state().underlay?.cmPerPixel).toBe(0.5)

    // Simulate a locked 2-point calibration: 200 px currently spanning 100 cm -> real length 400 cm
    state().setTool('calibrate_underlay')
    state().setUnderlayCalibration({
      start: { x: 100, y: 200 },
      end: { x: 200, y: 200 },
      startScreen: { x: 0, y: 0 },
      endScreen: { x: 100, y: 0 },
      midScreen: { x: 50, y: 0 },
      currentCm: 100,
      pixelDistance: 200,
      locked: true,
    })
    expect(state().applyUnderlayCalibration(400)).toBe(true)

    const calibrated = state().underlay
    expect(calibrated?.cmPerPixel).toBeCloseTo(2.0, 4)
    expect(calibrated?.locked).toBe(true)
    // Midpoint (150, 200) scaled by 4x from offset (250, 200) -> 150 + (250 - 150) * 4 = 550
    expect(calibrated?.offsetX).toBeCloseTo(550, 1)
    expect(calibrated?.offsetY).toBeCloseTo(200, 1)
    expect(state().tool).toBe('select')

    // Underlay data stays completely outside SceneDocument
    expect(JSON.stringify(state().doc)).toBe(docBefore)
    expect(JSON.stringify(state().doc)).not.toContain(sampleUrl)

    state().clearUnderlay()
    expect(state().underlay).toBeNull()
  })
})
