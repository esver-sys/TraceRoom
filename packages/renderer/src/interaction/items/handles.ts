import { getCatalogItem } from '@traceroom/catalog'
import { type Vec2, dist, localToWorld2D } from '@traceroom/core'
import type { SceneItem } from '@traceroom/schema'
import * as THREE from 'three'
import type {
  ItemResizeHandleId,
  ItemResizeHandleProjection,
  ViewMode,
} from '../../viewport/types.js'

const ITEM_OVERLAY_PAD_CM = 4

export interface ComputedItemResizeHandle extends ItemResizeHandleProjection {
  sx: -1 | 0 | 1
  sy: -1 | 0 | 1
  planeY: number
  worldPos: THREE.Vector3
  cursor: string
}

interface HandleSpec {
  id: ItemResizeHandleId
  kind: 'edge' | 'corner'
  sx: -1 | 0 | 1
  sy: -1 | 0 | 1
  label: string
}

const PLAN_HANDLES: readonly HandleSpec[] = [
  { id: 'left', kind: 'edge', sx: -1, sy: 0, label: '调整家具宽度（左）' },
  { id: 'right', kind: 'edge', sx: 1, sy: 0, label: '调整家具宽度（右）' },
  { id: 'back', kind: 'edge', sx: 0, sy: -1, label: '调整家具进深（后）' },
  { id: 'front', kind: 'edge', sx: 0, sy: 1, label: '调整家具进深（前）' },
  { id: 'fl', kind: 'corner', sx: -1, sy: 1, label: '调整家具宽深（前左）' },
  { id: 'fr', kind: 'corner', sx: 1, sy: 1, label: '调整家具宽深（前右）' },
  { id: 'bl', kind: 'corner', sx: -1, sy: -1, label: '调整家具宽深（后左）' },
  { id: 'br', kind: 'corner', sx: 1, sy: -1, label: '调整家具宽深（后右）' },
]

function projectToScreen(
  p: THREE.Vector3,
  camera: THREE.Camera,
  resolution: THREE.Vector2,
): { pos: Vec2; behind: boolean } {
  const v = p.clone().project(camera)
  return {
    pos: {
      x: ((v.x + 1) * resolution.x) / 2,
      y: ((1 - v.y) * resolution.y) / 2,
    },
    behind: v.z > 1,
  }
}

function resizeCursorFromVector(dx: number, dy: number): string {
  const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 180) % 180
  if (deg < 22.5 || deg >= 157.5) return 'ew-resize'
  if (deg < 67.5) return 'nwse-resize'
  if (deg < 112.5) return 'ns-resize'
  return 'nesw-resize'
}

export function computeItemResizeHandles(
  item: SceneItem,
  mode: ViewMode,
  camera: THREE.Camera,
  resolution: THREE.Vector2,
  activeHandleId: ItemResizeHandleId | 'vertical' | null = null,
): ComputedItemResizeHandle[] {
  if (item.locked) return []
  const def = getCatalogItem(item.catalogId)
  if (!def) return []

  const isWallMounted = item.placementType === 'wall_mounted'
  const canWidth = def.constraints.maxWidth > def.constraints.minWidth
  const canDepth = !isWallMounted && def.constraints.maxDepth > def.constraints.minDepth
  const canWallHeight =
    mode === '3d' && isWallMounted && def.constraints.maxHeight > def.constraints.minHeight
  if (!canWidth && !canDepth && !canWallHeight) return []

  camera.updateMatrixWorld()

  const planeY =
    mode === '2d'
      ? 0
      : isWallMounted
        ? item.transform.z + item.dimensions.height / 2
        : item.placementType === 'floor_mat'
          ? 0.5
          : item.transform.z

  const centerProj = projectToScreen(
    new THREE.Vector3(item.transform.x, planeY, item.transform.y),
    camera,
    resolution,
  )
  const hx = item.dimensions.width / 2 + ITEM_OVERLAY_PAD_CM
  const hy = item.dimensions.depth / 2 + ITEM_OVERLAY_PAD_CM
  const center2d = { x: item.transform.x, y: item.transform.y }

  const built = new Map<ItemResizeHandleId, ComputedItemResizeHandle>()
  for (const spec of PLAN_HANDLES) {
    if (spec.sx !== 0 && !canWidth) continue
    if (spec.sy !== 0 && !canDepth) continue
    const w2d = localToWorld2D(center2d, item.transform.rotationDeg, spec.sx * hx, spec.sy * hy)
    const worldPos = new THREE.Vector3(w2d.x, planeY, w2d.y)
    const proj = projectToScreen(worldPos, camera, resolution)
    if (proj.behind) continue
    const dx = proj.pos.x - centerProj.pos.x
    const dy = proj.pos.y - centerProj.pos.y
    built.set(spec.id, {
      id: spec.id,
      kind: spec.kind,
      sx: spec.sx,
      sy: spec.sy,
      planeY,
      worldPos,
      pos: proj.pos,
      label: spec.label,
      active: activeHandleId === spec.id,
      cursor: Math.hypot(dx, dy) > 1 ? resizeCursorFromVector(dx, dy) : 'pointer',
    })
  }

  const left = built.get('left')
  const right = built.get('right')
  const front = built.get('front')
  const back = built.get('back')
  const screenW = left && right ? dist(left.pos, right.pos) : Number.POSITIVE_INFINITY
  const screenD = front && back ? dist(front.pos, back.pos) : Number.POSITIVE_INFINITY

  const result: ComputedItemResizeHandle[] = []
  if (canWidth && canDepth) {
    for (const id of ['fl', 'fr', 'bl', 'br'] as const) {
      const h = built.get(id)
      if (h) result.push(h)
    }
    if (screenD >= 32) {
      if (left) result.push(left)
      if (right) result.push(right)
    }
    if (screenW >= 32) {
      if (front) result.push(front)
      if (back) result.push(back)
    }
  } else if (canWidth) {
    if (screenW >= 18) {
      if (left) result.push(left)
      if (right) result.push(right)
    }
  } else if (canDepth) {
    if (screenD >= 18) {
      if (front) result.push(front)
      if (back) result.push(back)
    }
  }

  if (canWallHeight) {
    const bottomWorld = new THREE.Vector3(item.transform.x, item.transform.z, item.transform.y)
    const topWorld = new THREE.Vector3(
      item.transform.x,
      item.transform.z + item.dimensions.height,
      item.transform.y,
    )
    const bottomProj = projectToScreen(bottomWorld, camera, resolution)
    const topProj = projectToScreen(topWorld, camera, resolution)
    if (!bottomProj.behind && (topProj.behind || dist(bottomProj.pos, topProj.pos) >= 24)) {
      result.push({
        id: 'bottom',
        kind: 'bottom',
        sx: 0,
        sy: 0,
        planeY: item.transform.z,
        worldPos: bottomWorld,
        pos: bottomProj.pos,
        label: '调整挂件高度',
        active: activeHandleId === 'bottom',
        cursor: 'ns-resize',
      })
    }
  }

  return result
}
