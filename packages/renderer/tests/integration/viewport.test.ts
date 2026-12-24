import { TraceRoomEngine, createBlankRoomDoc } from '@traceroom/core'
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
})
