import {
  TraceRoomEngine,
  createBlankRoomDoc,
  createStarterStudioDoc,
  getCollinearWallIds,
  getWallGeometry,
} from '@traceroom/core'
import { type Camera, Mesh, type Scene, Vector3 } from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TraceRoomViewport, type ViewportCallbacks } from '../../src/index.js'

// Keep the real camera, raycaster and scene graph. Only the browser and GPU boundary is stubbed.
vi.mock('three', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = Object.assign(new EventTarget(), {
      style: { cursor: '' },
      getBoundingClientRect: () => ({
        left: 20,
        top: 40,
        width: host.clientWidth,
        height: host.clientHeight,
      }),
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
      releasePointerCapture: vi.fn(),
      remove: vi.fn(),
      toDataURL: (type: string) => `data:${type}`,
    })
    setPixelRatio = vi.fn()
    setSize = vi.fn()
    info = { memory: { geometries: 17, textures: 3 } }
    dispose = release
    render(scene: Scene, camera: Camera) {
      scene.updateMatrixWorld()
      camera.updateMatrixWorld()
      rendered = { scene, camera }
    }
  },
}))

let rendered: { scene: Scene; camera: Camera }
let frame: () => void
let resize: () => void
const release = vi.fn()
const disconnect = vi.fn()
const host = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() }
let viewport: TraceRoomViewport | undefined

function mount(callbacks: ViewportCallbacks, doc = createBlankRoomDoc()) {
  vi.stubGlobal('window', { devicePixelRatio: 1 })
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
    frame = cb
    return 7
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resize = cb
      }
      observe = vi.fn()
      disconnect = disconnect
    },
  )
  const vp = new TraceRoomViewport(host as unknown as HTMLElement, callbacks)
  viewport = vp
  vp.setDocument(doc, true)
  vp.setViewMode('2d')
  frame()
  const canvas: HTMLCanvasElement = host.appendChild.mock.calls[0]?.[0]
  function pointer(type: string, x: number, y: number, options: PointerEventInit = {}, h = 0) {
    const p = new Vector3(x, h, y).project(rendered.camera)
    canvas.dispatchEvent(
      Object.assign(new Event(type), {
        clientX: 20 + ((p.x + 1) * host.clientWidth) / 2,
        clientY: 40 + ((1 - p.y) * host.clientHeight) / 2,
        pointerId: 1,
        button: 0,
        shiftKey: false,
        ...options,
      }),
    )
  }
  return { vp, canvas, pointer, doc }
}

