import { createBlankRoomDoc } from '@traceroom/core'
import { OrthographicCamera, PerspectiveCamera, Vector2, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { ViewportCamera } from '../../src/viewport/camera.js'

const target = new Vector3(250, 0, 200)
function fittedCamera() {
  const size = new Vector2(1000, 600)
  const camera = new ViewportCamera(size)
  camera.resize(size.x, size.y)
  camera.fitToScene(createBlankRoomDoc())
  camera.update(true)
  return camera
}

describe('Viewport camera', () => {
  it('centres the audit region and keeps its plan projection aligned after zooming', () => {
    const camera = fittedCamera()
    camera.setViewMode('2d')
    camera.focusPlan([
      { x: 40, y: 20 },
      { x: 120, y: 60 },
    ])
    for (const factor of [1, 1.2]) {
      camera.zoomBy(factor)
      camera.update(true)
      expect(camera.planOrigin.x + 80 / camera.planCmPerPixel).toBeCloseTo(500)
      expect(camera.planOrigin.y + 40 / camera.planCmPerPixel).toBeCloseTo(300)
    }
  })

  it('fits the room, preserves visible height across modes and clamps zoom', () => {
    const camera = fittedCamera()
    const perspective = camera.active
    if (!(perspective instanceof PerspectiveCamera))
      throw new Error('expected a perspective camera')
    expect(perspective.aspect).toBeCloseTo(1000 / 600)
    expect(perspective.position.distanceTo(target)).toBeCloseTo(740)
    camera.setViewMode('2d')
    camera.update(true)
    const plan = camera.active
    if (!(plan instanceof OrthographicCamera)) throw new Error('expected a plan camera')
    expect(plan.position.x).toBeCloseTo(250)
    expect(plan.position.z).toBeCloseTo(200.01)
    expect(camera.planCmPerPixel * 600).toBeCloseTo(2 * 740 * Math.tan((21 * Math.PI) / 180))
    camera.setViewMode('3d')
    camera.update(true)
    expect(perspective.position.distanceTo(target)).toBeCloseTo(740)
    camera.zoomBy(100)
    camera.update(true)
    expect(perspective.position.distanceTo(target)).toBeCloseTo(240)
    camera.setViewMode('2d')
    camera.zoomBy(0.01)
    camera.update(true)
    expect(plan.zoom).toBeCloseTo(0.35)
    camera.zoomBy(100)
    camera.update(true)
    expect(plan.zoom).toBeCloseTo(3.5)
  })

  it('orbits within the pitch limits and snaps quarter turns to the original axes', () => {
    const camera = fittedCamera()
    const position = camera.active.position
    camera.startOrbit()
    camera.orbit(30, 1000)
    camera.update(true)
    expect(position.y).toBeCloseTo(740 * Math.sin((84 * Math.PI) / 180))
    camera.orbit(30, -1000)
    camera.update(true)
    expect(position.y).toBeCloseTo(740 * Math.sin((12 * Math.PI) / 180))
    camera.rotateQuarter(1)
    camera.update(true)
    expect((Math.atan2(position.x - target.x, position.z - target.z) * 180) / Math.PI).toBeCloseTo(
      125,
    )
  })

  it('interpolates from the pan origin and stops notifying after the camera settles', () => {
    const camera = fittedCamera()
    camera.setViewMode('2d')
    camera.update(true)
    const position = camera.active.position
    const cm = camera.planCmPerPixel
    camera.startPan()
    camera.pan(10, 0)
    camera.pan(50, 20)
    expect(camera.update()).toBe(true)
    expect(position.x).toBeCloseTo(250 - 50 * cm * 0.18)
    for (let i = 0; i < 100; i++) camera.update()
    expect(camera.update()).toBe(false)
    expect(position.x).toBeCloseTo(250 - 50 * cm)
    expect(position.z).toBeCloseTo(200.01 - 20 * cm * 1.15)
  })

  it('switches cleanly between 3D perspective and 2.5D orthographic isometric projection', () => {
    const camera = fittedCamera()
    expect(camera.projection).toBe('perspective')
    expect(camera.active).toBeInstanceOf(PerspectiveCamera)

    camera.setProjectionMode('isometric')
    camera.update(true)
    const iso = camera.active
    if (!(iso instanceof OrthographicCamera)) throw new Error('expected an isometric ortho camera')
    expect(iso.position.distanceTo(new Vector3(250, 40, 200))).toBeGreaterThanOrEqual(3200)
    // Apparent visible vertical span matches the perspective frustum at orbitDistance=740
    const expectedVisibleH = 2 * 740 * Math.tan((21 * Math.PI) / 180)
    expect((iso.top - iso.bottom) / iso.zoom).toBeCloseTo(expectedVisibleH, 1)

    const zoomBefore = iso.zoom
    camera.zoomBy(1.5)
    camera.update(true)
    expect(iso.zoom).toBeCloseTo(zoomBefore * 1.5, 2)

    camera.rotateQuarter(1)
    camera.update(true)
    expect(
      (Math.atan2(iso.position.x - target.x, iso.position.z - target.z) * 180) / Math.PI,
    ).toBeCloseTo(125, 1)

    camera.setProjectionMode('perspective')
    camera.update(true)
    expect(camera.active).toBeInstanceOf(PerspectiveCamera)
  })
})
