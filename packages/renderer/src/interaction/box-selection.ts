import {
  EPSILON,
  type Vec2,
  type WallGeometry,
  getOrientedBoxCorners,
  radToDeg,
} from '@traceroom/core'
import type { SceneDocument } from '@traceroom/schema'
import type { ViewportScene } from '../viewport/scene.js'
import type { ObjectSelection } from '../viewport/types.js'
import type { ViewportCallbacks } from '../viewport/types.js'
import type { ViewportRaycaster } from './raycast.js'

export class BoxSelection {
  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly scene: ViewportScene,
    private readonly callbacks: ViewportCallbacks,
    private readonly ray: ViewportRaycaster,
    private readonly selectRoom: (id: string | null) => void,
  ) {}
  private boxStart: {
    pointerId: number
    clientX: number
    clientY: number
    roomId: string | null
    additive: boolean
  } | null = null
  public cancelBoxSelection(): boolean {
    if (!this.boxStart) return false
    this.boxStart = null
    this.callbacks.onSelectionBoxChange?.(null)
    this.dom.style.cursor = 'default'
    return true
  }

  // Pure wall selections have their own corner/height handles in PlanEditor.

  get active() {
    return this.boxStart !== null
  }
  begin(e: PointerEvent, clickedRoomId: string | null) {
    this.boxStart = {
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      roomId: clickedRoomId,
      additive: e.shiftKey,
    }
  }
  move(e: PointerEvent) {
    if (this.boxStart) {
      const start = this.boxStart
      if (start.pointerId !== e.pointerId) return
      const width = Math.abs(start.clientX - e.clientX)
      const height = Math.abs(start.clientY - e.clientY)
      const rect = this.dom.getBoundingClientRect()
      this.callbacks.onSelectionBoxChange?.(
        Math.max(width, height) < 4
          ? null
          : {
              left: Math.min(start.clientX, e.clientX) - rect.left,
              top: Math.min(start.clientY, e.clientY) - rect.top,
              width,
              height,
            },
      )
      return
    }
  }
  finish(e: PointerEvent) {
    if (this.boxStart) {
      const start = this.boxStart
      if (start.pointerId !== e.pointerId) return
      this.cancelBoxSelection()
      if (Math.max(Math.abs(start.clientX - e.clientX), Math.abs(start.clientY - e.clientY)) < 4) {
        if (!start.additive) this.selectRoom(start.roomId)
        return
      }
      const a = this.ray.castGround(start)
      const b = this.ray.castGround(e)
      if (a && b && this.scene.doc) {
        this.callbacks.onSelectBox?.(
          objectsInBox(
            this.scene.doc,
            this.scene.walls.entries.map((w) => w.geom),
            a,
            b,
          ),
          start.additive,
        )
      }
      return
    }
  }
}
// 2D 相机始终正北向上。只选择完整框入的实体，避免误删穿过框边的长墙。
export function objectsInBox(
  doc: SceneDocument,
  walls: readonly WallGeometry[],
  a: Vec2,
  b: Vec2,
): ObjectSelection {
  const left = Math.min(a.x, b.x) - EPSILON
  const right = Math.max(a.x, b.x) + EPSILON
  const top = Math.min(a.y, b.y) - EPSILON
  const bottom = Math.max(a.y, b.y) + EPSILON
  const contains = ({ x, y }: Vec2) => x >= left && x <= right && y >= top && y <= bottom
  function containsSpan(geom: WallGeometry, offset: number, width: number) {
    const { start, tangent, wall } = geom
    const center = { x: start.x + tangent.x * offset, y: start.y + tangent.y * offset }
    return getOrientedBoxCorners(
      center,
      width,
      wall.thickness,
      radToDeg(Math.atan2(tangent.y, tangent.x)),
    ).every(contains)
  }
  const byId = new Map(walls.map((g) => [g.wall.id, g]))
  return {
    selectedWallIds: walls
      .filter((g) => containsSpan(g, g.length / 2, g.length))
      .map((g) => g.wall.id),
    selectedOpeningIds: doc.openings
      .filter((op) => {
        const g = byId.get(op.wallId)
        return g && containsSpan(g, op.offsetCm, op.width)
      })
      .map((op) => op.id),
    selectedItemIds: doc.items
      .filter(({ transform, dimensions }) =>
        getOrientedBoxCorners(
          transform,
          dimensions.width,
          dimensions.depth,
          transform.rotationDeg,
        ).every(contains),
      )
      .map((item) => item.id),
  }
}