afterEach(() => {
  viewport?.dispose()
  viewport = undefined
  host.clientWidth = 800
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('TraceRoomViewport', () => {
  it('keeps a 3D furniture selection together and cancels without committing', () => {
    const onMoveSelectionCommit = vi.fn()
    const onSelectItem = vi.fn()
    const onMeasurementsChange = vi.fn()
    const { vp, pointer } = mount(
      { onMoveSelectionCommit, onSelectItem, onMeasurementsChange },
      createStarterStudioDoc(),
    )
    vp.setViewMode('3d')
    const ids = { selectedItemIds: ['it4', 'it3'], selectedOpeningIds: [], selectedWallIds: [] }
    vp.setObjectSelection(ids)
    frame()
    const drag = () => {
      pointer('pointerdown', 167.5, 265, {}, 40)
      pointer('pointermove', 197.5, 285, {}, 40)
    }
    drag()
    expect(onMeasurementsChange.mock.lastCall?.[0]?.values.translation.x).toBeGreaterThan(25)
    vp.cancelItemInteraction()
    pointer('pointerup', 197.5, 285, {}, 40)
    expect(onMoveSelectionCommit).not.toHaveBeenCalled()
    frame()
    drag()
    pointer('pointerup', 197.5, 285, {}, 40)
    expect(onMoveSelectionCommit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(ids))
    expect(onSelectItem).not.toHaveBeenCalled()
  })

  it('translates an isolated wall in both axes without changing its size or rotation', () => {
    const engine = new TraceRoomEngine()
    const { wallId } = engine.addWall(0, 0, 300, 0)
    const onWallGroupEditCommit = vi.fn()
    const onMeasurementsChange = vi.fn()
    const { vp, pointer } = mount(
      { onWallGroupEditCommit, onMeasurementsChange },
      engine.getDocument(),
    )
    vp.setSelection(null, null, null, wallId)
    for (const [dx, dy] of [
      [80, 0],
      [0, -60],
      [-80, 35],
    ] as const) {
      pointer('pointerdown', 150, 0)
      pointer('pointermove', 150 + dx, dy)
      expect(onMeasurementsChange.mock.lastCall?.[0]?.values.walls[0]).toMatchObject({
        lengthCm: 300,
        mid: { x: 150 + dx, y: dy },
      })
      expect(onWallGroupEditCommit).not.toHaveBeenCalled()
      pointer('pointerup', 150 + dx, dy)
      expect(onWallGroupEditCommit).toHaveBeenCalledExactlyOnceWith({
        wallIds: [wallId],
        translation: { x: dx, y: dy },
      })
      onWallGroupEditCommit.mockClear()
    }
    vp.setWallCutawayMode('full')
    vp.setViewMode('3d')
    frame()
    pointer('pointerdown', 150, 0, {}, 140)
    pointer('pointermove', 210, 0, {}, 140)
    pointer('pointerup', 210, 0, {}, 140)
    expect(onWallGroupEditCommit.mock.lastCall?.[0].translation.x).toBeGreaterThan(50)
    expect(onWallGroupEditCommit.mock.lastCall?.[0].translation.y).toBeCloseTo(0)
  })

  it('drags connected corners in either view and translates the selected 3D wall on its hit plane', () => {
    const onWallEditCommit = vi.fn()
    const onWallSelectionChange = vi.fn()
    const onMeasurementsChange = vi.fn()
    const { vp, doc, pointer } = mount({
      onWallEditCommit,
      onWallSelectionChange,
      onMeasurementsChange,
    })
    const ids = doc.floorplan.walls
      .filter((w) => {
        const g = getWallGeometry(doc, w.id)
        return g && ((g.start.x === 0 && g.start.y === 0) || (g.end.x === 0 && g.end.y === 0))
      })
      .map((w) => w.id)
    vp.setSelection(null, null, null, ids[0], ids)
    expect(onWallSelectionChange.mock.lastCall?.[0].corners).toHaveLength(3)
    pointer('pointerdown', 0, 0)
    pointer('pointermove', -40, -40, { shiftKey: true })
    const measurements = onMeasurementsChange.mock.lastCall?.[0]
    expect(measurements.values.walls.map((w: { lengthCm: number }) => w.lengthCm)).toEqual([
      541.5, 441.8,
    ])
    expect(onWallEditCommit).not.toHaveBeenCalled()
    vp.cancelWallInteraction()
    vp.setWallCutawayMode('full')
    vp.setViewMode('3d')
    frame()
    pointer('pointerdown', 0, 0, {}, 280)
    pointer('pointermove', -40, 0, {}, 280)
    pointer('pointerup', -40, 0, {}, 280)
    expect(onWallEditCommit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ corner: expect.objectContaining({ x: -40, y: 0 }) }),
    )
    onWallEditCommit.mockClear()
    vp.setSelection(null, null, null, ids[0])
    pointer('pointerdown', 310, 0, {}, 140)
    pointer('pointermove', 310, 45, {}, 140)
    expect(onMeasurementsChange.mock.lastCall?.[0].values.shiftCm).toBeGreaterThan(35)
    pointer('pointerup', 310, 45, {}, 140)
    expect(onWallEditCommit).toHaveBeenCalledExactlyOnceWith({
      wallId: ids[0],
      shiftCm: expect.any(Number),
    })
  })

  it('applies the preset to the preview and commit and displays the included angle while chaining', () => {
    const onAddWallCommit = vi.fn()
    const onDrawPreviewChange = vi.fn()
    const { vp, pointer } = mount({ onAddWallCommit, onDrawPreviewChange })
    vp.setTool('draw_wall')
    pointer('pointerdown', 100, 100)
    pointer('pointermove', 180, 100)
    vp.setDrawLength(125.3)
    expect(onDrawPreviewChange.mock.lastCall?.[0].lengthCm).toBe(125.3)
    pointer('pointerdown', 180, 100)
    expect(onAddWallCommit).toHaveBeenCalledWith(100, 100, 225.3, 100, true)
    pointer('pointermove', 305, 180)
    expect(onDrawPreviewChange.mock.lastCall?.[0]).toMatchObject({ angleDeg: 135, lengthCm: 125.3 })
    vp.setDrawLength(null)
    expect(onDrawPreviewChange.mock.lastCall?.[0].lengthCm).not.toBe(125.3)
    expect(() => vp.setDrawLength(0)).toThrow('预定长度')
  })

  it('keeps the projection callback order on document refresh, mode switches and zoom', () => {
    const events: string[] = []
    const { vp, canvas, doc } = mount({
      onWallSelectionChange: () => events.push('wall'),
      onRoomLabelsChange: () => events.push('rooms'),
    })
    events.length = 0
    vp.setDocument(doc)
    expect(events.splice(0)).toEqual(['wall', 'rooms', 'wall', 'rooms'])
    vp.setViewMode('2d')
    expect(events).toEqual([])
    vp.setViewMode('3d')
    expect(events.splice(0)).toEqual(['wall', 'rooms', 'wall', 'rooms'])
    const wheel = Object.assign(new Event('wheel', { cancelable: true }), { deltaY: -1 })
    canvas.dispatchEvent(wheel)
    expect(wheel.defaultPrevented).toBe(true)
    expect(events).toEqual([])
    frame()
    expect(events).toEqual(['wall', 'rooms'])
  })

  it('projects the selected wall and commits only the owning pointer’s final valid shift', () => {
    const onWallEditCommit = vi.fn()
    const onSelectWall = vi.fn()
    const onWallSelectionChange = vi.fn()
    const onRoomLabelsChange = vi.fn()
    const { vp, pointer, doc } = mount({
      onWallEditCommit,
      onSelectWall,
      onWallSelectionChange,
      onRoomLabelsChange,
    })
    const wallId = doc.openings.find((o) => o.catalogId === 'door_single')?.wallId
    pointer('pointerdown', 300, 0)
    expect(onSelectWall).toHaveBeenCalledWith(wallId)
    vp.setSelection(null, null, null, wallId)
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ lengthCm: 500, error: null }),
    )
    pointer('pointermove', 300, 30, { pointerId: 2 })
    pointer('pointerup', 300, 30, { pointerId: 2 })
    expect(onWallEditCommit).not.toHaveBeenCalled()
    pointer('pointermove', 300, 20)
    expect(onRoomLabelsChange).toHaveBeenLastCalledWith([expect.objectContaining({ areaSqm: 19 })])
    pointer('pointerup', 300, 25)
    expect(onWallEditCommit).toHaveBeenCalledExactlyOnceWith({ wallId, shiftCm: 25 })
    expect(doc.floorplan.corners[0]?.y).toBe(0)
    expect(onRoomLabelsChange).toHaveBeenLastCalledWith([expect.objectContaining({ areaSqm: 20 })])
  })

  it('prioritizes selected corners and discards rejected and cancelled edits', () => {
    const onWallEditCommit = vi.fn()
    const onWallSelectionChange = vi.fn()
    const { vp, pointer, doc, canvas } = mount({ onWallEditCommit, onWallSelectionChange })
    const wallId = doc.openings.find((o) => o.catalogId === 'door_single')?.wallId
    vp.setSelection(null, null, null, wallId)
    pointer('pointerdown', 0, 0)
    pointer('pointermove', 500, 0)
    expect(canvas.style.cursor).toBe('not-allowed')
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ error: expect.any(String) }),
    )
    pointer('pointerup', 500, 0)
    pointer('pointerdown', 0, 0)
    pointer('pointermove', -30, 0)
    pointer('pointercancel', -30, 0)
    pointer('pointerup', -30, 0)
    expect(onWallEditCommit).not.toHaveBeenCalled()
    pointer('pointerdown', 0, 0)
    pointer('pointermove', -30, 0)
    pointer('pointerup', -30, 0)
    expect(onWallEditCommit).toHaveBeenCalledExactlyOnceWith({
      wallId,
      corner: { id: expect.any(String), x: -30, y: 0 },
    })
  })

  it('selects the opening before the wall, retains the grab offset and clears previews on mode change', () => {
    const onSelectOpening = vi.fn()
    const onSelectWall = vi.fn()
    const onMoveOpeningCommit = vi.fn()
    const onOpeningPreviewChange = vi.fn()
    const { vp, pointer, doc } = mount({
      onSelectOpening,
      onSelectWall,
      onMoveOpeningCommit,
      onOpeningPreviewChange,
    })
    const door = doc.openings.find((o) => o.catalogId === 'door_single')
    pointer('pointerdown', 105, 0)
    expect(onSelectOpening).toHaveBeenCalledWith(door?.id)
    expect(onSelectWall).not.toHaveBeenCalled()
    pointer('pointermove', 160, 0)
    pointer('pointerup', 180, 0)
    expect(onMoveOpeningCommit).toHaveBeenCalledExactlyOnceWith(door?.id, 170)
    pointer('pointerdown', 105, 0)
    pointer('pointermove', 200, 0)
    vp.setViewMode('3d')
    pointer('pointerup', 200, 0)
    expect(onOpeningPreviewChange).toHaveBeenLastCalledWith(null)
    expect(onMoveOpeningCommit).toHaveBeenCalledTimes(1)
    expect(door?.offsetCm).toBe(95)
  })

  it('rejects overlaps, reuses a valid preview on the same wall and respects the locked target', () => {
    const onAddOpeningCommit = vi.fn()
    const onOpeningPreviewChange = vi.fn()
    const { vp, pointer, canvas, doc } = mount({ onAddOpeningCommit, onOpeningPreviewChange })
    const door = doc.openings.find((o) => o.catalogId === 'door_single')
    if (!door) throw new Error('missing door')
    vp.setTool({ catalogId: 'window_standard', wallId: door.wallId })
    pointer('pointerdown', 250, 400)
    pointer('pointerdown', 95, 0)
    expect(canvas.style.cursor).toBe('not-allowed')
    expect(onAddOpeningCommit).not.toHaveBeenCalled()
    pointer('pointermove', 300, 0)
    onOpeningPreviewChange.mockClear()
    pointer('pointermove', 300.1, 0)
    expect(onOpeningPreviewChange).not.toHaveBeenCalled()
    pointer('pointerdown', 320, 0)
    expect(onAddOpeningCommit).toHaveBeenCalledExactlyOnceWith({
      catalogId: 'window_standard',
      wallId: door.wallId,
      offsetCm: 320,
    })
    pointer('pointerleave', 320, 0)
    expect(onOpeningPreviewChange).toHaveBeenLastCalledWith(null)
  })

  it('draws continuous polylines with 0/45/90 snapping, auto-closing, Shift free angle and manual finish', () => {
    const onAddWallCommit = vi.fn(() => true)
    const onDrawPreviewChange = vi.fn()
    const { vp, pointer } = mount({ onAddWallCommit, onDrawPreviewChange })
    vp.setTool('draw_wall')
    pointer('pointerdown', 102, 104)
    pointer('pointerdown', 110, 100)
    expect(onAddWallCommit).not.toHaveBeenCalled()

    // Segment 1 with 0 deg preview and Shift free-angle commit continues chaining from the endpoint.
    pointer('pointerdown', 102, 104)
    pointer('pointermove', 250, 121)
    expect(onDrawPreviewChange).toHaveBeenLastCalledWith({
      start: { x: 100, y: 100 },
      end: { x: 250, y: 100 },
      lengthCm: 150,
      chained: false,
      closing: false,
    })
    pointer('pointerdown', 250, 121, { shiftKey: true })
    expect(onAddWallCommit).toHaveBeenLastCalledWith(100, 100, 250, 120)
    expect(onDrawPreviewChange).toHaveBeenLastCalledWith({
      start: { x: 250, y: 120 },
      end: { x: 250, y: 120 },
      lengthCm: 0,
      chained: true,
      closing: false,
    })

    // Continue polyline into a closed loop back to (100, 100).
    pointer('pointerdown', 250, 260)
    expect(onAddWallCommit).toHaveBeenLastCalledWith(250, 120, 250, 260)
    pointer('pointerdown', 100, 260)
    expect(onAddWallCommit).toHaveBeenLastCalledWith(250, 260, 100, 260)
    pointer('pointermove', 106, 105)
    expect(onDrawPreviewChange).toHaveBeenLastCalledWith({
      start: { x: 100, y: 260 },
      end: { x: 100, y: 100 },
      lengthCm: 160,
      angleDeg: 90,
      chained: true,
      closing: true,
    })
    pointer('pointerdown', 106, 105)
    expect(onAddWallCommit).toHaveBeenLastCalledWith(100, 260, 100, 100)
    expect(onDrawPreviewChange).toHaveBeenLastCalledWith(null)

    // Open polyline can be finished manually via right-click or finishWallDrawing().
    pointer('pointerdown', 100, 100)
    pointer('pointerdown', 240, 244)
    expect(onAddWallCommit).toHaveBeenLastCalledWith(100, 100, 240, 240)
    pointer('pointerdown', 240, 240, { button: 2 })
    pointer('pointerup', 240, 240, { button: 2 })
    expect(onDrawPreviewChange).toHaveBeenLastCalledWith(null)

    // Rejected commits stop chaining without advancing.
    onAddWallCommit.mockReturnValueOnce(false)
    pointer('pointerdown', 120, 120)
    pointer('pointerdown', 220, 120)
    expect(onDrawPreviewChange).toHaveBeenLastCalledWith(null)
  })

  it('snaps 2D corner drags to orthogonal angles unless Shift is held', () => {
    const onWallEditCommit = vi.fn()
    const onWallSelectionChange = vi.fn()
    const { vp, pointer, doc } = mount({ onWallEditCommit, onWallSelectionChange })
    const wallId = doc.openings.find((o) => o.catalogId === 'door_single')?.wallId
    vp.setSelection(null, null, null, wallId)

    pointer('pointerdown', 0, 0)
    pointer('pointermove', -40, 5)
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ lengthCm: 540, angleDeg: 0, snapped: true, error: null }),
    )
    pointer('pointerup', -40, 5)
    expect(onWallEditCommit).toHaveBeenLastCalledWith({
      wallId,
      corner: { id: expect.any(String), x: -40, y: 0 },
    })

    pointer('pointerdown', 0, 0)
    pointer('pointermove', -40, 5, { shiftKey: true })
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ snapped: false, error: null }),
    )
    pointer('pointerup', -40, 5, { shiftKey: true })
    expect(onWallEditCommit).toHaveBeenLastCalledWith({
      wallId,
      corner: { id: expect.any(String), x: -40, y: 5 },
    })
  })

  it('selects and edits walls and openings in 3D while preserving orbit drags', () => {
    const onSelectWall = vi.fn()
    const onSelectOpening = vi.fn()
    const onWallEditCommit = vi.fn()
    const onMoveOpeningCommit = vi.fn()
    const onWallSelectionChange = vi.fn()
    const { vp, pointer, doc } = mount({
      onSelectWall,
      onSelectOpening,
      onWallEditCommit,
      onMoveOpeningCommit,
      onWallSelectionChange,
    })
    const door = doc.openings.find((o) => o.catalogId === 'door_single')
    if (!door) throw new Error('missing door')
    vp.setViewMode('3d')
    vp.setWallCutawayMode('full')
    frame()

    // Dragging on a wall orbits the 3D camera instead of selecting the wall.
    pointer('pointerdown', 320, 0, {}, 140)
    pointer('pointermove', 380, 0, {}, 140)
    pointer('pointerup', 380, 0, {}, 140)
    expect(onSelectWall).not.toHaveBeenCalled()
    frame()

    // Clicking a 3D wall without dragging selects it and projects its A/B handles.
    pointer('pointerdown', 320, 0, {}, 140)
    pointer('pointerup', 320, 0, {}, 140)
    expect(onSelectWall).toHaveBeenCalledWith(door.wallId)
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ lengthCm: 500, error: null }),
    )

    // Dragging the selected wall's 3D handle A edits the corner with orthogonal snapping.
    pointer('pointerdown', 0, 0, {}, 280)
    pointer('pointermove', -40, 4, {}, 280)
    pointer('pointerup', -40, 4, {}, 280)
    expect(onWallEditCommit).toHaveBeenCalledExactlyOnceWith({
      wallId: door.wallId,
      corner: { id: expect.any(String), x: -40, y: 0 },
    })

    // Clicking a 3D door selects it even right after a document rebuild before the next frame.
    vp.setDocument(doc)
    pointer('pointerdown', 95, 0, {}, 100)
    pointer('pointerup', 95, 0, {}, 100)
    expect(onSelectOpening).toHaveBeenCalledWith(door.id)
    pointer('pointerdown', 95, 0, {}, 105)
    pointer('pointermove', 165, 0, {}, 105)
    pointer('pointerup', 165, 0, {}, 105)
    expect(onMoveOpeningCommit).toHaveBeenCalledWith(door.id, expect.closeTo(165, 0))
  })

  it('drags wall height, opening height/sillHeight and item elevation/height in 3D with cancel', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const room = engine.getDigest().rooms[0]
    const northWallId = room?.walls.find((w) => w.direction === 'N')?.wallId
    if (!room || !northWallId) throw new Error('missing north wall')
    const art = engine.placeAgainstWall({
      catalogId: 'wall_art',
      roomId: room.id,
      wallId: northWallId,
      align: 'end',
      offsetCm: 40,
    })
    const wardrobe = engine.placeAtPosition({
      catalogId: 'wardrobe',
      roomId: room.id,
      x: 250,
      y: 220,
    })
    const doc = engine.getDocument()
    const win = doc.openings.find((o) => o.catalogId === 'window_standard')
    if (!win) throw new Error('missing window')

    const onWallEditCommit = vi.fn()
    const onWallSelectionChange = vi.fn()
    const onOpeningEditCommit = vi.fn()
    const onOpeningSelectionChange = vi.fn()
    const onModifyItemCommit = vi.fn()
    const onItemSelectionChange = vi.fn()
    const { vp, pointer } = mount(
      {
        onWallEditCommit,
        onWallSelectionChange,
        onOpeningEditCommit,
        onOpeningSelectionChange,
        onModifyItemCommit,
        onItemSelectionChange,
      },
      doc,
    )
    vp.setViewMode('3d')
    vp.setWallCutawayMode('full')
    frame()

    // 1. Wall height handle drag up commits new height; invalid drop below door height is rejected.
    vp.setSelection(null, null, null, northWallId)
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ heightHandle: expect.objectContaining({ heightCm: 280 }) }),
    )
    pointer('pointerdown', 250, 0, {}, 280)
    pointer('pointermove', 250, 0, {}, 310)
    pointer('pointerup', 250, 0, {}, 310)
    expect(onWallEditCommit).toHaveBeenLastCalledWith({ wallId: northWallId, height: 310 })

    onWallEditCommit.mockClear()
    pointer('pointerdown', 250, 0, {}, 280)
    pointer('pointermove', 250, 0, {}, 150)
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ error: expect.stringContaining('墙高') }),
    )
    pointer('pointerup', 250, 0, {}, 150)
    expect(onWallEditCommit).not.toHaveBeenCalled()

    // 2. Window top handle resizes height; dragging window body vertically adjusts sillHeight.
    vp.setSelection(null, null, win.id, null)
    expect(onOpeningSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        openingId: win.id,
        isWindow: true,
        sillHeightCm: win.sillHeight,
        heightHandle: expect.objectContaining({ heightCm: win.height }),
      }),
    )
    const winTopY = win.sillHeight + win.height
    pointer('pointerdown', 250, 400, {}, winTopY)
    pointer('pointermove', 250, 400, {}, winTopY + 20)
    pointer('pointerup', 250, 400, {}, winTopY + 20)
    expect(onOpeningEditCommit).toHaveBeenLastCalledWith({
      openingId: win.id,
      height: win.height + 20,
    })

    onOpeningEditCommit.mockClear()
    const winMidY = win.sillHeight + win.height / 2
    pointer('pointerdown', 250, 400, {}, winMidY)
    pointer('pointermove', 250, 400, {}, winMidY + 20)
    pointer('pointerup', 250, 400, {}, winMidY + 20)
    expect(onOpeningEditCommit).toHaveBeenLastCalledWith(
      expect.objectContaining({ openingId: win.id, sillHeight: win.sillHeight + 20 }),
    )

    // 3. Wall-mounted item drags elevation Z and restores cleanly on cancel.
    vp.setSelection(art.id, null, null, null)
    expect(onItemSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        itemId: art.id,
        mode: 'elevation',
        handle: expect.objectContaining({ valueCm: art.transform.z }),
      }),
    )
    const artTopY = art.transform.z + art.dimensions.height
    pointer('pointerdown', art.transform.x, art.transform.y, {}, artTopY)
    pointer('pointermove', art.transform.x, art.transform.y, {}, artTopY + 20)
    vp.cancelItemInteraction()
    pointer('pointerup', art.transform.x, art.transform.y, {}, artTopY + 20)
    expect(onModifyItemCommit).not.toHaveBeenCalled()

    pointer('pointerdown', art.transform.x, art.transform.y, {}, artTopY)
    pointer('pointermove', art.transform.x, art.transform.y, {}, artTopY + 20)
    pointer('pointerup', art.transform.x, art.transform.y, {}, artTopY + 20)
    expect(onModifyItemCommit).toHaveBeenLastCalledWith({
      itemId: art.id,
      z: art.transform.z + 20,
    })

    // 4. Floor wardrobe drags parametric height.
    vp.setSelection(wardrobe.id, null, null, null)
    expect(onItemSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        itemId: wardrobe.id,
        mode: 'height',
        handle: expect.objectContaining({ valueCm: wardrobe.dimensions.height }),
      }),
    )
    pointer(
      'pointerdown',
      wardrobe.transform.x,
      wardrobe.transform.y,
      {},
      wardrobe.dimensions.height,
    )
    pointer(
      'pointermove',
      wardrobe.transform.x,
      wardrobe.transform.y,
      {},
      wardrobe.dimensions.height + 20,
    )
    pointer(
      'pointerup',
      wardrobe.transform.x,
      wardrobe.transform.y,
      {},
      wardrobe.dimensions.height + 20,
    )
    expect(onModifyItemCommit).toHaveBeenLastCalledWith({
      itemId: wardrobe.id,
      dimensions: { height: wardrobe.dimensions.height + 20 },
    })
  })

  it('allows a second press at the same point to drag an inspector-selected chain', () => {
    const doc = createStarterStudioDoc()
    const wall = doc.openings.find((op) => op.catalogId === 'door_single')?.wallId
    if (!wall) throw new Error('missing entry wall')
    const ids = getCollinearWallIds(doc, wall)
    const onWallGroupEditCommit = vi.fn()
    const onSelectWall = vi.fn()
    const { vp, pointer } = mount({ onWallGroupEditCommit, onSelectWall }, doc)
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
    try {
      pointer('pointerdown', 310, 0)
      pointer('pointerup', 310, 0)
      vp.setSelection(null, null, null, wall, ids)
      pointer('pointerdown', 310, 0)
      pointer('pointermove', 310, -30)
      pointer('pointerup', 310, -30)
      expect(onWallGroupEditCommit).toHaveBeenCalledExactlyOnceWith({ wallIds: ids, shiftCm: -30 })
      expect(onSelectWall).toHaveBeenCalledExactlyOnceWith(wall)
    } finally {
      clock.mockRestore()
    }
  })

  it('supports single, double-click collinear chain and Shift+click multi-wall selection and group drags', () => {
    const doc = createStarterStudioDoc()
    const livingNorthId = doc.floorplan.walls.find((w) => {
      const s = doc.floorplan.corners.find((c) => c.id === w.startId)
      const e = doc.floorplan.corners.find((c) => c.id === w.endId)
      return s && e && s.y === 0 && e.y === 0 && Math.min(s.x, e.x) === 0
    })?.id
    if (!livingNorthId) throw new Error('missing living north wall')
    const collinearIds = getCollinearWallIds(doc, livingNorthId)
    const bedNorthId = collinearIds.find((id) => id !== livingNorthId)
    if (!bedNorthId) throw new Error('missing bedroom north wall')

    const onSelectWall = vi.fn()
    const onWallGroupEditCommit = vi.fn()
    const onWallSelectionChange = vi.fn()
    const { vp, pointer } = mount(
      { onSelectWall, onWallGroupEditCommit, onWallSelectionChange },
      doc,
    )

    // 2D single click selects single segment; quick second click selects entire collinear chain.
    pointer('pointerdown', 310, 0)
    pointer('pointerup', 310, 0)
    expect(onSelectWall).toHaveBeenLastCalledWith(livingNorthId)
    pointer('pointerdown', 310, 0)
    pointer('pointerup', 310, 0)
    expect(onSelectWall).toHaveBeenLastCalledWith(livingNorthId, { chain: true })

    // Shift+click toggles individual wall segments.
    pointer('pointerdown', 710, 0, { shiftKey: true })
    pointer('pointerup', 710, 0, { shiftKey: true })
    expect(onSelectWall).toHaveBeenLastCalledWith(bedNorthId, { toggle: true })

    // Selecting collinear chain projects combined length & segmentCount; dragging shifts whole line.
    vp.setSelection(null, null, null, livingNorthId, collinearIds)
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ lengthCm: 900, segmentCount: 2, error: null }),
    )
    pointer('pointerdown', 310, 0)
    pointer('pointermove', 310, -25)
    pointer('pointerup', 310, -25)
    expect(onWallGroupEditCommit).toHaveBeenLastCalledWith({
      wallIds: collinearIds,
      shiftCm: -25,
    })

    // Pure click without dragging on a selected collinear chain narrows back to that single segment.
    onSelectWall.mockClear()
    pointer('pointerdown', 710, 0)
    pointer('pointerup', 710, 0)
    expect(onSelectWall).toHaveBeenLastCalledWith(bedNorthId)

    // 3D double-click selects the full collinear chain and dragging top height handle commits group height.
    vp.setViewMode('3d')
    vp.setWallCutawayMode('full')
    vp.setSelection(null, null, null, null, [])
    frame()
    onSelectWall.mockClear()
    onWallGroupEditCommit.mockClear()
    pointer('pointerdown', 310, 0, {}, 140)
    pointer('pointerup', 310, 0, {}, 140)
    expect(onSelectWall).toHaveBeenLastCalledWith(livingNorthId)
    pointer('pointerdown', 310, 0, {}, 140)
    pointer('pointerup', 310, 0, {}, 140)
    expect(onSelectWall).toHaveBeenLastCalledWith(livingNorthId, { chain: true })
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        lengthCm: 900,
        segmentCount: 2,
        heightHandle: expect.objectContaining({ heightCm: 280 }),
      }),
    )

    // Drag shared 3D height handle at midpoint (450, 0, 280) upward by 30 cm.
    pointer('pointerdown', 450, 0, {}, 280)
    pointer('pointermove', 450, 0, {}, 310)
    pointer('pointerup', 450, 0, {}, 310)
    expect(onWallGroupEditCommit).toHaveBeenLastCalledWith({
      wallIds: collinearIds,
      height: 310,
    })
  })

  it('visually resizes furniture via 2D/3D edge, corner and wall-mounted handles with cancel and host preservation', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const room = engine.getDigest().rooms[0]
    const northWallId = room?.walls.find((w) => w.direction === 'N')?.wallId
    if (!room || !northWallId) throw new Error('missing north wall')

    const sofa = engine.placeAgainstWall({
      catalogId: 'sofa_3seat',
      roomId: room.id,
      wallId: northWallId,
      align: 'center',
      dimensions: { width: 200, depth: 90, height: 80 },
    })
    const desk = engine.placeAtPosition({
      catalogId: 'desk',
      roomId: room.id,
      x: 250,
      y: 260,
      dimensions: { width: 120, depth: 60, height: 75 },
    })
    const monitor = engine.placeRelativeTo({
      catalogId: 'monitor_setup',
      targetItemId: desk.id,
      relation: 'on_top_of',
      align: 'center',
    })
    const art = engine.placeAgainstWall({
      catalogId: 'wall_art',
      roomId: room.id,
      wallId: northWallId,
      align: 'end',
      offsetCm: 30,
      dimensions: { width: 90, depth: 4, height: 65 },
    })

    const onModifyItemCommit = vi.fn()
    const onItemSelectionChange = vi.fn()
    const { vp, pointer } = mount(
      { onModifyItemCommit, onItemSelectionChange },
      engine.getDocument(),
    )

    // 1. 2D edge drag on wall-hosted sofa increases depth while keeping the back edge flush with the wall.
    vp.setSelection(sofa.id)
    expect(onItemSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        itemId: sofa.id,
        resizeHandles: expect.arrayContaining([
          expect.objectContaining({ id: 'front' }),
          expect.objectContaining({ id: 'fr' }),
        ]),
      }),
    )
    const frontHandleY = sofa.transform.y + sofa.dimensions.depth / 2 + 4
    // Cancel via Esc restores cleanly without committing.
    pointer('pointerdown', sofa.transform.x, frontHandleY)
    pointer('pointermove', sofa.transform.x, frontHandleY + 20)
    vp.cancelItemInteraction()
    pointer('pointerup', sofa.transform.x, frontHandleY + 20)
    expect(onModifyItemCommit).not.toHaveBeenCalled()

    // Commit depth increase (+20 cm) with opposite-edge anchoring (+10 cm center shift) preserves wall host.
    pointer('pointerdown', sofa.transform.x, frontHandleY)
    pointer('pointermove', sofa.transform.x, frontHandleY + 20)
    pointer('pointerup', sofa.transform.x, frontHandleY + 20)
    expect(onModifyItemCommit).toHaveBeenLastCalledWith({
      itemId: sofa.id,
      y: sofa.transform.y + 10,
      dimensions: { depth: 110 },
    })
    const resizedSofa = engine.modifyItem(onModifyItemCommit.mock.calls[0]?.[0])
    expect(resizedSofa.host).toEqual(sofa.host)
    vp.setDocument(engine.getDocument())

    // 2. 2D corner drag with Shift uses 1 cm fine step on both width and depth.
    vp.setSelection(desk.id)
    onModifyItemCommit.mockClear()
    const deskFrX = desk.transform.x + desk.dimensions.width / 2 + 4
    const deskFrY = desk.transform.y + desk.dimensions.depth / 2 + 4
    pointer('pointerdown', deskFrX, deskFrY, { shiftKey: true })
    pointer('pointermove', deskFrX + 13, deskFrY + 7, { shiftKey: true })
    pointer('pointerup', deskFrX + 13, deskFrY + 7, { shiftKey: true })
    expect(onModifyItemCommit).toHaveBeenLastCalledWith({
      itemId: desk.id,
      x: desk.transform.x + 6.5,
      y: desk.transform.y + 3.5,
      dimensions: { width: 133, depth: 67 },
    })

    // 3. Surface item resizes symmetrically around its center and clamps within host desk bounds.
    vp.setSelection(monitor.id)
    onModifyItemCommit.mockClear()
    const monFrX = monitor.transform.x + monitor.dimensions.width / 2 + 4
    const monFrY = monitor.transform.y + monitor.dimensions.depth / 2 + 4
    pointer('pointerdown', monFrX, monFrY)
    pointer('pointermove', monFrX + 80, monFrY)
    pointer('pointerup', monFrX + 80, monFrY)
    expect(onModifyItemCommit).toHaveBeenLastCalledWith({
      itemId: monitor.id,
      dimensions: { width: 100 },
    })

    // 4. 3D wall-mounted item resizes width via side handle and height via bottom handle (anchored top).
    vp.setViewMode('3d')
    vp.setWallCutawayMode('full')
    frame()
    vp.setSelection(art.id)
    onModifyItemCommit.mockClear()
    const artMidY = art.transform.z + art.dimensions.height / 2
    const artRightX = art.transform.x + art.dimensions.width / 2 + 4
    pointer('pointerdown', artRightX, art.transform.y, {}, artMidY)
    pointer('pointermove', artRightX + 20, art.transform.y, {}, artMidY)
    pointer('pointerup', artRightX + 20, art.transform.y, {}, artMidY)
    expect(onModifyItemCommit).toHaveBeenLastCalledWith({
      itemId: art.id,
      x: art.transform.x + 10,
      dimensions: { width: 110 },
    })
    const widenedArt = engine.modifyItem(onModifyItemCommit.mock.calls[0]?.[0])
    expect(widenedArt.host).toEqual(art.host)
    vp.setDocument(engine.getDocument())
    vp.setSelection(widenedArt.id)

    onModifyItemCommit.mockClear()
    pointer(
      'pointerdown',
      widenedArt.transform.x,
      widenedArt.transform.y,
      {},
      widenedArt.transform.z,
    )
    pointer(
      'pointermove',
      widenedArt.transform.x,
      widenedArt.transform.y,
      {},
      widenedArt.transform.z - 20,
    )
    pointer(
      'pointerup',
      widenedArt.transform.x,
      widenedArt.transform.y,
      {},
      widenedArt.transform.z - 20,
    )
    expect(onModifyItemCommit).toHaveBeenLastCalledWith({
      itemId: widenedArt.id,
      z: widenedArt.transform.z - 20,
      dimensions: { height: widenedArt.dimensions.height + 20 },
    })

    // 5. Locked item hides all resize handles.
    engine.modifyItem({ itemId: desk.id, locked: true })
    vp.setDocument(engine.getDocument())
    vp.setSelection(desk.id)
    expect(onItemSelectionChange).toHaveBeenLastCalledWith(null)
  })

  it('visually resizes door and window widths in 2D/3D and window bottom height in 3D with conflict rejection', () => {
    const doc = createBlankRoomDoc()
    const door = doc.openings.find((o) => o.catalogId === 'door_single')
    const win = doc.openings.find((o) => o.catalogId === 'window_standard')
    if (!door || !win) throw new Error('missing door or window')
    const winGeom = getWallGeometry(doc, win.wallId)
    if (!winGeom) throw new Error('missing window wall geom')

    const onOpeningEditCommit = vi.fn()
    const onOpeningSelectionChange = vi.fn()
    const { vp, pointer } = mount({ onOpeningEditCommit, onOpeningSelectionChange }, doc)

    // 1. 2D door selection exposes start/end width handles; dragging end anchors start edge.
    vp.setSelection(null, null, door.id, null)
    expect(onOpeningSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        openingId: door.id,
        widthCm: door.width,
        resizeHandles: expect.arrayContaining([
          expect.objectContaining({ id: 'start' }),
          expect.objectContaining({ id: 'end' }),
        ]),
      }),
    )
    const endX = door.offsetCm + door.width / 2
    const startX = door.offsetCm - door.width / 2

    // Esc / cancel discards preview cleanly.
    pointer('pointerdown', endX, 0)
    pointer('pointermove', endX + 20, 0)
    expect(vp.cancelOpeningInteraction()).toBe(true)
    pointer('pointerup', endX + 20, 0)
    expect(onOpeningEditCommit).not.toHaveBeenCalled()

    // Drag end handle +20 cm -> width 90 -> 110, offset 95 -> 105.
    pointer('pointerdown', endX, 0)
    pointer('pointermove', endX + 20, 0)
    pointer('pointerup', endX + 20, 0)
    expect(onOpeningEditCommit).toHaveBeenLastCalledWith({
      openingId: door.id,
      offsetCm: 105,
      width: 110,
    })

    // Drag with Shift uses 1 cm step.
    onOpeningEditCommit.mockClear()
    pointer('pointerdown', endX, 0, { shiftKey: true })
    pointer('pointermove', endX + 7, 0, { shiftKey: true })
    pointer('pointerup', endX + 7, 0, { shiftKey: true })
    expect(onOpeningEditCommit).toHaveBeenLastCalledWith({
      openingId: door.id,
      offsetCm: 98.5,
      width: 97,
    })

    // Drag start handle beyond maxWidth clamps smoothly to 120 cm.
    onOpeningEditCommit.mockClear()
    pointer('pointerdown', startX, 0)
    pointer('pointermove', startX - 60, 0)
    pointer('pointerup', startX - 60, 0)
    expect(onOpeningEditCommit).toHaveBeenLastCalledWith({
      openingId: door.id,
      offsetCm: 80,
      width: 120,
    })

    // Adding a nearby window on the same wall causes widening the door end handle into it to error & reject.
    const engine = new TraceRoomEngine(doc)
    engine.addOpening({
      wallId: door.wallId,
      catalogId: 'window_standard',
      offsetCm: 230,
      width: 160,
    })
    vp.setDocument(engine.getDocument())
    vp.setSelection(null, null, door.id, null)
    onOpeningEditCommit.mockClear()
    pointer('pointerdown', endX, 0)
    pointer('pointermove', endX + 20, 0)
    expect(onOpeningSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ error: expect.stringContaining('重叠') }),
    )
    pointer('pointerup', endX + 20, 0)
    expect(onOpeningEditCommit).not.toHaveBeenCalled()

    // 2. 3D full-wall window: drag end width handle along wall plane, then drag bottom handle down.
    vp.setDocument(doc)
    vp.setViewMode('3d')
    vp.setWallCutawayMode('full')
    frame()
    vp.setSelection(null, null, win.id, null)
    onOpeningEditCommit.mockClear()

    const winMidY = win.sillHeight + win.height / 2
    const winEndAlong = win.offsetCm + win.width / 2
    const winEndX = winGeom.start.x + winGeom.tangent.x * winEndAlong
    const winEndY = winGeom.start.y + winGeom.tangent.y * winEndAlong
    const winTargetX = winGeom.start.x + winGeom.tangent.x * (winEndAlong + 20)
    const winTargetY = winGeom.start.y + winGeom.tangent.y * (winEndAlong + 20)
    pointer('pointerdown', winEndX, winEndY, {}, winMidY)
    pointer('pointermove', winTargetX, winTargetY, {}, winMidY)
    pointer('pointerup', winTargetX, winTargetY, {}, winMidY)
    expect(onOpeningEditCommit).toHaveBeenLastCalledWith({
      openingId: win.id,
      offsetCm: win.offsetCm + 10,
      width: win.width + 20,
    })

    onOpeningEditCommit.mockClear()
    const winCx = winGeom.start.x + winGeom.tangent.x * win.offsetCm
    const winCy = winGeom.start.y + winGeom.tangent.y * win.offsetCm
    pointer('pointerdown', winCx, winCy, {}, win.sillHeight)
    pointer('pointermove', winCx, winCy, {}, win.sillHeight - 20)
    pointer('pointerup', winCx, winCy, {}, win.sillHeight - 20)
    expect(onOpeningEditCommit).toHaveBeenLastCalledWith({
      openingId: win.id,
      height: win.height + 20,
      sillHeight: win.sillHeight - 20,
    })
  })

  it('moves the rendered host and child together without editing the input document', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 250, y: 200 })
    const lamp = engine.placeRelativeTo({
      catalogId: 'lamp_table',
      targetItemId: desk.id,
      relation: 'on_top_of',
    })
    const onMoveItemCommit = vi.fn()
    const onSelectItem = vi.fn()
    const { pointer, doc } = mount({ onMoveItemCommit, onSelectItem }, engine.getDocument())
    pointer('pointerdown', 210, 200)
    expect(onSelectItem).toHaveBeenLastCalledWith(desk.id)
    pointer('pointermove', 243, 211)
    const items = rendered.scene.getObjectsByProperty('type', 'Group')
    expect(items.find((g) => g.userData.itemId === lamp.id)?.position.x).toBe(lamp.transform.x + 35)
    expect(doc.items).toEqual(engine.getDocument().items)
    expect(onMoveItemCommit).not.toHaveBeenCalled()
    pointer('pointerup', 243, 211)
    expect(onMoveItemCommit).toHaveBeenCalledExactlyOnceWith(desk.id, 285, 210)
  })

  it('toggles furniture and door picks in 3D and hides editing handles for mixed selections', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const desk = engine.placeAtPosition({ catalogId: 'desk', x: 250, y: 200 })
    const onSelectItem = vi.fn()
    const onSelectOpening = vi.fn()
    const onWallSelectionChange = vi.fn()
    const onItemSelectionChange = vi.fn()
    const onOpeningSelectionChange = vi.fn()
    const { vp, pointer, doc } = mount(
      {
        onSelectItem,
        onSelectOpening,
        onWallSelectionChange,
        onItemSelectionChange,
        onOpeningSelectionChange,
      },
      engine.getDocument(),
    )
    const door = doc.openings.find((o) => o.catalogId === 'door_single')
    if (!door) throw new Error('missing door')
    vp.setViewMode('3d')
    frame()
    pointer('pointerdown', 250, 200, { shiftKey: true }, desk.dimensions.height)
    pointer('pointerup', 250, 200, { shiftKey: true }, desk.dimensions.height)
    expect(onSelectItem).toHaveBeenCalledWith(desk.id, true)
    pointer('pointerdown', 95, 0, { shiftKey: true }, 100)
    pointer('pointerup', 95, 0, { shiftKey: true }, 100)
    expect(onSelectOpening).toHaveBeenCalledWith(door.id, true)
    vp.setObjectSelection({
      selectedWallIds: [door.wallId],
      selectedItemIds: [desk.id],
      selectedOpeningIds: [door.id],
    })
    expect(onWallSelectionChange).toHaveBeenLastCalledWith(null)
    expect(onItemSelectionChange).toHaveBeenLastCalledWith(null)
    expect(onOpeningSelectionChange).toHaveBeenLastCalledWith(null)
  })

  it('box selects complete footprints in both directions and cancels without selecting the floor', () => {
    const onSelectRoom = vi.fn()
    const onSelectBox = vi.fn()
    const onSelectionBoxChange = vi.fn()
    const { vp, pointer, doc } = mount(
      { onSelectBox, onSelectRoom, onSelectionBoxChange },
      createStarterStudioDoc(),
    )
    pointer('pointerdown', -30, -30)
    pointer('pointermove', 550, 120)
    expect(onSelectionBoxChange).toHaveBeenCalledWith(
      expect.objectContaining({ width: expect.any(Number) }),
    )
    pointer('pointerup', 550, 120)
    const door = doc.openings.find((op) => op.offsetCm === 95)
    const ids = {
      selectedWallIds: [door?.wallId],
      selectedOpeningIds: [door?.id],
      selectedItemIds: doc.items
        .filter((i) => ['plant_pot', 'dining_table'].includes(i.catalogId) && i.transform.x < 520)
        .map((i) => i.id),
    }
    expect(onSelectBox).toHaveBeenLastCalledWith(ids, false)
    pointer('pointerdown', 550, -30, { shiftKey: true })
    pointer('pointerup', -30, 120)
    expect(onSelectBox).toHaveBeenLastCalledWith(ids, true)
    pointer('pointerdown', -30, -30)
    pointer('pointermove', 290, 240)
    expect(vp.cancelItemInteraction()).toBe(true)
    pointer('pointerup', 290, 240)
    expect(onSelectionBoxChange).toHaveBeenLastCalledWith(null)
    expect(onSelectBox).toHaveBeenCalledTimes(2)
    expect(onSelectRoom).not.toHaveBeenCalled()
  })

  it('selects rooms on press in plan view and only on release without orbit in 3D', () => {
    const onSelectRoom = vi.fn()
    const { vp, pointer, doc } = mount({ onSelectRoom })
    const roomId = doc.floorplan.rooms[0]?.id
    pointer('pointerdown', 250, 200)
    expect(onSelectRoom).toHaveBeenCalledWith(roomId)
    pointer('pointerup', 250, 200)
    vp.setViewMode('3d')
    frame()
    onSelectRoom.mockClear()
    pointer('pointerdown', 250, 200)
    expect(onSelectRoom).not.toHaveBeenCalled()
    pointer('pointerup', 250, 200)
    expect(onSelectRoom).toHaveBeenCalledWith(roomId)
    pointer('pointerdown', 250, 200)
    pointer('pointermove', 310, 220)
    pointer('pointerup', 310, 220)
    expect(onSelectRoom).toHaveBeenCalledTimes(1)
  })

  it('resizes wide lines, releases replaced geometry and detaches the canvas and listeners', () => {
    const onSelectRoom = vi.fn()
    const { vp, canvas, pointer, doc } = mount({ onSelectRoom })
    host.clientWidth = 960
    resize()
    const lines = rendered.scene
      .getObjectsByProperty('isMesh', true)
      .filter((obj): obj is Mesh => obj instanceof Mesh && obj.material instanceof LineMaterial)
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines)
      expect(line.material).toMatchObject({ resolution: { x: 960, y: 600 } })
    const disposed = vi.fn()
    lines[0]?.geometry.addEventListener('dispose', disposed)
    vp.setDocument(doc)
    expect(disposed).toHaveBeenCalledOnce()
    expect(vp.capturePng()).toBe('data:image/png')
    expect(vp.getMemoryStats()).toEqual({ geometries: 17, textures: 3 })
    vp.dispose()
    viewport = undefined
    expect(release).toHaveBeenCalledOnce()
    expect(canvas.remove).toHaveBeenCalledOnce()
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7)
    expect(disconnect).toHaveBeenCalledOnce()
    pointer('pointerdown', 250, 200)
    expect(onSelectRoom).not.toHaveBeenCalled()
  })

  it('previews furniture placement with wall snapping, rotation, surface hosting and clearance labels', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const desk = engine.placeAtPosition({
      catalogId: 'desk',
      x: 250,
      y: 220,
      rotationDeg: 0,
      dimensions: { width: 140, depth: 60, height: 75 },
    })
    const doc = engine.getDocument()
    const onPlaceItemCommit = vi.fn()
    const onItemPlacementPreviewChange = vi.fn()
    const onClearanceLabelsChange = vi.fn()
    const onCancelTool = vi.fn()
    const { vp, pointer } = mount(
      {
        onPlaceItemCommit,
        onItemPlacementPreviewChange,
        onClearanceLabelsChange,
        onCancelTool,
      },
      doc,
    )

    // 1. Wall-floor wardrobe snaps to west wall (x=39.5, rot=270) and emits live clearances.
    vp.setTool({ kind: 'item', catalogId: 'wardrobe' })
    pointer('pointermove', 48, 200)
    expect(onItemPlacementPreviewChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        catalogId: 'wardrobe',
        snappedWall: true,
        x: 39.5,
        rotationDeg: 270,
        blockingError: false,
      }),
    )
    expect(onClearanceLabelsChange.mock.lastCall?.[0]?.length).toBeGreaterThan(0)

    // Pressing R rotates the preview manually and right-clicking cancels placement.
    expect(vp.rotatePlacementPreview(90)).toBe(true)
    expect(onItemPlacementPreviewChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ rotationDeg: 0 }),
    )
    pointer('pointerdown', 200, 150, { button: 2 })
    pointer('pointerup', 200, 150, { button: 2 })
    expect(onCancelTool).toHaveBeenCalledOnce()
    expect(onPlaceItemCommit).not.toHaveBeenCalled()

    // Left-clicking commits the snapped placement.
    vp.setTool({ kind: 'item', catalogId: 'wardrobe' })
    pointer('pointermove', 48, 200)
    pointer('pointerdown', 48, 200)
    expect(onPlaceItemCommit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        catalogId: 'wardrobe',
        x: 39.5,
        rotationDeg: 270,
      }),
    )

    // 2. Surface item blocks off-tabletop clicks and commits with surfaceHostId on tabletop.
    onPlaceItemCommit.mockClear()
    vp.setTool({ kind: 'item', catalogId: 'lamp_table', preferredSurfaceHostId: desk.id })
    pointer('pointermove', 80, 80)
    expect(onItemPlacementPreviewChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ blockingError: true }),
    )
    pointer('pointerdown', 80, 80)
    expect(onPlaceItemCommit).not.toHaveBeenCalled()

    pointer('pointermove', 252, 222)
    expect(onItemPlacementPreviewChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        blockingError: false,
        host: expect.objectContaining({ type: 'item', itemId: desk.id }),
        z: 75,
      }),
    )
    pointer('pointerdown', 252, 222)
    expect(onPlaceItemCommit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        catalogId: 'lamp_table',
        surfaceHostId: desk.id,
        z: 75,
      }),
    )
  })

  it('auto-snaps dragged furniture to walls with live clearances and supports Shift/disable/Esc', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const wardrobe = engine.placeAtPosition({
      catalogId: 'wardrobe',
      x: 250,
      y: 200,
      rotationDeg: 0,
      dimensions: { width: 120, depth: 60, height: 220 },
    })
    const doc = engine.getDocument()
    const onMoveItemCommit = vi.fn()
    const onModifyItemCommit = vi.fn()
    const onClearanceLabelsChange = vi.fn()
    const { vp, pointer } = mount(
      { onMoveItemCommit, onModifyItemCommit, onClearanceLabelsChange },
      doc,
    )

    // Drag wardrobe near west wall -> auto-snaps flush and rotates inward (270 deg), then cancels on Esc.
    pointer('pointerdown', 250, 200)
    pointer('pointermove', 45, 200)
    expect(onClearanceLabelsChange.mock.lastCall?.[0]?.length).toBeGreaterThan(0)
    expect(vp.cancelItemInteraction()).toBe(true)
    pointer('pointerup', 45, 200)
    expect(onMoveItemCommit).not.toHaveBeenCalled()
    expect(onModifyItemCommit).not.toHaveBeenCalled()
    expect(onClearanceLabelsChange).toHaveBeenLastCalledWith([])

    // Drag and release near west wall -> commits snapped coordinates & inward rotation.
    pointer('pointerdown', 250, 200)
    pointer('pointermove', 45, 200)
    pointer('pointerup', 45, 200)
    expect(onModifyItemCommit).toHaveBeenCalledExactlyOnceWith({
      itemId: wardrobe.id,
      x: 39.5,
      y: 200,
      rotationDeg: 270,
    })

    // Disabling snapping preserves exact free-drag coordinates without wall rotation.
    onMoveItemCommit.mockClear()
    onModifyItemCommit.mockClear()
    vp.setDocument(doc)
    vp.setSnappingEnabled(false)
    pointer('pointerdown', 250, 200)
    pointer('pointermove', 48, 203)
    pointer('pointerup', 48, 203)
    expect(onModifyItemCommit).not.toHaveBeenCalled()
    expect(onMoveItemCommit).toHaveBeenCalledExactlyOnceWith(wardrobe.id, 48, 203)
  })

  it('measures exact inner span with snapping and clears on right-click or clearMeasurement', () => {
    const onMeasureChange = vi.fn()
    const { vp, pointer } = mount({ onMeasureChange })
    vp.setTool('measure')

    // Click near north-west inner wall corner (9, 9) and drag horizontally to east inner face (491, 9)
    pointer('pointerdown', 12, 12)
    pointer('pointermove', 487, 13)
    expect(onMeasureChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        distanceCm: 482,
        dxCm: 482,
        dyCm: 0,
        locked: false,
      }),
    )
    pointer('pointerdown', 487, 13)
    expect(onMeasureChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        distanceCm: 482,
        locked: true,
      }),
    )

    // Right-click clears the measurement cleanly.
    pointer('pointerdown', 250, 200, { button: 2 })
    pointer('pointerup', 250, 200, { button: 2 })
    expect(onMeasureChange).toHaveBeenLastCalledWith(null)
  })

  it('keeps full length, live split segments and handles when dragging a wall across or onto existing walls', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const { wallId: vertId } = engine.addWall(220, -180, 220, -80)
    const { wallId: horizId } = engine.addWall(430, -80, 970, -80)
    const onWallSelectionChange = vi.fn()
    const onMeasurementsChange = vi.fn()
    const onWallEditCommit = vi.fn()
    const onWallGroupEditCommit = vi.fn()
    const { vp, pointer } = mount(
      {
        onWallSelectionChange,
        onMeasurementsChange,
        onWallEditCommit,
        onWallGroupEditCommit,
      },
      engine.getDocument(),
    )

    // 1. Dragging B end of vertical wall across the north wall keeps full length (300 cm) and shows both split lengths.
    vp.setSelection(null, null, null, vertId)
    pointer('pointerdown', 220, -80)
    pointer('pointermove', 220, 120)
    const crossSel = onWallSelectionChange.mock.lastCall?.[0]
    expect(crossSel).toMatchObject({ lengthCm: 300, segmentCount: 2, error: null })
    expect(crossSel.corners).toHaveLength(1)
    expect(crossSel.end.y).toBeGreaterThan(crossSel.corners[0].pos.y + 10)
    expect(
      onMeasurementsChange.mock.lastCall?.[0]?.values.walls.map(
        (w: { lengthCm: number }) => w.lengthCm,
      ),
    ).toEqual([180, 120])
    pointer('pointerup', 220, 120)
    expect(onWallEditCommit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        wallId: vertId,
        corner: expect.objectContaining({ x: 220, y: 120 }),
      }),
    )

    // 2. Translating horizontal wall onto the north wall preserves the 540 cm chain and all 3 segments in preview.
    vp.setSelection(null, null, null, horizId)
    pointer('pointerdown', 700, -80)
    pointer('pointermove', 700, 0)
    expect(onWallSelectionChange.mock.lastCall?.[0]).toMatchObject({
      lengthCm: 540,
      segmentCount: 3,
      error: null,
    })
    expect(
      onMeasurementsChange.mock.lastCall?.[0]?.values.walls.map(
        (w: { lengthCm: number }) => w.lengthCm,
      ),
    ).toEqual([90, 380, 70])
    pointer('pointerup', 700, 0)
    expect(onWallGroupEditCommit).toHaveBeenCalledExactlyOnceWith({
      wallIds: [horizId],
      translation: { x: 0, y: 80 },
    })
  })
})
