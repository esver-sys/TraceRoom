import type { SceneDigest, SceneDocument, WallDigest } from '@traceroom/schema'
import { validateLayout } from '../audit/validator.js'
import { computeWallFreeSegments } from '../floorplan/topology/free-segments.js'
import {
  classifyWallDirection,
  getRoomPolygon,
  getRoomWalls,
  getWallRoomSide,
} from '../floorplan/topology/queries.js'
import { polygonBounds, polygonPerimeter, polygonSignedArea, quantize } from '../geometry/math.js'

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
        kind: wall.kind,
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
