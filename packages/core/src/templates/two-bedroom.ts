import type { SceneDocument } from '@traceroom/schema'
import { TraceRoomEngine } from '../engine/engine.js'
import { findWallBetween } from './shared.js'

/**
 * 78㎡ 两室一厅（客餐厅虚拟分区 + 厨卫 + 双卧 + 南向飘窗）。
 */
export function createTwoBedroomDoc(): SceneDocument {
  const engine = new TraceRoomEngine()
  engine.runBatch('初始化 78㎡ 两室一厅模板', (e) => {
    e.setTitle('78㎡ 南北通透两室一厅')
    const { roomId: diningId } = e.createRectRoom({
      name: '开放餐厅',
      role: 'dining',
      x: 0,
      y: 0,
      widthCm: 360,
      depthCm: 240,
      floorColor: '#F2EBE0',
      floorPattern: 'wood_plank',
      clearExisting: true,
    })
    const { roomId: kitchenId } = e.createRectRoom({
      name: '明厨',
      role: 'kitchen',
      x: 360,
      y: 0,
      widthCm: 200,
      depthCm: 240,
      floorColor: '#E8E4DC',
      floorPattern: 'tile',
      clearExisting: false,
    })
    const { roomId: bathId } = e.createRectRoom({
      name: '干湿卫浴',
      role: 'bathroom',
      x: 560,
      y: 0,
      widthCm: 180,
      depthCm: 240,
      floorColor: '#E3E8E6',
      floorPattern: 'tile',
      clearExisting: false,
    })
    const { roomId: livingId } = e.createRectRoom({
      name: '起居客厅',
      role: 'living_room',
      x: 0,
      y: 240,
      widthCm: 740,
      depthCm: 460,
      floorColor: '#EFE7DA',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })
    const { roomId: secondBedId } = e.createRectRoom({
      name: '北向次卧',
      role: 'bedroom',
      x: 740,
      y: 0,
      widthCm: 380,
      depthCm: 370,
      floorColor: '#EEE7DC',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })
    const { roomId: masterBedId } = e.createRectRoom({
      name: '南向主卧',
      role: 'bedroom',
      x: 740,
      y: 370,
      widthCm: 380,
      depthCm: 330,
      floorColor: '#EDE5D7',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })

    // Convert dining-living partition into a virtual room divider
    const dividerId = findWallBetween(e, 0, 240, 360, 240)
    if (dividerId) e.modifyWall({ wallId: dividerId, kind: 'divider' })

    const digest = e.getDigest()
    const dining = digest.rooms.find((r) => r.id === diningId)
    const kitchen = digest.rooms.find((r) => r.id === kitchenId)
    const bath = digest.rooms.find((r) => r.id === bathId)
    const living = digest.rooms.find((r) => r.id === livingId)
    const secondBed = digest.rooms.find((r) => r.id === secondBedId)
    const masterBed = digest.rooms.find((r) => r.id === masterBedId)

    const diningNorth = dining?.walls.find((w) => w.direction === 'N')?.wallId
    if (diningNorth) {
      e.addOpening({
        wallId: diningNorth,
        catalogId: 'door_single',
        offsetCm: 75,
        width: 90,
        swing: { side: 'front', hinge: 'start' },
      })
    }

    const kitchenWest = findWallBetween(e, 360, 0, 360, 240)
    if (kitchenWest) {
      e.addOpening({ wallId: kitchenWest, catalogId: 'door_sliding', offsetCm: 140, width: 130 })
    }
    const kitchenNorth = kitchen?.walls.find((w) => w.direction === 'N')?.wallId
    if (kitchenNorth) {
      e.addOpening({
        wallId: kitchenNorth,
        catalogId: 'window_standard',
        offsetCm: 100,
        width: 110,
      })
    }

    const bathSouth = findWallBetween(e, 560, 240, 740, 240)
    if (bathSouth) {
      e.addOpening({
        wallId: bathSouth,
        catalogId: 'door_single',
        offsetCm: 90,
        width: 76,
        swing: { side: 'back', hinge: 'start' },
      })
    }

    const livingSouth = living?.walls.find((w) => w.direction === 'S')?.wallId
    if (livingSouth) {
      e.addOpening({
        wallId: livingSouth,
        catalogId: 'window_floor',
        offsetCm: 370,
        width: 300,
        height: 225,
        sillHeight: 15,
      })
    }

    const secondBedLivingWall = findWallBetween(e, 740, 240, 740, 370)
    if (secondBedLivingWall) {
      e.addOpening({
        wallId: secondBedLivingWall,
        catalogId: 'door_single',
        offsetCm: 65,
        width: 82,
        swing: { side: 'front', hinge: 'start' },
      })
    }
    const secondBedNorth = secondBed?.walls.find((w) => w.direction === 'N')?.wallId
    if (secondBedNorth) {
      e.addOpening({
        wallId: secondBedNorth,
        catalogId: 'window_standard',
        offsetCm: 190,
        width: 150,
      })
    }

    const masterBedWest = findWallBetween(e, 740, 370, 740, 700)
    if (masterBedWest) {
      e.addOpening({
        wallId: masterBedWest,
        catalogId: 'door_single',
        offsetCm: 70,
        width: 86,
        swing: { side: 'back', hinge: 'start' },
      })
    }
    const masterBedSouth = masterBed?.walls.find((w) => w.direction === 'S')?.wallId
    if (masterBedSouth) {
      e.addOpening({
        wallId: masterBedSouth,
        catalogId: 'window_bay',
        offsetCm: 190,
        width: 200,
        height: 150,
        sillHeight: 50,
        bayDepthCm: 55,
      })
    }

    // Dining furniture
    const table = e.placeAtPosition({
      catalogId: 'dining_table',
      roomId: diningId,
      x: 200,
      y: 125,
      rotationDeg: 0,
      dimensions: { width: 140, depth: 80, height: 75 },
    })
    e.placeRelativeTo({
      catalogId: 'dining_chair',
      targetItemId: table.id,
      relation: 'facing',
      gapCm: 8,
      align: 'start',
    })
    e.placeRelativeTo({
      catalogId: 'dining_chair',
      targetItemId: table.id,
      relation: 'facing',
      gapCm: 8,
      align: 'end',
    })

    // Kitchen & bath essentials + pipe shaft
    e.placeAtPosition({
      catalogId: 'pipe_shaft',
      roomId: kitchenId,
      x: 530,
      y: 30,
      rotationDeg: 0,
      dimensions: { width: 32, depth: 32, height: 280 },
    })
    const kitchenEast = kitchen?.walls.find((w) => w.direction === 'E')?.wallId
    if (kitchenEast) {
      e.placeAgainstWall({
        catalogId: 'kitchen_base',
        roomId: kitchenId,
        wallId: kitchenEast,
        align: 'end',
        offsetCm: 15,
        dimensions: { width: 150, depth: 58, height: 85 },
      })
    }
    const bathEast = bath?.walls.find((w) => w.direction === 'E')?.wallId
    if (bathEast) {
      e.placeAgainstWall({
        catalogId: 'toilet',
        roomId: bathId,
        wallId: bathEast,
        align: 'center',
        offsetCm: 0,
      })
    }
    const bathWest = bath?.walls.find((w) => w.direction === 'W')?.wallId
    if (bathWest) {
      e.placeAgainstWall({
        catalogId: 'vanity',
        roomId: bathId,
        wallId: bathWest,
        align: 'start',
        offsetCm: 20,
        dimensions: { width: 85, depth: 46, height: 82 },
      })
    }

    // Living furniture
    const livingWest = living?.walls.find((w) => w.direction === 'W')?.wallId
    if (livingWest) {
      const sofa = e.placeAgainstWall({
        catalogId: 'sofa_3seat',
        roomId: livingId,
        wallId: livingWest,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 220, depth: 90, height: 82 },
      })
      e.placeRelativeTo({
        catalogId: 'rug',
        targetItemId: sofa.id,
        relation: 'in_front_of',
        gapCm: -15,
        dimensions: { width: 230, depth: 160, height: 1.2 },
      })
      e.placeRelativeTo({
        catalogId: 'coffee_table',
        targetItemId: sofa.id,
        relation: 'in_front_of',
        gapCm: 45,
        dimensions: { width: 120, depth: 58, height: 42 },
      })
    }
    const livingTvWall = findWallBetween(e, 740, 370, 740, 700)
    if (livingTvWall) {
      e.placeAgainstWall({
        catalogId: 'tv_stand',
        roomId: livingId,
        wallId: livingTvWall,
        align: 'end',
        offsetCm: 25,
        dimensions: { width: 170, depth: 42, height: 48 },
      })
      e.placeAgainstWall({
        catalogId: 'tv_wall',
        roomId: livingId,
        wallId: livingTvWall,
        align: 'end',
        offsetCm: 40,
      })
    }

    // Master bedroom
    const masterEast = masterBed?.walls.find((w) => w.direction === 'E')?.wallId
    if (masterEast) {
      const bed = e.placeAgainstWall({
        catalogId: 'bed_double',
        roomId: masterBedId,
        wallId: masterEast,
        align: 'center',
        offsetCm: 20,
        dimensions: { width: 165, depth: 200, height: 96 },
      })
      e.placeRelativeTo({
        catalogId: 'nightstand',
        targetItemId: bed.id,
        relation: 'right_of',
        gapCm: 6,
        dimensions: { width: 42, depth: 38, height: 52 },
      })
    }
    const masterNorth = masterBed?.walls.find((w) => w.direction === 'N')?.wallId
    if (masterNorth) {
      e.placeAgainstWall({
        catalogId: 'wardrobe',
        roomId: masterBedId,
        wallId: masterNorth,
        align: 'start',
        offsetCm: 15,
        dimensions: { width: 150, depth: 56, height: 220 },
      })
    }

    // Second bedroom
    const secondEast = secondBed?.walls.find((w) => w.direction === 'E')?.wallId
    if (secondEast) {
      e.placeAgainstWall({
        catalogId: 'bed_single',
        roomId: secondBedId,
        wallId: secondEast,
        align: 'start',
        offsetCm: 20,
        dimensions: { width: 115, depth: 195, height: 90 },
      })
    }
    const secondSouth = secondBed?.walls.find((w) => w.direction === 'S')?.wallId
    if (secondSouth) {
      const desk = e.placeAgainstWall({
        catalogId: 'desk',
        roomId: secondBedId,
        wallId: secondSouth,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 120, depth: 58, height: 75 },
      })
      e.placeRelativeTo({
        catalogId: 'office_chair',
        targetItemId: desk.id,
        relation: 'facing',
        gapCm: 12,
      })
    }
  })
  return engine.getDocument()
}
