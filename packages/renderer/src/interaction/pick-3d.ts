import type { Vec2, WallGeometry } from '@traceroom/core'
import * as THREE from 'three'
import type { ViewportCamera } from '../viewport/camera.js'
import type { ViewportScene } from '../viewport/scene.js'
import { isWallDrawTool } from '../viewport/types.js'
import type { PlanEditor } from './plan-editor.js'
import type { ViewportRaycaster } from './raycast.js'

type Pending3DPick =
  | { kind: 'opening'; id: string }
  | { kind: 'wall'; id: string; drag?: { geom: WallGeometry; origin: Vec2; planeY: number } }
  | { kind: 'room'; id: string | null }

export class OrbitPick {
  private readonly overlay
  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly ray: ViewportRaycaster,
    private readonly plan: PlanEditor,
  ) {
    this.overlay = scene.overlay
  }
  private isOrbiting = false
  private orbitMoved = false
  private orbitStartClient = new THREE.Vector2()
  private pending3DPick: Pending3DPick | null = null
  lastWallClick3D: { id: string; time: number; x: number; y: number } | null = null

  get active() {
    return this.isOrbiting
  }
  begin(
    e: PointerEvent,
    clickedRoomId: string | null,
    wallOrOpeningHit: ReturnType<ViewportScene['walls']['pick3D']>,
  ) {
    this.isOrbiting = true
    this.orbitMoved = false
    this.orbitStartClient.set(e.clientX, e.clientY)
    this.camera.startOrbit()
    this.pending3DPick = wallOrOpeningHit
      ? { kind: wallOrOpeningHit.kind, id: wallOrOpeningHit.id }
      : { kind: 'room', id: clickedRoomId }
    if (
      !e.shiftKey &&
      this.pending3DPick?.kind === 'wall' &&
      wallOrOpeningHit &&
      this.overlay.editableWallIds.includes(wallOrOpeningHit.id)
    ) {
      const geom = this.scene.walls.entries.find(
        (entry) => entry.wallId === wallOrOpeningHit.id,
      )?.geom
      // Keep the pointer on the picked horizontal plane so a tall wall
      // moves at the same screen speed as the pointer.
      const hit = this.ray.raycaster.ray.at(wallOrOpeningHit.distance, new THREE.Vector3())
      if (geom) this.pending3DPick.drag = { geom, origin: { x: hit.x, y: hit.z }, planeY: hit.y }
    }
    this.dom.style.cursor = 'grab'
  }
  move(e: PointerEvent) {
    const dx = e.clientX - this.orbitStartClient.x
    const dy = e.clientY - this.orbitStartClient.y
    if (this.pending3DPick?.kind === 'wall' && this.pending3DPick.drag) {
      if (Math.hypot(dx, dy) <= 3) return
      const { geom, origin, planeY } = this.pending3DPick.drag
      this.pending3DPick = null
      this.isOrbiting = false
      this.lastWallClick3D = null
      this.plan.walls.beginWallDrag(geom, origin, e.pointerId, planeY)
      this.plan.walls.moveWallPreview(this.ray.castAtY(e, planeY))
      return
    }
    if (Math.hypot(dx, dy) > 3) {
      this.orbitMoved = true
      this.lastWallClick3D = null
      this.dom.style.cursor = 'grabbing'
    }
    this.camera.orbit(dx, dy)
  }
  finish() {
    const wasClick = !this.orbitMoved
    const pick = this.pending3DPick
    this.isOrbiting = false
    this.orbitMoved = false
    this.pending3DPick = null
    this.dom.style.cursor = isWallDrawTool(this.overlay.tool) ? 'crosshair' : 'default'
    return wasClick ? pick : null
  }
}
