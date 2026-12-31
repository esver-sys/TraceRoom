import type { SceneDocument } from '@traceroom/schema'
import { TraceRoomEngine } from '../engine/engine.js'

/**
 * Starter 45㎡ architectural studio (起居室 + 独立卧室), pre-laid out using semantic commands
 * with no blocking errors. Catalog clearance suggestions remain visible for review.
 */
export function createStarterStudioDoc(): SceneDocument {
  const engine = new TraceRoomEngine()
  engine.runBatch('初始化 45㎡ 白描示范户型', (e) => {
    e.setTitle('45㎡ 素纸一居室示范')
    const { roomId: livingId } = e.createRectRoom({
      name: '起居客厅',
      role: 'living_room',
      x: 0,
      y: 0,
      widthCm: 520,
      depthCm: 440,
      floorColor: '#EFE7DA',
      floorPattern: 'wood_plank',
      clearExisting: true,
    })
    const { roomId: bedId } = e.createRectRoom({
      name: '静谧主卧',
      role: 'bedroom',
      x: 520,
      y: 0,
      widthCm: 380,
      depthCm: 440,
      floorColor: '#EDE5D7',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })

    const digest = e.getDigest()
    const living = digest.rooms.find((r) => r.id === livingId)
    const bedroom = digest.rooms.find((r) => r.id === bedId)
    if (!living || !bedroom) return

    const livingNorth = living.walls.find((w) => w.direction === 'N')?.wallId
    const livingSouth = living.walls.find((w) => w.direction === 'S')?.wallId
    const livingWest = living.walls.find((w) => w.direction === 'W')?.wallId
    const sharedWall = living.walls.find((w) => w.direction === 'E')?.wallId
    const bedNorth = bedroom.walls.find((w) => w.direction === 'N')?.wallId
    const bedEast = bedroom.walls.find((w) => w.direction === 'E')?.wallId
    const bedSouth = bedroom.walls.find((w) => w.direction === 'S')?.wallId

    // Windows & doors
    if (livingSouth) {
      e.addOpening({
        wallId: livingSouth,
        catalogId: 'window_floor',
        offsetCm: 260,
        width: 240,
        height: 220,
        sillHeight: 15,
      })
    }
    if (livingNorth) {
      e.addOpening({
        wallId: livingNorth,
        catalogId: 'door_single',
        offsetCm: 95,
        width: 90,
        swing: { side: 'front', hinge: 'start' },
      })
    }
    if (sharedWall) {
      e.addOpening({
        wallId: sharedWall,
        catalogId: 'door_single',
        offsetCm: 360,
        width: 84,
        swing: { side: 'back', hinge: 'end' },
      })
    }
    if (bedSouth) {
      e.addOpening({
        wallId: bedSouth,
        catalogId: 'window_standard',
        offsetCm: 190,
        width: 170,
        height: 145,
        sillHeight: 90,
      })
    }

    // Living room layout (livingWest runs South->North, so negative offset shifts South, leaving a clean North entry foyer)
    if (livingWest) {
      const sofa = e.placeAgainstWall({
        catalogId: 'sofa_3seat',
        roomId: livingId,
        wallId: livingWest,
        align: 'center',
        offsetCm: -45,
        dimensions: { width: 210, depth: 88, height: 82 },
      })
      e.placeAgainstWall({
        catalogId: 'wall_art',
        roomId: livingId,
        wallId: livingWest,
        align: 'center',
        offsetCm: -45,
      })
      e.placeRelativeTo({
        catalogId: 'rug',
        targetItemId: sofa.id,
        relation: 'in_front_of',
        gapCm: -18,
        dimensions: { width: 220, depth: 155, height: 1.2 },
      })
      e.placeRelativeTo({
        catalogId: 'coffee_table',
        targetItemId: sofa.id,
        relation: 'in_front_of',
        gapCm: 42,
        dimensions: { width: 112, depth: 56, height: 42 },
      })
    }

    if (sharedWall) {
      e.placeAgainstWall({
        catalogId: 'tv_stand',
        roomId: livingId,
        wallId: sharedWall,
        align: 'start',
        offsetCm: 115,
        dimensions: { width: 170, depth: 40, height: 48 },
      })
      e.placeAgainstWall({
        catalogId: 'tv_wall',
        roomId: livingId,
        wallId: sharedWall,
        align: 'start',
        offsetCm: 128,
      })
    }

    if (livingNorth) {
      const dining = e.placeAtPosition({
        catalogId: 'dining_table',
        roomId: livingId,
        x: 345,
        y: 80,
        rotationDeg: 0,
        dimensions: { width: 130, depth: 74, height: 75 },
      })
      e.placeRelativeTo({
        catalogId: 'dining_chair',
        targetItemId: dining.id,
        relation: 'facing',
        gapCm: 8,
        align: 'start',
      })
      e.placeRelativeTo({
        catalogId: 'dining_chair',
        targetItemId: dining.id,
        relation: 'facing',
        gapCm: 8,
        align: 'end',
      })
    }

    e.placeAtPosition({
      catalogId: 'plant_pot',
      roomId: livingId,
      x: 472,
      y: 52,
      rotationDeg: 0,
    })

    // Bedroom layout
    if (bedNorth) {
      const bed = e.placeAgainstWall({
        catalogId: 'bed_double',
        roomId: bedId,
        wallId: bedNorth,
        align: 'center',
        offsetCm: 28,
        dimensions: { width: 165, depth: 200, height: 96 },
      })
      const nsLeft = e.placeRelativeTo({
        catalogId: 'nightstand',
        targetItemId: bed.id,
        relation: 'left_of',
        gapCm: 6,
        dimensions: { width: 42, depth: 38, height: 52 },
      })
      e.placeRelativeTo({
        catalogId: 'lamp_table',
        targetItemId: nsLeft.id,
        relation: 'on_top_of',
        gapCm: 0,
      })
      e.placeRelativeTo({
        catalogId: 'nightstand',
        targetItemId: bed.id,
        relation: 'right_of',
        gapCm: 6,
        dimensions: { width: 42, depth: 38, height: 52 },
      })
    }

    if (sharedWall) {
      e.placeAgainstWall({
        catalogId: 'wardrobe',
        roomId: bedId,
        wallId: sharedWall,
        align: 'start',
        offsetCm: 20,
        dimensions: { width: 155, depth: 54, height: 220 },
      })
    }

    if (bedEast) {
      const desk = e.placeAgainstWall({
        catalogId: 'desk',
        roomId: bedId,
        wallId: bedEast,
        align: 'end',
        offsetCm: 25,
        dimensions: { width: 130, depth: 60, height: 75 },
      })
      e.placeRelativeTo({
        catalogId: 'monitor_setup',
        targetItemId: desk.id,
        relation: 'on_top_of',
        gapCm: 0,
      })
      e.placeRelativeTo({
        catalogId: 'office_chair',
        targetItemId: desk.id,
        relation: 'facing',
        gapCm: 14,
      })
    }
  })
  return engine.getDocument()
}
