import { type Vec2, type WallGeometry, localToWorld2D } from '@traceroom/core'
import type { SceneItem } from '@traceroom/schema'
import * as THREE from 'three'
import type { ViewportCamera } from '../viewport/camera.js'
import type { ViewportScene } from '../viewport/scene.js'

export function worldToItemLocal2D(item: SceneItem, pt: Vec2): Vec2 {
  return localToWorld2D(
    { x: 0, y: 0 },
    -item.transform.rotationDeg,
    pt.x - item.transform.x,
    pt.y - item.transform.y,
  )
}

export class ViewportRaycaster {
  readonly raycaster = new THREE.Raycaster()

  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
  ) {}

  public setFromEvent(e: Pick<PointerEvent, 'clientX' | 'clientY'>): void {
    const rect = this.dom.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.camera.active.updateMatrixWorld()
    this.scene.scene.updateMatrixWorld()
    this.raycaster.setFromCamera(ndc, this.camera.active)
  }

  public castAtY(e: Pick<PointerEvent, 'clientX' | 'clientY'>, y = 0): Vec2 | null {
    this.setFromEvent(e)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y)
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null
    return { x: hit.x, y: hit.z }
  }

  public castGround(e: Pick<PointerEvent, 'clientX' | 'clientY'>): Vec2 | null {
    return this.castAtY(e, 0)
  }

  public castOnVerticalPlane(
    e: PointerEvent,
    anchor: { x: number; y: number; z: number },
  ): number | null {
    this.setFromEvent(e)
    const camPos = this.camera.active.position
    const normal = new THREE.Vector3(camPos.x - anchor.x, 0, camPos.z - anchor.z)
    if (normal.lengthSq() < 1e-4) normal.set(0, 0, 1)
    else normal.normalize()
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      new THREE.Vector3(anchor.x, anchor.y, anchor.z),
    )
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null
    return hit.y
  }

  public castOnWallPlane(e: PointerEvent, geom: WallGeometry): { along: number; y: number } | null {
    this.setFromEvent(e)
    const normal = new THREE.Vector3(geom.frontNormal.x, 0, geom.frontNormal.y)
    if (Math.abs(this.raycaster.ray.direction.dot(normal)) < 0.08) return null
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      new THREE.Vector3(geom.start.x, 0, geom.start.y),
    )
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null
    const along = (hit.x - geom.start.x) * geom.tangent.x + (hit.z - geom.start.y) * geom.tangent.y
    return { along, y: hit.y }
  }

  public castAlongWall(
    e: PointerEvent,
    geom: WallGeometry,
    planeY: number,
    useWallPlane: boolean,
  ): number | null {
    if (useWallPlane) {
      const wallHit = this.castOnWallPlane(e, geom)
      if (wallHit) return wallHit.along
    }
    const world = this.castAtY(e, planeY)
    if (!world) return null
    return (world.x - geom.start.x) * geom.tangent.x + (world.y - geom.start.y) * geom.tangent.y
  }

  public castOnItemFace(e: PointerEvent, item: SceneItem): Vec2 | null {
    this.setFromEvent(e)
    const front = localToWorld2D({ x: 0, y: 0 }, item.transform.rotationDeg, 0, 1)
    const normal = new THREE.Vector3(front.x, 0, front.y)
    if (Math.abs(this.raycaster.ray.direction.dot(normal)) < 0.08) return null
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      new THREE.Vector3(item.transform.x, item.transform.z, item.transform.y),
    )
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null
    return worldToItemLocal2D(item, { x: hit.x, y: hit.z })
  }

  public castForItemResize(
    e: PointerEvent,
    item: SceneItem,
    planeY: number,
    useWallFacePlane: boolean,
  ): Vec2 | null {
    if (useWallFacePlane) {
      const faceLocal = this.castOnItemFace(e, item)
      if (faceLocal) return faceLocal
    }
    const world = this.castAtY(e, planeY)
    return world ? worldToItemLocal2D(item, world) : null
  }

  public screenOffsetToWorld3D(e: PointerEvent, p: THREE.Vector3): Vec2 | null {
    const rect = this.dom.getBoundingClientRect()
    this.camera.active.updateMatrixWorld()
    const v = p.clone().project(this.camera.active)
    if (v.z > 1) return null
    const sx = ((v.x + 1) * rect.width) / 2
    const sy = ((1 - v.y) * rect.height) / 2
    return { x: e.clientX - rect.left - sx, y: e.clientY - rect.top - sy }
  }

  public hitHeightPill(e: PointerEvent, p: THREE.Vector3): boolean {
    const off = this.screenOffsetToWorld3D(e, p)
    return off !== null && Math.abs(off.x) <= 52 && Math.abs(off.y) <= 16
  }
}
