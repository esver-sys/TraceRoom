import { getCatalogItem } from '@traceroom/catalog'
import type { Opening, PlacementType, SceneDocument, SceneItem } from '@traceroom/schema'
import {
  EPSILON,
  type Vec2,
  convexPolygonsOverlap,
  dist,
  frontVectorToRotationDeg,
  getOrientedBoxCorners,
  localToWorld2D,
  normalizeAngleDeg,
  pointInPolygon,
  pointToSegmentDistance,
  quantize,
  radToDeg,
} from './math.js'
import {
  type WallGeometry,
  computeWallJoints,
  findRoomContainingPoint,
  getRoomPolygon,
  getWallGeometry,
} from './topology.js'
import { surfaceOffset } from './walls.js'

export const SURFACE_HOST_CATALOG_IDS: ReadonlySet<string> = new Set([
  'desk',
  'desk_l',
  'nightstand',
  'coffee_table',
  'coffee_table_round',
  'side_table',
  'dining_table',
  'dining_table_round',
  'tv_stand',
  'shoe_cabinet',
  'sideboard',
  'bar_counter',
  'dresser',
  'bookcase_low',
  'kitchen_base',
  'kitchen_island',
  'washer',
])

export interface SnapGuideLine {
  kind: 'wall' | 'align' | 'surface'
  start: Vec2
  end: Vec2
}

export interface ClearanceRuler {
  direction: 'front' | 'back' | 'left' | 'right'
  from: Vec2
  to: Vec2
  distanceCm: number
  targetKind: 'wall' | 'item' | 'surface_edge'
  tight: boolean
}

export interface ItemPlacementDraft {
  id?: string | undefined
  catalogId: string
  placementType: PlacementType
  dimensions: { width: number; depth: number; height: number }
  x: number
  y: number
  z: number
  rotationDeg: number
}

export interface SnapItemOptions {
  disableSnap?: boolean | undefined
  autoRotateToWall?: boolean | undefined
  wallSnapThresholdCm?: number | undefined
  alignSnapThresholdCm?: number | undefined
  preferredSurfaceHostId?: string | undefined
  gridStepCm?: number | undefined
}

export interface SnappedItemResult {
  x: number
  y: number
  z: number
  rotationDeg: number
  roomId: string | undefined
  host: SceneItem['host']
  snappedWall: boolean
  snappedCorner: boolean
  snappedAlign: boolean
  guides: SnapGuideLine[]
  error: string | null
  blockingError: boolean
}

