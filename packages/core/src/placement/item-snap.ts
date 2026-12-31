import type { SceneDocument, SceneItem } from '@traceroom/schema'
import {
  type WallGeometry,
  findRoomContainingPoint,
  getWallGeometry,
  isWallDivider,
} from '../floorplan/topology/queries.js'
import {
  EPSILON,
  type Vec2,
  frontVectorToRotationDeg,
  getOrientedBoxCorners,
  localToWorld2D,
  normalizeAngleDeg,
  quantize,
} from '../geometry/math.js'
import type { SnapGuideLine } from './draft.js'
import type { ItemPlacementDraft } from './draft.js'
import type { SnapItemOptions } from './draft.js'
import type { SnappedItemResult } from './draft.js'
import { isSurfaceHostItem } from './draft.js'
import { clamp } from './placement-geometry.js'
import { zRangesOverlap } from './placement-geometry.js'
import { isAxisAlignedDeg } from './placement-geometry.js'
import { axisHalfExtents } from './placement-geometry.js'
import { projectedHalfExtent } from './placement-geometry.js'
import { checkPlacementIssues } from './placement-issues.js'
import { surfaceOffset } from './surface.js'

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
    if (isWallDivider(w)) continue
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
