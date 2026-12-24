import type { BomSummary, SceneDigest, SceneDocument, WallDigest } from '@traceroom/schema'
import { polygonBounds, polygonPerimeter, polygonSignedArea, quantize } from './math.js'
import {
  computeWallFreeSegments,
  getRoomPolygon,
  getRoomWalls,
  getWallRoomSide,
} from './topology.js'
import { validateLayout } from './validator.js'

function classifyWallDirection(
  inwardX: number,
  inwardY: number,
): 'N' | 'S' | 'E' | 'W' | 'DIAGONAL' {
  // If inward normal points South (+Y), the wall sits on the North side of the room
  if (Math.abs(inwardY) >= 0.85) {
    return inwardY > 0 ? 'N' : 'S'
  }
  if (Math.abs(inwardX) >= 0.85) {
    return inwardX > 0 ? 'W' : 'E'
  }
  return 'DIAGONAL'
}

export function buildSceneDigest(doc: SceneDocument, filterRoomId?: string): SceneDigest {
  const targetRooms = filterRoomId
    ? doc.floorplan.rooms.filter((r) => r.id === filterRoomId)
    : doc.floorplan.rooms

  let totalAreaSqm = 0
  const roomDigests = targetRooms.map((room) => {
    const poly = getRoomPolygon(doc, room)
    const areaSqm = quantize(Math.abs(polygonSignedArea(poly)) / 10000, 0.01)
    const perimeterCm = quantize(polygonPerimeter(poly), 0.1)
    const bounds = polygonBounds(poly)
    totalAreaSqm += areaSqm

    const roomWalls = getRoomWalls(doc, room)
    const wallDigests: WallDigest[] = []
    for (const wall of roomWalls) {
      const sideInfo = getWallRoomSide(doc, wall.id, room.id)
      if (!sideInfo) continue
      const openings = doc.openings
        .filter((op) => op.wallId === wall.id)
        .map((op) => ({
          id: op.id,
          catalogId: op.catalogId,
          startCm: quantize(op.offsetCm - op.width / 2, 0.5),
          endCm: quantize(op.offsetCm + op.width / 2, 0.5),
        }))
      wallDigests.push({
        start: { ...sideInfo.geom.start },
        end: { ...sideInfo.geom.end },
        wallId: wall.id,
        side: sideInfo.side,
        direction: classifyWallDirection(sideInfo.inwardNormal.x, sideInfo.inwardNormal.y),
        lengthCm: quantize(sideInfo.geom.length, 0.5),
        openings,
        freeSegments: computeWallFreeSegments(doc, room.id, wall.id),
      })
    }

    return {
      id: room.id,
      name: room.name,
      role: room.role,
      areaSqm,
      perimeterCm,
      boundsCm: {
        minX: quantize(bounds.minX, 0.1),
        minY: quantize(bounds.minY, 0.1),
        maxX: quantize(bounds.maxX, 0.1),
        maxY: quantize(bounds.maxY, 0.1),
        width: quantize(bounds.width, 0.1),
        depth: quantize(bounds.depth, 0.1),
      },
      walls: wallDigests,
      itemIds: doc.items.filter((i) => i.roomId === room.id).map((i) => i.id),
    }
  })

  const visibleItems = filterRoomId ? doc.items.filter((i) => i.roomId === filterRoomId) : doc.items

  return {
    title: doc.meta.title,
    theme: doc.meta.theme,
    totalAreaSqm: quantize(totalAreaSqm, 0.01),
    rooms: roomDigests,
    items: visibleItems.map((i) => ({
      id: i.id,
      catalogId: i.catalogId,
      name: i.name,
      placementType: i.placementType,
      roomId: i.roomId,
      x: quantize(i.transform.x, 0.1),
      y: quantize(i.transform.y, 0.1),
      z: quantize(i.transform.z, 0.1),
      rotationDeg: quantize(i.transform.rotationDeg, 0.1),
      width: quantize(i.dimensions.width, 0.1),
      depth: quantize(i.dimensions.depth, 0.1),
      height: quantize(i.dimensions.height, 0.1),
      host: i.host,
    })),
    issues: validateLayout(doc, filterRoomId),
  }
}

export function buildBomSummary(doc: SceneDocument): BomSummary {
  let totalFloorAreaSqm = 0
  let totalNetWallAreaSqm = 0

  const rooms = doc.floorplan.rooms.map((room) => {
    const poly = getRoomPolygon(doc, room)
    const floorAreaSqm = quantize(Math.abs(polygonSignedArea(poly)) / 10000, 0.01)
    const walls = getRoomWalls(doc, room)
    let grossWallCm2 = 0
    let openingDeductCm2 = 0

    for (const wall of walls) {
      const sideInfo = getWallRoomSide(doc, wall.id, room.id)
      if (!sideInfo) continue
      grossWallCm2 += sideInfo.geom.length * wall.height
      for (const op of doc.openings) {
        if (op.wallId === wall.id) {
          openingDeductCm2 += op.width * op.height
        }
      }
    }

    const netWallAreaSqm = quantize(Math.max(0, grossWallCm2 - openingDeductCm2) / 10000, 0.01)
    totalFloorAreaSqm += floorAreaSqm
    totalNetWallAreaSqm += netWallAreaSqm

    return {
      roomId: room.id,
      name: room.name,
      floorAreaSqm,
      netWallAreaSqm,
    }
  })

  const grouped = new Map<
    string,
    { catalogId: string; name: string; count: number; dimensionsListCm: string[] }
  >()
  for (const item of doc.items) {
    const key = `${item.catalogId}|${item.name}`
    const dimLabel = `${Math.round(item.dimensions.width)}×${Math.round(item.dimensions.depth)}×${Math.round(item.dimensions.height)}cm`
    const existing = grouped.get(key)
    if (existing) {
      existing.count++
      existing.dimensionsListCm.push(dimLabel)
    } else {
      grouped.set(key, {
        catalogId: item.catalogId,
        name: item.name,
        count: 1,
        dimensionsListCm: [dimLabel],
      })
    }
  }

  return {
    totalFloorAreaSqm: quantize(totalFloorAreaSqm, 0.01),
    totalNetWallAreaSqm: quantize(totalNetWallAreaSqm, 0.01),
    rooms,
    items: Array.from(grouped.values()),
  }
}
