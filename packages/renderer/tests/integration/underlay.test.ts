import { createBlankRoomDoc } from '@traceroom/core'
import { type Camera, Mesh, type Scene, Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type FloorplanUnderlay,
  TraceRoomViewport,
  type ViewportCallbacks,
} from '../../src/index.js'
import { UnderlayLayer } from '../../src/viewport/underlay-layer.js'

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
    info = { memory: { geometries: 12, textures: 2 } }
    dispose = vi.fn()
    render(scene: Scene, camera: Camera) {
      scene.updateMatrixWorld()
      camera.updateMatrixWorld()
      rendered = { scene, camera }
    }
  },
}))

let rendered: { scene: Scene; camera: Camera }
let frame: () => void
const host = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() }
let viewport: TraceRoomViewport | undefined

const SAMPLE_UNDERLAY: FloorplanUnderlay = {
  imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  naturalWidth: 1000,
  naturalHeight: 800,
  cmPerPixel: 0.8,
  offsetX: 250,
  offsetY: 200,
  rotationDeg: 0,
  opacity: 0.45,
  visible: true,
  locked: false,
  showIn3D: false,
}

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
      observe = vi.fn()
      disconnect = vi.fn()
    },
  )
  const vp = new TraceRoomViewport(host as unknown as HTMLElement, callbacks)
  viewport = vp
  vp.setDocument(doc, true)
  vp.setViewMode('2d')
  frame()
  const canvas: HTMLCanvasElement = host.appendChild.mock.calls[0]?.[0]
  function pointer(type: string, x: number, y: number, options: PointerEventInit = {}) {
    const p = new Vector3(x, 0, y).project(rendered.camera)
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
  return { vp, pointer }
}

afterEach(() => {
  viewport?.dispose()
  viewport = undefined
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('Floorplan underlay layer & viewport interactions', () => {
  it('reuses GPU texture on transform/opacity edits and disposes cleanly on replacement or clear', () => {
    const layer = new UnderlayLayer()
    layer.setUnderlay(SAMPLE_UNDERLAY)
    layer.updateVisibility('2d')
    expect(layer.group.visible).toBe(true)
    const mesh = layer.group.children[0]
    if (!(mesh instanceof Mesh)) throw new Error('Expected underlay plane mesh')
    const disposeGeom = vi.fn()
    mesh.geometry.addEventListener('dispose', disposeGeom)

    // Updating opacity, scale or rotation updates in place without rebuilding geometry
    layer.setUnderlay({ ...SAMPLE_UNDERLAY, opacity: 0.7, rotationDeg: 90, cmPerPixel: 1.0 })
    expect(disposeGeom).not.toHaveBeenCalled()
    expect(mesh.scale.x).toBe(1000)
    expect(mesh.scale.z).toBe(800)

    // Hidden in 3D unless showIn3D is explicitly enabled
    layer.updateVisibility('3d')
    expect(layer.group.visible).toBe(false)
    layer.setUnderlay({ ...SAMPLE_UNDERLAY, showIn3D: true })
    expect(layer.group.visible).toBe(true)

    // Replacing imageDataUrl disposes the previous mesh and texture
    layer.setUnderlay({ ...SAMPLE_UNDERLAY, imageDataUrl: 'data:image/png;base64,AAAA' })
    expect(disposeGeom).toHaveBeenCalledOnce()

    layer.dispose()
    expect(layer.group.children).toHaveLength(0)
  })

  it('keeps calibration across unit changes but clears it for a different image or project', () => {
    const doc = createBlankRoomDoc()
    const onUnderlayCalibrationChange = vi.fn()
    const { vp, pointer } = mount({ onUnderlayCalibrationChange }, doc)
    vp.setUnderlay(SAMPLE_UNDERLAY)
    vp.setTool('calibrate_underlay')
    const click = (x: number) => {
      pointer('pointerdown', x, 100)
      pointer('pointerup', x, 100)
    }
    click(100)
    vp.setDocument({ ...doc, meta: { ...doc.meta, unit: 'mm' } })
    click(340)
    vp.setDocument(doc)
    expect(onUnderlayCalibrationChange.mock.lastCall?.[0]).toMatchObject({
      locked: true,
      currentCm: 240,
      pixelDistance: 300,
    })
    vp.setUnderlay({ ...SAMPLE_UNDERLAY, imageDataUrl: 'data:image/png;base64,AAAA' })
    expect(onUnderlayCalibrationChange.mock.lastCall?.[0]).toBeNull()
    click(100)
    click(340)
    expect(onUnderlayCalibrationChange.mock.lastCall?.[0]?.locked).toBe(true)
    vp.setDocument({ ...doc, meta: { ...doc.meta, id: 'another-project' } })
    expect(onUnderlayCalibrationChange.mock.lastCall?.[0]).toBeNull()
  })

  it('supports 2-point scale calibration and unlocked drag positioning with cancel', () => {
    const onUnderlayCalibrationChange = vi.fn()
    const onUnderlayMoveCommit = vi.fn()
    const { vp, pointer } = mount({ onUnderlayCalibrationChange, onUnderlayMoveCommit })
    vp.setUnderlay(SAMPLE_UNDERLAY)

    // Two-point calibration
    vp.setTool('calibrate_underlay')
    pointer('pointerdown', 100, 100)
    pointer('pointerup', 100, 100)
    pointer('pointermove', 340, 100)
    expect(onUnderlayCalibrationChange.mock.lastCall?.[0]).toMatchObject({
      locked: false,
      currentCm: 240,
      pixelDistance: 300,
    })
    pointer('pointerdown', 340, 100)
    pointer('pointerup', 340, 100)
    expect(onUnderlayCalibrationChange.mock.lastCall?.[0]).toMatchObject({
      locked: true,
      currentCm: 240,
      pixelDistance: 300,
    })
    vp.clearUnderlayCalibration()
    expect(onUnderlayCalibrationChange.mock.lastCall?.[0]).toBeNull()

    // Drag unlocked underlay and cancel before commit, then drag and commit
    vp.setTool('move_underlay')
    pointer('pointerdown', 200, 200)
    pointer('pointermove', 260, 230)
    expect(vp.cancelItemInteraction()).toBe(true)
    pointer('pointerup', 260, 230)
    expect(onUnderlayMoveCommit).not.toHaveBeenCalled()

    pointer('pointerdown', 200, 200)
    pointer('pointermove', 260, 230)
    pointer('pointerup', 260, 230)
    expect(onUnderlayMoveCommit).toHaveBeenCalledOnce()
    const [ox, oy] = onUnderlayMoveCommit.mock.calls[0] as [number, number]
    expect(ox).toBeCloseTo(310, 0)
    expect(oy).toBeCloseTo(230, 0)

    // Locked underlay ignores drag commits
    onUnderlayMoveCommit.mockClear()
    vp.setUnderlay({ ...SAMPLE_UNDERLAY, locked: true })
    pointer('pointerdown', 200, 200)
    pointer('pointermove', 260, 230)
    pointer('pointerup', 260, 230)
    expect(onUnderlayMoveCommit).not.toHaveBeenCalled()
  })
})
