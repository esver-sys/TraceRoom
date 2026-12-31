import { type Vec2, previewSelectionMove, quantize } from '@traceroom/core'
import type { MoveSelectionInput } from '@traceroom/schema'
import * as THREE from 'three'
import { nearestWall, pickOpening } from '../shared/plan-geometry.js'
import type { ViewportCamera } from '../viewport/camera.js'
import type { ViewportLabels } from '../viewport/labels.js'
import type { ViewportScene } from '../viewport/scene.js'
import type { ViewportRaycaster } from './raycast.js'

export class GroupDrag {
  private readonly overlay
  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly camera: ViewportCamera,
    private readonly labels: ViewportLabels,
    private readonly ray: ViewportRaycaster,
  ) {
    this.overlay = scene.overlay
  }
  private groupDrag: {
    pointerId: number
    clientX: number
    clientY: number
    origin: Vec2
    planeY: number
    hit: { kind: 'wall' | 'item' | 'opening'; id: string }
    input: MoveSelectionInput
    moved: boolean
  } | null = null
  // Delay narrowing a mixed selection until release so a drag keeps all members.
  beginGroupDrag(e: PointerEvent, pt: Vec2): boolean {
    const { selectedWallIds, selectedItemIds, selectedOpeningIds } = this.overlay
    const count = selectedItemIds.length + selectedOpeningIds.length
    const doc = this.scene.doc
    if (!doc || !count || count + selectedWallIds.length < 2) return false
    const item = this.scene.items.pickHit(this.ray.raycaster)
    let hit: NonNullable<typeof this.groupDrag>['hit'] | undefined
    let planeY = 0
    if (this.camera.mode === '3d') {
      const wall = this.scene.walls.pick3D(this.ray.raycaster, doc.openings, pt)
      const picked =
        item && (!wall || item.distance <= wall.distance)
          ? { kind: 'item' as const, ...item }
          : wall
      if (!picked) return false
      hit = picked
      planeY = this.ray.raycaster.ray.at(picked.distance, new THREE.Vector3()).y
    } else {
      const entries = this.scene.walls.entries
      const scale = this.camera.planCmPerPixel
      const op = pickOpening(entries, doc.openings, pt, scale)?.opening
      if (op) hit = { kind: 'opening', id: op.id }
      else if (item) hit = { kind: 'item', id: item.id }
      else {
        const wall = nearestWall(entries, pt, 4 * scale)?.geom.wall
        if (wall) hit = { kind: 'wall', id: wall.id }
      }
    }
    if (!hit) return false
    const ids =
      hit.kind === 'item'
        ? selectedItemIds
        : hit.kind === 'opening'
          ? selectedOpeningIds
          : selectedWallIds
    if (!ids.includes(hit.id)) return false
    const origin = planeY ? this.ray.castAtY(e, planeY) : pt
    if (!origin) return false
    this.groupDrag = {
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      origin,
      planeY,
      hit,
      moved: false,
      input: { selectedWallIds, selectedItemIds, selectedOpeningIds, translation: { x: 0, y: 0 } },
    }
    this.dom.style.cursor = 'grabbing'
    return true
  }

  moveGroup(e: PointerEvent): void {
    const drag = this.groupDrag
    const doc = this.scene.doc
    if (!doc || !drag || drag.pointerId !== e.pointerId) return
    if (!drag.moved && Math.hypot(e.clientX - drag.clientX, e.clientY - drag.clientY) < 4) return
    const pt = this.ray.castAtY(e, drag.planeY)
    if (!pt) return
    drag.moved = true
    drag.input.translation = {
      x: quantize(pt.x - drag.origin.x, 0.5),
      y: quantize(pt.y - drag.origin.y, 0.5),
    }
    try {
      const { next, delta, wallIds } = previewSelectionMove(doc, drag.input)
      this.overlay.translation = delta
      this.overlay.wallPreview = next
      this.overlay.previewWallIds = wallIds
      this.overlay.wallError = null
      this.scene.items.previewTransforms(next)
    } catch (error) {
      this.overlay.translation = undefined
      this.overlay.wallPreview = null
      this.overlay.previewWallIds = null
      this.overlay.wallError = error instanceof Error ? error.message : '无法移动所选对象'
      this.scene.items.previewTransforms(doc)
    }
    this.dom.style.cursor = this.overlay.wallError ? 'not-allowed' : 'grabbing'
    this.overlay.rebuild(doc, this.camera.mode)
    this.labels.emitRoomLabels()
  }

  get active() {
    return this.groupDrag
  }
  cancel() {
    if (this.groupDrag) {
      this.groupDrag = null
      this.overlay.translation = undefined
      this.overlay.wallPreview = null
      this.overlay.previewWallIds = null
      this.overlay.wallError = null
      if (this.scene.doc) this.scene.items.previewTransforms(this.scene.doc)
      this.dom.style.cursor = 'default'
      this.overlay.rebuild(this.scene.doc, this.camera.mode)
      this.labels.emitRoomLabels()
      return true
    }
    return false
  }
}