export interface MeasureSnapResult {
  point: Vec2
  snapKind: 'point' | 'edge' | 'angle' | 'none'
  snapped: boolean
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function zRangesOverlap(aZ: number, aH: number, bZ: number, bH: number, tol = 1): boolean {
  return Math.min(aZ + aH, bZ + bH) - Math.max(aZ, bZ) > tol
}

function isAxisAlignedDeg(deg: number): boolean {
  const n = normalizeAngleDeg(deg)
  const mod = n % 90
  return mod <= 1 || mod >= 89
}

function axisHalfExtents(
  width: number,
  depth: number,
  rotationDeg: number,
): { hx: number; hy: number } {
  const n = normalizeAngleDeg(rotationDeg)
  const swapped = Math.abs(n - 90) <= 1 || Math.abs(n - 270) <= 1
  return swapped ? { hx: depth / 2, hy: width / 2 } : { hx: width / 2, hy: depth / 2 }
}

function projectedHalfExtent(
  width: number,
  depth: number,
  rotationDeg: number,
  axis: Vec2,
): number {
  const corners = getOrientedBoxCorners({ x: 0, y: 0 }, width, depth, rotationDeg)
  let maxProj = 0
  for (const c of corners) {
    const p = Math.abs(c.x * axis.x + c.y * axis.y)
    if (p > maxProj) maxProj = p
  }
  return maxProj
}

function getDoorSwingPolygon(doc: SceneDocument, op: Opening): Vec2[] | undefined {
  if (op.catalogId !== 'door_single') return undefined
  const geom = getWallGeometry(doc, op.wallId)
  if (!geom) return undefined
  const side = op.swing?.side ?? 'front'
  const normal = side === 'front' ? geom.frontNormal : geom.backNormal
  const halfW = op.width / 2
  const halfT = geom.wall.thickness / 2
  const direction = op.swing?.hinge === 'end' ? -1 : 1
  const along = op.offsetCm - direction * halfW
  const pivot = {
    x: geom.start.x + geom.tangent.x * along + normal.x * halfT,
    y: geom.start.y + geom.tangent.y * along + normal.y * halfT,
  }
  const polygon = [pivot]
  const radius = op.width + 2
  for (let i = 0; i <= 16; i++) {
    const angle = (i / 16) * (Math.PI / 2)
    const x = direction * radius * Math.cos(angle)
    const y = radius * Math.sin(angle)
    polygon.push({
      x: pivot.x + geom.tangent.x * x + normal.x * y,
      y: pivot.y + geom.tangent.y * x + normal.y * y,
    })
  }
  return polygon
}

function getWallFaceSegments(
  geom: WallGeometry,
): Array<{ a: Vec2; b: Vec2; side: 'front' | 'back' }> {
  const halfT = geom.wall.thickness / 2
  return [
    {
      side: 'front',
      a: {
        x: geom.start.x + geom.frontNormal.x * halfT,
        y: geom.start.y + geom.frontNormal.y * halfT,
      },
      b: {
        x: geom.end.x + geom.frontNormal.x * halfT,
        y: geom.end.y + geom.frontNormal.y * halfT,
      },
    },
    {
      side: 'back',
      a: {
        x: geom.start.x + geom.backNormal.x * halfT,
        y: geom.start.y + geom.backNormal.y * halfT,
      },
      b: {
        x: geom.end.x + geom.backNormal.x * halfT,
        y: geom.end.y + geom.backNormal.y * halfT,
      },
    },
  ]
}

export function isSurfaceHostItem(item: SceneItem): boolean {
  return SURFACE_HOST_CATALOG_IDS.has(item.catalogId)
}

export function checkPlacementIssues(
  doc: SceneDocument,
  draft: ItemPlacementDraft,
  host: SceneItem['host'],
  roomId: string | undefined,
): { error: string | null; blockingError: boolean } {
  const footprint = getOrientedBoxCorners(
    { x: draft.x, y: draft.y },
    draft.dimensions.width,
    draft.dimensions.depth,
    draft.rotationDeg,
    0.5,
  )

  if (draft.placementType === 'surface') {
    if (host.type !== 'item') {
      return { error: '请移动到书桌、床头柜、茶几或餐桌台面上', blockingError: true }
    }
    const parent = doc.items.find((i) => i.id === host.itemId)
    if (!parent) {
      return { error: '未找到台面宿主', blockingError: true }
    }
    if (!surfaceOffset(parent, { x: draft.x, y: draft.y }, draft.dimensions, draft.rotationDeg)) {
      return { error: '物品超出台面范围', blockingError: true }
    }
    for (const other of doc.items) {
      if (other.id === draft.id) continue
      if (other.host.type !== 'item' || other.host.itemId !== parent.id) continue
      const otherFootprint = getOrientedBoxCorners(
        other.transform,
        other.dimensions.width,
        other.dimensions.depth,
        other.transform.rotationDeg,
        0.5,
      )
      if (convexPolygonsOverlap(footprint, otherFootprint, 1)) {
        return { error: `与台面上的「${other.name}」重叠`, blockingError: false }
      }
    }
    return { error: null, blockingError: false }
  }

  // 1. Pairwise solid overlap
  if (draft.placementType !== 'floor_mat') {
    for (const other of doc.items) {
      if (other.id === draft.id) continue
      if (other.placementType === 'floor_mat') continue
      if (other.host.type === 'item' && other.host.itemId === draft.id) continue
      if (
        !zRangesOverlap(
          draft.z,
          draft.dimensions.height,
          other.transform.z,
          other.dimensions.height,
        )
      ) {
        continue
      }
      const otherFootprint = getOrientedBoxCorners(
        other.transform,
        other.dimensions.width,
        other.dimensions.depth,
        other.transform.rotationDeg,
        0.5,
      )
      if (convexPolygonsOverlap(footprint, otherFootprint, 1.5)) {
        return { error: `与「${other.name}」存在重叠`, blockingError: false }
      }
    }
  }

  // 2. Door swing interference
  if (draft.placementType !== 'floor_mat') {
    for (const op of doc.openings) {
      if (op.catalogId !== 'door_single') continue
      if (draft.z >= op.height) continue
      const sweep = getDoorSwingPolygon(doc, op)
      if (sweep && convexPolygonsOverlap(sweep, footprint, 2)) {
        return { error: '侵入单开门 90° 开启净空区', blockingError: false }
      }
    }
  }

  // 3. Room containment for floor items
  if (draft.placementType !== 'wall_mounted' && doc.floorplan.rooms.length > 0) {
    const room = roomId ? doc.floorplan.rooms.find((r) => r.id === roomId) : undefined
    if (!room) {
      return { error: '位置超出闭合房间范围', blockingError: false }
    }
    const poly = getRoomPolygon(doc, room)
    if (footprint.some((pt) => !pointInPolygon(pt, poly, 3.5))) {
      return { error: `超出房间「${room.name}」边界或穿墙`, blockingError: false }
    }
  }

  return { error: null, blockingError: false }
}

function snapSurfacePlacement(
  doc: SceneDocument,
  draft: ItemPlacementDraft,
  options: SnapItemOptions,
): SnappedItemResult {
  const disableSnap = Boolean(options.disableSnap)
  const hosts = doc.items.filter((i) => i.id !== draft.id && isSurfaceHostItem(i))
  let bestHost: { item: SceneItem; local: Vec2; distToCenter: number; inside: boolean } | null =
    null

  for (const host of hosts) {
    const local = localToWorld2D(
      { x: 0, y: 0 },
      -host.transform.rotationDeg,
      draft.x - host.transform.x,
      draft.y - host.transform.y,
    )
    const hw = host.dimensions.width / 2
    const hd = host.dimensions.depth / 2
    const margin = 10
    if (Math.abs(local.x) > hw + margin || Math.abs(local.y) > hd + margin) continue
    const inside = Math.abs(local.x) <= hw + EPSILON && Math.abs(local.y) <= hd + EPSILON
    const distToCenter = Math.hypot(local.x, local.y)
    const prefer = options.preferredSurfaceHostId === host.id
    if (
      !bestHost ||
      (inside && !bestHost.inside) ||
      (inside === bestHost.inside &&
        prefer &&
        options.preferredSurfaceHostId !== bestHost.item.id) ||
      (inside === bestHost.inside &&
        prefer === (options.preferredSurfaceHostId === bestHost.item.id) &&
        distToCenter < bestHost.distToCenter)
    ) {
      bestHost = { item: host, local, distToCenter, inside }
    }
  }

  if (!bestHost) {
    const step = disableSnap ? 1 : 5
    const x = quantize(draft.x, step)
    const y = quantize(draft.y, step)
    return {
      x,
      y,
      z: draft.z,
      rotationDeg: normalizeAngleDeg(draft.rotationDeg),
      roomId: findRoomContainingPoint(doc, { x, y })?.id,
      host: { type: 'none' },
      snappedWall: false,
      snappedCorner: false,
      snappedAlign: false,
      guides: [],
      error: '请移动到书桌、床头柜、茶几或餐桌台面上',
      blockingError: true,
    }
  }

  const parent = bestHost.item
  const guides: SnapGuideLine[] = []
  const rot = normalizeAngleDeg(draft.rotationDeg)
  const relRot = normalizeAngleDeg(rot - parent.transform.rotationDeg)
  const localCorners = getOrientedBoxCorners(
    { x: 0, y: 0 },
    draft.dimensions.width,
    draft.dimensions.depth,
    relRot,
  )
  let halfW = 0
  let halfD = 0
  for (const c of localCorners) {
    if (Math.abs(c.x) > halfW) halfW = Math.abs(c.x)
    if (Math.abs(c.y) > halfD) halfD = Math.abs(c.y)
  }

  const maxLx = parent.dimensions.width / 2 - halfW
  const maxLy = parent.dimensions.depth / 2 - halfD
  const z = quantize(parent.transform.z + parent.dimensions.height, 0.1)

  if (maxLx < -EPSILON || maxLy < -EPSILON) {
    return {
      x: quantize(parent.transform.x, 0.1),
      y: quantize(parent.transform.y, 0.1),
      z,
      rotationDeg: rot,
      roomId: parent.roomId,
      host: { type: 'none' },
      snappedWall: false,
      snappedCorner: false,
      snappedAlign: false,
      guides: [],
      error: '物品超出台面范围',
      blockingError: true,
    }
  }

  let lx = clamp(bestHost.local.x, -maxLx, maxLx)
  let ly = clamp(bestHost.local.y, -maxLy, maxLy)
  let snappedAlign = false

  if (!disableSnap) {
    const centerSnapTol = 6
    if (Math.abs(lx) <= centerSnapTol) {
      lx = 0
      snappedAlign = true
      guides.push({
        kind: 'surface',
        start: localToWorld2D(
          parent.transform,
          parent.transform.rotationDeg,
          0,
          -parent.dimensions.depth / 2,
        ),
        end: localToWorld2D(
          parent.transform,
          parent.transform.rotationDeg,
          0,
          parent.dimensions.depth / 2,
        ),
      })
    }
    if (Math.abs(ly) <= centerSnapTol) {
      ly = 0
      snappedAlign = true
      guides.push({
        kind: 'surface',
        start: localToWorld2D(
          parent.transform,
          parent.transform.rotationDeg,
          -parent.dimensions.width / 2,
          0,
        ),
        end: localToWorld2D(
          parent.transform,
          parent.transform.rotationDeg,
          parent.dimensions.width / 2,
          0,
        ),
      })
    }
    lx = quantize(clamp(lx, -maxLx, maxLx), 1)
    ly = quantize(clamp(ly, -maxLy, maxLy), 1)
  } else {
    lx = quantize(lx, 0.5)
    ly = quantize(ly, 0.5)
  }

  const worldPos = localToWorld2D(parent.transform, parent.transform.rotationDeg, lx, ly)
  const wx = quantize(worldPos.x, 0.1)
  const wy = quantize(worldPos.y, 0.1)
  const verified = surfaceOffset(parent, { x: wx, y: wy }, draft.dimensions, rot)
  const host: SceneItem['host'] = verified
    ? { type: 'item', itemId: parent.id, localX: verified.localX, localY: verified.localY }
    : { type: 'none' }

  const { error, blockingError } = checkPlacementIssues(
    doc,
    { ...draft, x: wx, y: wy, z, rotationDeg: rot },
    host,
    parent.roomId,
  )

  return {
    x: wx,
    y: wy,
    z,
    rotationDeg: rot,
    roomId: parent.roomId,
    host,
    snappedWall: false,
    snappedCorner: false,
    snappedAlign,
    guides,
    error,
    blockingError,
  }
}

interface WallSnapCandidate {
  geom: WallGeometry
  side: 'front' | 'back'
  normal: Vec2
  along: number
  expectedPush: number
  error: number
  rotationDeg: number
  autoRotated: boolean
}

export function snapItemPlacement(
  doc: SceneDocument,
  draft: ItemPlacementDraft,
  options: SnapItemOptions = {},
): SnappedItemResult {
  if (draft.placementType === 'surface') {
    return snapSurfacePlacement(doc, draft, options)
  }

  const disableSnap = Boolean(options.disableSnap)
  const gridStep = options.gridStepCm ?? (disableSnap ? 1 : 5)
  const baseRot = normalizeAngleDeg(draft.rotationDeg)
  const z = quantize(draft.z, 0.1)

  if (disableSnap) {
    const x = quantize(draft.x, gridStep)
    const y = quantize(draft.y, gridStep)
    const roomId = findRoomContainingPoint(doc, { x, y })?.id
    const { error, blockingError } = checkPlacementIssues(
      doc,
      { ...draft, x, y, z, rotationDeg: baseRot },
      { type: 'none' },
      roomId,
    )
    return {
      x,
      y,
      z,
      rotationDeg: baseRot,
      roomId,
      host: { type: 'none' },
      snappedWall: false,
      snappedCorner: false,
      snappedAlign: false,
      guides: [],
      error,
      blockingError,
    }
  }

  const isWallType =
    draft.placementType === 'wall_floor' ||
    draft.placementType === 'wall_mounted' ||
    draft.placementType === 'corner'
  const wallSnapThreshold = options.wallSnapThresholdCm ?? (isWallType ? 18 : 12)
  const alignSnapThreshold = options.alignSnapThresholdCm ?? 6
  const autoRotateToWall = options.autoRotateToWall ?? isWallType

  const wallGeoms: WallGeometry[] = []
  for (const w of doc.floorplan.walls) {
    const g = getWallGeometry(doc, w.id)
    if (g) wallGeoms.push(g)
  }

  // 1. Find best wall snap candidate
  let primaryWall: WallSnapCandidate | null = null
  for (const geom of wallGeoms) {
    const dx = draft.x - geom.start.x
    const dy = draft.y - geom.start.y
    const along = dx * geom.tangent.x + dy * geom.tangent.y
    const signedN = dx * geom.frontNormal.x + dy * geom.frontNormal.y
    const side: 'front' | 'back' = signedN >= 0 ? 'front' : 'back'
    const normal = side === 'front' ? geom.frontNormal : geom.backNormal
    const distFromLine = Math.abs(signedN)

    const shouldRotate = autoRotateToWall && isWallType
    const candidateRot = shouldRotate ? frontVectorToRotationDeg(normal.x, normal.y) : baseRot
    const halfN = shouldRotate
      ? draft.dimensions.depth / 2
      : projectedHalfExtent(draft.dimensions.width, draft.dimensions.depth, candidateRot, normal)
    const halfT = shouldRotate
      ? draft.dimensions.width / 2
      : projectedHalfExtent(
          draft.dimensions.width,
          draft.dimensions.depth,
          candidateRot,
          geom.tangent,
        )

    if (along + halfT < 4 || along - halfT > geom.length - 4) continue
    const expectedPush = geom.wall.thickness / 2 + halfN + 0.5
    const error = Math.abs(distFromLine - expectedPush)
    if (error > wallSnapThreshold) continue
    // Avoid snapping from across a wall when deeply behind the centerline
    if (distFromLine < geom.wall.thickness / 2 - 4) continue

    if (!primaryWall || error < primaryWall.error) {
      primaryWall = {
        geom,
        side,
        normal,
        along,
        expectedPush,
        error,
        rotationDeg: candidateRot,
        autoRotated: shouldRotate,
      }
    }
  }

  let x = draft.x
  let y = draft.y
  let rotationDeg = baseRot
  let snappedWall = false
  let snappedCorner = false
  let snappedAlign = false
  let lockX = false
  let lockY = false
  let host: SceneItem['host'] = { type: 'none' }
  const guides: SnapGuideLine[] = []

  if (primaryWall) {
    const { geom, normal, expectedPush, side } = primaryWall
    rotationDeg = primaryWall.rotationDeg
    snappedWall = true
    const alongClamped = primaryWall.along
    x = geom.start.x + geom.tangent.x * alongClamped + normal.x * expectedPush
    y = geom.start.y + geom.tangent.y * alongClamped + normal.y * expectedPush

    if (Math.abs(normal.x) > 0.98) lockX = true
    if (Math.abs(normal.y) > 0.98) lockY = true

    const faceHalfT = geom.wall.thickness / 2
    guides.push({
      kind: 'wall',
      start: {
        x: geom.start.x + normal.x * faceHalfT,
        y: geom.start.y + normal.y * faceHalfT,
      },
      end: {
        x: geom.end.x + normal.x * faceHalfT,
        y: geom.end.y + normal.y * faceHalfT,
      },
    })

    const expectedWallRot = frontVectorToRotationDeg(normal.x, normal.y)
    const rotDiff = Math.min(
      Math.abs(normalizeAngleDeg(rotationDeg - expectedWallRot)),
      360 - Math.abs(normalizeAngleDeg(rotationDeg - expectedWallRot)),
    )
    if (
      (draft.placementType === 'wall_floor' || draft.placementType === 'wall_mounted') &&
      rotDiff <= 15
    ) {
      host = { type: 'wall', wallId: geom.wall.id, side }
    }

    // 1b. Secondary perpendicular wall (corner double-snap)
    let bestSecond: {
      geom: WallGeometry
      normal: Vec2
      shiftAlong: number
      error: number
    } | null = null

    for (const other of wallGeoms) {
      if (other.wall.id === geom.wall.id) continue
      const parallelDot = Math.abs(
        other.tangent.x * geom.tangent.x + other.tangent.y * geom.tangent.y,
      )
      if (parallelDot > 0.2) continue

      const odx = x - other.start.x
      const ody = y - other.start.y
      const oAlong = odx * other.tangent.x + ody * other.tangent.y
      const oSignedN = odx * other.frontNormal.x + ody * other.frontNormal.y
      const oNormal = oSignedN >= 0 ? other.frontNormal : other.backNormal
      const oDist = Math.abs(oSignedN)
      const halfOnOtherN = projectedHalfExtent(
        draft.dimensions.width,
        draft.dimensions.depth,
        rotationDeg,
        oNormal,
      )
      const halfOnOtherT = projectedHalfExtent(
        draft.dimensions.width,
        draft.dimensions.depth,
        rotationDeg,
        other.tangent,
      )
      if (oAlong + halfOnOtherT < -4 || oAlong - halfOnOtherT > other.length + 4) continue
      const oExpected = other.wall.thickness / 2 + halfOnOtherN + 0.5
      const oErr = Math.abs(oDist - oExpected)
      if (oErr > wallSnapThreshold) continue
      const denom = geom.tangent.x * oNormal.x + geom.tangent.y * oNormal.y
      if (Math.abs(denom) < 0.7) continue
      const shiftAlong = (oExpected - oDist) / denom
      if (!bestSecond || oErr < bestSecond.error) {
        bestSecond = { geom: other, normal: oNormal, shiftAlong, error: oErr }
      }
    }

    if (bestSecond) {
      x += geom.tangent.x * bestSecond.shiftAlong
      y += geom.tangent.y * bestSecond.shiftAlong
      snappedCorner = true
      if (Math.abs(bestSecond.normal.x) > 0.98) lockX = true
      if (Math.abs(bestSecond.normal.y) > 0.98) lockY = true
      const oHalfT = bestSecond.geom.wall.thickness / 2
      guides.push({
        kind: 'wall',
        start: {
          x: bestSecond.geom.start.x + bestSecond.normal.x * oHalfT,
          y: bestSecond.geom.start.y + bestSecond.normal.y * oHalfT,
        },
        end: {
          x: bestSecond.geom.end.x + bestSecond.normal.x * oHalfT,
          y: bestSecond.geom.end.y + bestSecond.normal.y * oHalfT,
        },
      })
    }
  }

  // 2. Furniture-to-furniture edge & center alignment snap (axis-aligned only)
  const currentRoomId = findRoomContainingPoint(doc, { x, y })?.id
  if ((!lockX || !lockY) && isAxisAlignedDeg(rotationDeg)) {
    const { hx, hy } = axisHalfExtents(draft.dimensions.width, draft.dimensions.depth, rotationDeg)
    let bestX: { nextX: number; error: number; guide: SnapGuideLine } | null = null
    let bestY: { nextY: number; error: number; guide: SnapGuideLine } | null = null

    for (const other of doc.items) {
      if (other.id === draft.id) continue
      if (other.placementType === 'surface') continue
      if (draft.placementType !== 'floor_mat' && other.placementType === 'floor_mat') continue
      if (
        draft.placementType !== 'floor_mat' &&
        !zRangesOverlap(z, draft.dimensions.height, other.transform.z, other.dimensions.height)
      ) {
        continue
      }
      if (currentRoomId && other.roomId && other.roomId !== currentRoomId) continue
      if (!isAxisAlignedDeg(other.transform.rotationDeg)) continue

      const oExt = axisHalfExtents(
        other.dimensions.width,
        other.dimensions.depth,
        other.transform.rotationDeg,
      )
      const oMinX = other.transform.x - oExt.hx
      const oMaxX = other.transform.x + oExt.hx
      const oCx = other.transform.x
      const oMinY = other.transform.y - oExt.hy
      const oMaxY = other.transform.y + oExt.hy
      const oCy = other.transform.y

      const gapX = Math.max(0, Math.max(x - hx - oMaxX, oMinX - (x + hx)))
      const gapY = Math.max(0, Math.max(y - hy - oMaxY, oMinY - (y + hy)))
      if (gapX > 260 || gapY > 260) continue

      if (!lockX) {
        const candidatesX: Array<{ targetCenter: number; lineX: number }> = [
          { targetCenter: oMinX + hx, lineX: oMinX },
          { targetCenter: oMaxX - hx, lineX: oMaxX },
          { targetCenter: oCx, lineX: oCx },
        ]
        // Butt-contact snapping when close along the orthogonal axis
        if (gapY <= 40) {
          candidatesX.push(
            { targetCenter: oMaxX + hx + 0.5, lineX: oMaxX },
            { targetCenter: oMinX - hx - 0.5, lineX: oMinX },
          )
        }
        for (const cand of candidatesX) {
          const err = Math.abs(x - cand.targetCenter)
          if (err <= alignSnapThreshold && (!bestX || err < bestX.error)) {
            const minLineY = Math.min(y - hy, oMinY) - 10
            const maxLineY = Math.max(y + hy, oMaxY) + 10
            bestX = {
              nextX: cand.targetCenter,
              error: err,
              guide: {
                kind: 'align',
                start: { x: cand.lineX, y: minLineY },
                end: { x: cand.lineX, y: maxLineY },
              },
            }
          }
        }
      }

      if (!lockY) {
        const candidatesY: Array<{ targetCenter: number; lineY: number }> = [
          { targetCenter: oMinY + hy, lineY: oMinY },
          { targetCenter: oMaxY - hy, lineY: oMaxY },
          { targetCenter: oCy, lineY: oCy },
        ]
        if (gapX <= 40) {
          candidatesY.push(
            { targetCenter: oMaxY + hy + 0.5, lineY: oMaxY },
            { targetCenter: oMinY - hy - 0.5, lineY: oMinY },
          )
        }
        for (const cand of candidatesY) {
          const err = Math.abs(y - cand.targetCenter)
          if (err <= alignSnapThreshold && (!bestY || err < bestY.error)) {
            const minLineX = Math.min(x - hx, oMinX) - 10
            const maxLineX = Math.max(x + hx, oMaxX) + 10
            bestY = {
              nextY: cand.targetCenter,
              error: err,
              guide: {
                kind: 'align',
                start: { x: minLineX, y: cand.lineY },
                end: { x: maxLineX, y: cand.lineY },
              },
            }
          }
        }
      }
    }

    if (bestX) {
      x = bestX.nextX
      lockX = true
      snappedAlign = true
      guides.push(bestX.guide)
    }
    if (bestY) {
      y = bestY.nextY
      lockY = true
      snappedAlign = true
      guides.push(bestY.guide)
    }
  }

  // 3. Fallback grid quantization on unlocked axes
  if (!lockX && !snappedCorner) {
    if (primaryWall && !lockY) {
      // Diagonal wall: snap along-wall offset to grid step instead of breaking wall contact
      const along =
        (x - primaryWall.geom.start.x) * primaryWall.geom.tangent.x +
        (y - primaryWall.geom.start.y) * primaryWall.geom.tangent.y
      const qAlong = quantize(along, gridStep)
      x =
        primaryWall.geom.start.x +
        primaryWall.geom.tangent.x * qAlong +
        primaryWall.normal.x * primaryWall.expectedPush
      y =
        primaryWall.geom.start.y +
        primaryWall.geom.tangent.y * qAlong +
        primaryWall.normal.y * primaryWall.expectedPush
      lockY = true
    } else {
      x = quantize(x, gridStep)
    }
  }
  if (!lockY && !snappedCorner) {
    y = quantize(y, gridStep)
  }

  x = quantize(x, 0.1)
  y = quantize(y, 0.1)
  const roomId = findRoomContainingPoint(doc, { x, y })?.id
  const { error, blockingError } = checkPlacementIssues(
    doc,
    { ...draft, x, y, z, rotationDeg },
    host,
    roomId,
  )

  return {
    x,
    y,
    z,
    rotationDeg,
    roomId,
    host,
    snappedWall,
    snappedCorner,
    snappedAlign,
    guides,
    error,
    blockingError,
  }
}

interface ObstacleSegment {
  a: Vec2
  b: Vec2
  kind: 'wall' | 'item' | 'surface_edge'
}

/**
 * Clips a 2D segment in local band coordinates (u along edge, v outward from edge)
 * to u in [-bandHalf, +bandHalf] and returns the minimum positive clearance v and anchor u.
 */
function findBandClearance(
  a: Vec2,
  b: Vec2,
  center: Vec2,
  tangent: Vec2,
  normal: Vec2,
  bandHalf: number,
  edgeOffset: number,
): { distance: number; anchorU: number } | null {
  const u1 = (a.x - center.x) * tangent.x + (a.y - center.y) * tangent.y
  const v1 = (a.x - center.x) * normal.x + (a.y - center.y) * normal.y - edgeOffset
  const u2 = (b.x - center.x) * tangent.x + (b.y - center.y) * tangent.y
  const v2 = (b.x - center.x) * normal.x + (b.y - center.y) * normal.y - edgeOffset

  const minU = -bandHalf + 0.5
  const maxU = bandHalf - 0.5
  if (minU >= maxU) return null

  let t0 = 0
  let t1 = 1
  const du = u2 - u1
  if (Math.abs(du) < EPSILON) {
    if (u1 < minU || u1 > maxU) return null
  } else {
    const tA = (minU - u1) / du
    const tB = (maxU - u1) / du
    t0 = Math.max(t0, Math.min(tA, tB))
    t1 = Math.min(t1, Math.max(tA, tB))
    if (t0 > t1) return null
  }

  const ua = u1 + du * t0
  const va = v1 + (v2 - v1) * t0
  const ub = u1 + du * t1
  const vb = v1 + (v2 - v1) * t1

  // Ignore segments fully behind or crossing into the item footprint
  if (va < -0.5 && vb < -0.5) return null
  if (Math.min(va, vb) < -0.5) return null

  const minV = Math.min(va, vb)
  if (minV < 0.5) return null

  const anchorU = Math.abs(va - vb) <= 0.5 ? (ua + ub) / 2 : va <= vb ? ua : ub
  return { distance: minV, anchorU }
}

export function measureItemClearances(
  doc: SceneDocument,
  draft: ItemPlacementDraft,
  options?: {
    surfaceHostId?: string | undefined
    maxDistanceCm?: number | undefined
  },
): ClearanceRuler[] {
  const maxDistanceCm = options?.maxDistanceCm ?? 320
  const center: Vec2 = { x: draft.x, y: draft.y }
  const segments: ObstacleSegment[] = []

  if (draft.placementType === 'surface') {
    const parent = options?.surfaceHostId
      ? doc.items.find((i) => i.id === options.surfaceHostId)
      : undefined
    if (!parent) return []
    const hostCorners = getOrientedBoxCorners(
      parent.transform,
      parent.dimensions.width,
      parent.dimensions.depth,
      parent.transform.rotationDeg,
    )
    for (let i = 0; i < 4; i++) {
      const a = hostCorners[i]
      const b = hostCorners[(i + 1) % 4]
      if (a && b) segments.push({ a, b, kind: 'surface_edge' })
    }
    for (const other of doc.items) {
      if (other.id === draft.id) continue
      if (other.host.type !== 'item' || other.host.itemId !== parent.id) continue
      const c = getOrientedBoxCorners(
        other.transform,
        other.dimensions.width,
        other.dimensions.depth,
        other.transform.rotationDeg,
      )
      for (let i = 0; i < 4; i++) {
        const a = c[i]
        const b = c[(i + 1) % 4]
        if (a && b) segments.push({ a, b, kind: 'item' })
      }
    }
  } else {
    for (const wall of doc.floorplan.walls) {
      const geom = getWallGeometry(doc, wall.id)
      if (!geom) continue
      for (const face of getWallFaceSegments(geom)) {
        segments.push({ a: face.a, b: face.b, kind: 'wall' })
      }
    }
    if (draft.placementType !== 'floor_mat') {
      for (const other of doc.items) {
        if (other.id === draft.id) continue
        if (other.placementType === 'floor_mat' || other.placementType === 'surface') continue
        if (other.host.type === 'item' && other.host.itemId === draft.id) continue
        if (
          !zRangesOverlap(
            draft.z,
            draft.dimensions.height,
            other.transform.z,
            other.dimensions.height,
          )
        ) {
          continue
        }
        const c = getOrientedBoxCorners(
          other.transform,
          other.dimensions.width,
          other.dimensions.depth,
          other.transform.rotationDeg,
        )
        for (let i = 0; i < 4; i++) {
          const a = c[i]
          const b = c[(i + 1) % 4]
          if (a && b) segments.push({ a, b, kind: 'item' })
        }
      }
    }
  }

  const axisFront = localToWorld2D({ x: 0, y: 0 }, draft.rotationDeg, 0, 1)
  const axisBack = { x: -axisFront.x, y: -axisFront.y }
  const axisRight = localToWorld2D({ x: 0, y: 0 }, draft.rotationDeg, 1, 0)
  const axisLeft = { x: -axisRight.x, y: -axisRight.y }

  const directions: ReadonlyArray<{
    direction: ClearanceRuler['direction']
    normal: Vec2
    tangent: Vec2
    bandHalf: number
    edgeOffset: number
  }> = [
    {
      direction: 'front',
      normal: axisFront,
      tangent: axisRight,
      bandHalf: draft.dimensions.width / 2,
      edgeOffset: draft.dimensions.depth / 2,
    },
    {
      direction: 'back',
      normal: axisBack,
      tangent: axisRight,
      bandHalf: draft.dimensions.width / 2,
      edgeOffset: draft.dimensions.depth / 2,
    },
    {
      direction: 'right',
      normal: axisRight,
      tangent: axisFront,
      bandHalf: draft.dimensions.depth / 2,
      edgeOffset: draft.dimensions.width / 2,
    },
    {
      direction: 'left',
      normal: axisLeft,
      tangent: axisFront,
      bandHalf: draft.dimensions.depth / 2,
      edgeOffset: draft.dimensions.width / 2,
    },
  ]

  const isPassageObstacle =
    draft.placementType !== 'floor_mat' &&
    draft.placementType !== 'surface' &&
    draft.placementType !== 'wall_mounted'
  const rulers: ClearanceRuler[] = []

  for (const dir of directions) {
    let best: {
      distance: number
      anchorU: number
      targetKind: ClearanceRuler['targetKind']
    } | null = null
    for (const seg of segments) {
      const hit = findBandClearance(
        seg.a,
        seg.b,
        center,
        dir.tangent,
        dir.normal,
        dir.bandHalf,
        dir.edgeOffset,
      )
      if (!hit || hit.distance > maxDistanceCm) continue
      if (!best || hit.distance < best.distance) {
        best = { distance: hit.distance, anchorU: hit.anchorU, targetKind: seg.kind }
      }
    }
    if (!best) continue
    const distanceCm = quantize(best.distance, 0.5)
    if (distanceCm < 1) continue
    const from: Vec2 = {
      x: quantize(center.x + dir.tangent.x * best.anchorU + dir.normal.x * dir.edgeOffset, 0.1),
      y: quantize(center.y + dir.tangent.y * best.anchorU + dir.normal.y * dir.edgeOffset, 0.1),
    }
    const to: Vec2 = {
      x: quantize(from.x + dir.normal.x * best.distance, 0.1),
      y: quantize(from.y + dir.normal.y * best.distance, 0.1),
    }
    rulers.push({
      direction: dir.direction,
      from,
      to,
      distanceCm,
      targetKind: best.targetKind,
      tight:
        isPassageObstacle &&
        best.targetKind !== 'surface_edge' &&
        distanceCm >= 15 &&
        distanceCm < 60,
    })
  }

  return rulers
}

function intersectRayWithSegment(
  origin: Vec2,
  dir: Vec2,
  a: Vec2,
  b: Vec2,
): { point: Vec2; rayT: number } | null {
  const sx = b.x - a.x
  const sy = b.y - a.y
  const denom = dir.x * sy - dir.y * sx
  if (Math.abs(denom) < EPSILON) return null
  const qpx = a.x - origin.x
  const qpy = a.y - origin.y
  const rayT = (qpx * sy - qpy * sx) / denom
  const segU = (qpx * dir.y - qpy * dir.x) / denom
  if (rayT < 0 || segU < -EPSILON || segU > 1 + EPSILON) return null
  return {
    point: { x: origin.x + dir.x * rayT, y: origin.y + dir.y * rayT },
    rayT,
  }
}

export function snapMeasurePoint(
  doc: SceneDocument,
  raw: Vec2,
  anchor: Vec2 | null,
  freeAngle: boolean,
  snapRadiusCm = 12,
): MeasureSnapResult {
  const snapPoints: Vec2[] = []
  const snapEdges: Array<{ a: Vec2; b: Vec2 }> = []

  for (const c of doc.floorplan.corners) {
    snapPoints.push({ x: c.x, y: c.y })
  }
  const { cornerJoints } = computeWallJoints(doc)
  for (const joint of cornerJoints) {
    for (const v of joint.polygon) {
      snapPoints.push({ x: v.x, y: v.y })
    }
  }
  for (const wall of doc.floorplan.walls) {
    const geom = getWallGeometry(doc, wall.id)
    if (!geom) continue
    for (const face of getWallFaceSegments(geom)) {
      snapPoints.push(face.a, face.b)
      snapEdges.push({ a: face.a, b: face.b })
    }
    snapEdges.push({ a: geom.start, b: geom.end })
  }
  for (const op of doc.openings) {
    const geom = getWallGeometry(doc, op.wallId)
    if (!geom) continue
    const halfT = geom.wall.thickness / 2
    for (const along of [op.offsetCm - op.width / 2, op.offsetCm + op.width / 2]) {
      for (const normal of [geom.frontNormal, geom.backNormal]) {
        snapPoints.push({
          x: geom.start.x + geom.tangent.x * along + normal.x * halfT,
          y: geom.start.y + geom.tangent.y * along + normal.y * halfT,
        })
      }
    }
  }
  for (const item of doc.items) {
    if (item.placementType === 'floor_mat') continue
    const corners = getOrientedBoxCorners(
      item.transform,
      item.dimensions.width,
      item.dimensions.depth,
      item.transform.rotationDeg,
    )
    for (let i = 0; i < 4; i++) {
      const a = corners[i]
      const b = corners[(i + 1) % 4]
      if (!a || !b) continue
      snapPoints.push(a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      snapEdges.push({ a, b })
    }
  }

  // 1. Point snap (highest priority)
  let bestPt: { point: Vec2; d: number } | null = null
  for (const pt of snapPoints) {
    const d = dist(raw, pt)
    if (d <= snapRadiusCm && (!bestPt || d < bestPt.d)) {
      bestPt = { point: { x: quantize(pt.x, 0.1), y: quantize(pt.y, 0.1) }, d }
    }
  }
  if (bestPt) {
    return { point: bestPt.point, snapKind: 'point', snapped: true }
  }

  // 2. Orthogonal/45deg constrained ray-to-edge snap when measuring from an anchor
  if (anchor && !freeAngle) {
    const dx = raw.x - anchor.x
    const dy = raw.y - anchor.y
    const rawLen = Math.hypot(dx, dy)
    if (rawLen >= 5) {
      const theta = Math.atan2(dy, dx)
      const snap45 = Math.PI / 4
      const k = Math.round(theta / snap45)
      const target = k * snap45
      const diffDeg = Math.abs(radToDeg(theta - target))
      const axis = ((k % 4) + 4) % 4
      const allowAngle = axis === 0 || axis === 2 ? diffDeg <= 10 : diffDeg <= 7
      if (allowAngle) {
        const dir = { x: Math.cos(target), y: Math.sin(target) }
        const projectedLen = dx * dir.x + dy * dir.y
        const anglePoint: Vec2 = {
          x: quantize(anchor.x + dir.x * projectedLen, 0.5),
          y: quantize(anchor.y + dir.y * projectedLen, 0.5),
        }
        let bestRayHit: { point: Vec2; d: number } | null = null
        for (const edge of snapEdges) {
          const hit = intersectRayWithSegment(anchor, dir, edge.a, edge.b)
          if (!hit) continue
          const d = dist(hit.point, anglePoint)
          if (d <= snapRadiusCm && (!bestRayHit || d < bestRayHit.d)) {
            bestRayHit = {
              point: { x: quantize(hit.point.x, 0.1), y: quantize(hit.point.y, 0.1) },
              d,
            }
          }
        }
        if (bestRayHit) {
          return { point: bestRayHit.point, snapKind: 'edge', snapped: true }
        }
        return { point: anglePoint, snapKind: 'angle', snapped: true }
      }
    }
  }

  // 3. Nearest edge footpoint snap
  let bestEdge: { point: Vec2; d: number } | null = null
  const edgeTol = snapRadiusCm * 0.85
  for (const edge of snapEdges) {
    const hit = pointToSegmentDistance(raw, edge.a, edge.b)
    if (hit.distance <= edgeTol && (!bestEdge || hit.distance < bestEdge.d)) {
      bestEdge = {
        point: { x: quantize(hit.closest.x, 0.1), y: quantize(hit.closest.y, 0.1) },
        d: hit.distance,
      }
    }
  }
  if (bestEdge) {
    return { point: bestEdge.point, snapKind: 'edge', snapped: true }
  }

  return {
    point: { x: quantize(raw.x, freeAngle ? 0.5 : 1), y: quantize(raw.y, freeAngle ? 0.5 : 1) },
    snapKind: 'none',
    snapped: false,
  }
}

export function createItemPreviewDraft(
  catalogId: string,
  x: number,
  y: number,
  rotationDeg = 0,
): ItemPlacementDraft | null {
  const def = getCatalogItem(catalogId)
  if (!def) return null
  return {
    catalogId: def.id,
    placementType: def.placementType,
    dimensions: { ...def.defaultDimensions },
    x,
    y,
    z: def.defaultElevation ?? 0,
    rotationDeg: normalizeAngleDeg(rotationDeg),
  }
}
