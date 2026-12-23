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

  it('exits constrained placement and clears wall selection on a 3D switch', () => {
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
    expect(state().selectedWallId).toBeNull()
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
})
