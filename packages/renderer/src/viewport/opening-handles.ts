import { getCatalogItem } from '@traceroom/catalog'
import { type Vec2, type WallGeometry, dist } from '@traceroom/core'
import type { Opening } from '@traceroom/schema'
import * as THREE from 'three'
import { CUTAWAY_HEIGHT } from '../wall-layer.js'
import type { OpeningResizeHandleId, OpeningResizeHandleProjection, ViewMode } from './types.js'

export interface ComputedOpeningResizeHandle extends OpeningResizeHandleProjection {
  planeY: number
  worldPos: THREE.Vector3
  cursor: string
}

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

export function computeOpeningResizeHandles(
  opening: Opening,
  geom: WallGeometry,
  mode: ViewMode,
  isCutaway: boolean,
  camera: THREE.Camera,
  resolution: THREE.Vector2,
  activeHandleId: OpeningResizeHandleId | 'height' | null = null,
): ComputedOpeningResizeHandle[] {
  const def = getCatalogItem(opening.catalogId)
  if (!def) return []

  const canWidth = def.constraints.maxWidth > def.constraints.minWidth
  const canWindowBottom =
    mode === '3d' &&
    !isCutaway &&
    opening.placementType === 'in_wall' &&
    def.constraints.maxHeight > def.constraints.minHeight

  if (!canWidth && !canWindowBottom) return []

  camera.updateMatrixWorld()
  const result: ComputedOpeningResizeHandle[] = []

  const cx = geom.start.x + geom.tangent.x * opening.offsetCm
  const cy = geom.start.y + geom.tangent.y * opening.offsetCm

  if (canWidth) {
    const planeY =
      mode === '2d' ? 0 : isCutaway ? CUTAWAY_HEIGHT / 2 : opening.sillHeight + opening.height / 2
    const halfW = opening.width / 2
    const startWorld = new THREE.Vector3(
      cx - geom.tangent.x * halfW,
      planeY,
      cy - geom.tangent.y * halfW,
    )
    const endWorld = new THREE.Vector3(
      cx + geom.tangent.x * halfW,
      planeY,
      cy + geom.tangent.y * halfW,
    )
    const startProj = projectToScreen(startWorld, camera, resolution)
    const endProj = projectToScreen(endWorld, camera, resolution)
    const spanPx =
      !startProj.behind && !endProj.behind
        ? dist(startProj.pos, endProj.pos)
        : Number.POSITIVE_INFINITY
    if (spanPx >= 18) {
      const dx = endProj.pos.x - startProj.pos.x
      const dy = endProj.pos.y - startProj.pos.y
      const cursor = Math.hypot(dx, dy) > 1 ? resizeCursorFromVector(dx, dy) : 'ew-resize'
      if (!startProj.behind) {
        result.push({
          id: 'start',
          kind: 'width',
          planeY,
          worldPos: startWorld,
          pos: startProj.pos,
          label: '调整门窗宽度（起点侧）',
          active: activeHandleId === 'start',
          cursor,
        })
      }
      if (!endProj.behind) {
        result.push({
          id: 'end',
          kind: 'width',
          planeY,
          worldPos: endWorld,
          pos: endProj.pos,
          label: '调整门窗宽度（终点侧）',
          active: activeHandleId === 'end',
          cursor,
        })
      }
    }
  }

  if (canWindowBottom) {
    const bottomWorld = new THREE.Vector3(cx, opening.sillHeight, cy)
    const topWorld = new THREE.Vector3(cx, opening.sillHeight + opening.height, cy)
    const bottomProj = projectToScreen(bottomWorld, camera, resolution)
    const topProj = projectToScreen(topWorld, camera, resolution)
    if (!bottomProj.behind && (topProj.behind || dist(bottomProj.pos, topProj.pos) >= 24)) {
      result.push({
        id: 'bottom',
        kind: 'bottom',
        planeY: opening.sillHeight,
        worldPos: bottomWorld,
        pos: bottomProj.pos,
        label: '调整窗户底边高度',
        active: activeHandleId === 'bottom',
        cursor: 'ns-resize',
      })
    }
  }

  return result
}
