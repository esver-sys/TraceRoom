import type { BomSummary, SceneDocument } from '@traceroom/schema'
import {
  getRoomPolygon,
  getRoomWalls,
  getWallRoomSide,
  isWallDivider,
} from '../floorplan/topology/queries.js'
import { polygonSignedArea, quantize } from '../geometry/math.js'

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
      if (isWallDivider(wall)) continue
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
