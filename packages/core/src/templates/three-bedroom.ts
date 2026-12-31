import type { SceneDocument } from '@traceroom/schema'
import { TraceRoomEngine } from '../engine/engine.js'
import { findWallBetween } from './shared.js'

/**
 * 108㎡ 三室两厅（入户双开门 + 客餐厅虚拟分区 + 三卧 + 独立书房 + 厨卫）。
 */
export function createThreeBedroomDoc(): SceneDocument {
  const engine = new TraceRoomEngine()
  engine.runBatch('初始化 108㎡ 三室两厅模板', (e) => {
    e.setTitle('108㎡ 舒居三室两厅')
    const { roomId: diningId } = e.createRectRoom({
      name: '入户餐厅',
      role: 'dining',
      x: 380,
      y: 0,
      widthCm: 480,
      depthCm: 360,
      floorColor: '#F2EBE0',
      floorPattern: 'wood_plank',
      clearExisting: true,
    })
    const { roomId: livingId } = e.createRectRoom({
      name: '宽厅起居',
      role: 'living_room',
      x: 380,
      y: 360,
      widthCm: 480,
      depthCm: 500,
      floorColor: '#EFE7DA',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })
    const { roomId: kitchenId } = e.createRectRoom({
      name: '明厨',
      role: 'kitchen',
      x: 0,
      y: 0,
      widthCm: 380,
      depthCm: 260,
      floorColor: '#E8E4DC',
      floorPattern: 'tile',
      clearExisting: false,
    })
    const { roomId: studyId } = e.createRectRoom({
      name: '独立书房',
      role: 'study',
      x: 0,
      y: 260,
      widthCm: 380,
      depthCm: 280,
      floorColor: '#F0EAE0',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })
    const { roomId: southBedId } = e.createRectRoom({
      name: '南次卧',
      role: 'bedroom',
      x: 0,
      y: 540,
      widthCm: 380,
      depthCm: 320,
      floorColor: '#EEE7DC',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })
    const { roomId: bathId } = e.createRectRoom({
      name: '公卫',
      role: 'bathroom',
      x: 860,
      y: 0,
      widthCm: 400,
      depthCm: 240,
      floorColor: '#E3E8E6',
      floorPattern: 'tile',
      clearExisting: false,
    })
    const { roomId: northBedId } = e.createRectRoom({
      name: '北次卧',
      role: 'bedroom',
      x: 860,
      y: 240,
      widthCm: 400,
      depthCm: 260,
      floorColor: '#EEE7DC',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })
    const { roomId: masterBedId } = e.createRectRoom({
      name: '南向主卧',
      role: 'bedroom',
      x: 860,
      y: 500,
      widthCm: 400,
      depthCm: 360,
      floorColor: '#EDE5D7',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })

    const dividerId = findWallBetween(e, 380, 360, 860, 360)
    if (dividerId) e.modifyWall({ wallId: dividerId, kind: 'divider' })

    const digest = e.getDigest()
    const dining = digest.rooms.find((r) => r.id === diningId)
    const living = digest.rooms.find((r) => r.id === livingId)
    const kitchen = digest.rooms.find((r) => r.id === kitchenId)
    const study = digest.rooms.find((r) => r.id === studyId)
    const southBed = digest.rooms.find((r) => r.id === southBedId)
    const bath = digest.rooms.find((r) => r.id === bathId)
    const northBed = digest.rooms.find((r) => r.id === northBedId)
    const masterBed = digest.rooms.find((r) => r.id === masterBedId)

    // Entry double door & living floor window
    const diningNorth = dining?.walls.find((w) => w.direction === 'N')?.wallId
    if (diningNorth) {
      e.addOpening({
        wallId: diningNorth,
        catalogId: 'door_double',
        offsetCm: 240,
        width: 150,
        swing: { side: 'front', hinge: 'start' },
      })
    }
    const livingSouth = living?.walls.find((w) => w.direction === 'S')?.wallId
    if (livingSouth) {
      e.addOpening({
        wallId: livingSouth,
        catalogId: 'window_floor',
        offsetCm: 240,
        width: 280,
        height: 225,
        sillHeight: 15,
      })
    }

    // Interior doors & exterior windows
    const kitchenEast = findWallBetween(e, 380, 0, 380, 260)
    if (kitchenEast)
      e.addOpening({ wallId: kitchenEast, catalogId: 'door_sliding', offsetCm: 150, width: 140 })
    const kitchenWest = kitchen?.walls.find((w) => w.direction === 'W')?.wallId
    if (kitchenWest)
      e.addOpening({ wallId: kitchenWest, catalogId: 'window_standard', offsetCm: 130, width: 130 })

    const studyEast = findWallBetween(e, 380, 360, 380, 540)
    if (studyEast) {
      e.addOpening({
        wallId: studyEast,
        catalogId: 'door_single',
        offsetCm: 90,
        width: 84,
        swing: { side: 'back', hinge: 'start' },
      })
    }
    const studyWest = study?.walls.find((w) => w.direction === 'W')?.wallId
    if (studyWest)
      e.addOpening({ wallId: studyWest, catalogId: 'window_standard', offsetCm: 140, width: 140 })

    const southBedEast = findWallBetween(e, 380, 540, 380, 860)
    if (southBedEast) {
      e.addOpening({
        wallId: southBedEast,
        catalogId: 'door_single',
        offsetCm: 75,
        width: 86,
        swing: { side: 'back', hinge: 'start' },
      })
    }
    const southBedSouth = southBed?.walls.find((w) => w.direction === 'S')?.wallId
    if (southBedSouth)
      e.addOpening({
        wallId: southBedSouth,
        catalogId: 'window_standard',
        offsetCm: 190,
        width: 160,
      })

    const bathWest = findWallBetween(e, 860, 0, 860, 240)
    if (bathWest) {
      e.addOpening({
        wallId: bathWest,
        catalogId: 'door_single',
        offsetCm: 150,
        width: 80,
        swing: { side: 'front', hinge: 'end' },
      })
    }
    const bathNorth = bath?.walls.find((w) => w.direction === 'N')?.wallId
    if (bathNorth)
      e.addOpening({ wallId: bathNorth, catalogId: 'window_standard', offsetCm: 200, width: 100 })

    const northBedWest = findWallBetween(e, 860, 360, 860, 500)
    if (northBedWest) {
      e.addOpening({
        wallId: northBedWest,
        catalogId: 'door_single',
        offsetCm: 70,
        width: 84,
        swing: { side: 'front', hinge: 'start' },
      })
    }
    const northBedEast = northBed?.walls.find((w) => w.direction === 'E')?.wallId
    if (northBedEast)
      e.addOpening({
        wallId: northBedEast,
        catalogId: 'window_standard',
        offsetCm: 130,
        width: 140,
      })

    const masterWest = findWallBetween(e, 860, 500, 860, 860)
    if (masterWest) {
      e.addOpening({
        wallId: masterWest,
        catalogId: 'door_single',
        offsetCm: 75,
        width: 88,
        swing: { side: 'back', hinge: 'start' },
      })
    }
    const masterSouth = masterBed?.walls.find((w) => w.direction === 'S')?.wallId
    if (masterSouth) {
      e.addOpening({
        wallId: masterSouth,
        catalogId: 'window_bay',
        offsetCm: 200,
        width: 220,
        height: 150,
        sillHeight: 50,
        bayDepthCm: 55,
      })
    }

    // Core furniture across key spaces
    const diningTable = e.placeAtPosition({
      catalogId: 'dining_table',
      roomId: diningId,
      x: 620,
      y: 230,
      rotationDeg: 0,
      dimensions: { width: 160, depth: 85, height: 75 },
    })
    e.placeRelativeTo({
      catalogId: 'dining_chair',
      targetItemId: diningTable.id,
      relation: 'facing',
      gapCm: 8,
      align: 'start',
    })
    e.placeRelativeTo({
      catalogId: 'dining_chair',
      targetItemId: diningTable.id,
      relation: 'facing',
      gapCm: 8,
      align: 'end',
    })

    const livingEast = findWallBetween(e, 860, 500, 860, 860)
    if (livingEast) {
      const sofa = e.placeAgainstWall({
        catalogId: 'sofa_3seat',
        roomId: livingId,
        wallId: livingEast,
        align: 'end',
        offsetCm: 20,
        dimensions: { width: 210, depth: 90, height: 82 },
      })
      e.placeRelativeTo({
        catalogId: 'coffee_table',
        targetItemId: sofa.id,
        relation: 'in_front_of',
        gapCm: 45,
      })
    }
    const livingWest = findWallBetween(e, 380, 540, 380, 860)
    if (livingWest) {
      e.placeAgainstWall({
        catalogId: 'tv_stand',
        roomId: livingId,
        wallId: livingWest,
        align: 'end',
        offsetCm: 25,
        dimensions: { width: 180, depth: 42, height: 48 },
      })
    }

    const masterEast = masterBed?.walls.find((w) => w.direction === 'E')?.wallId
    if (masterEast) {
      const bed = e.placeAgainstWall({
        catalogId: 'bed_double',
        roomId: masterBedId,
        wallId: masterEast,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 180, depth: 200, height: 96 },
      })
      e.placeRelativeTo({
        catalogId: 'nightstand',
        targetItemId: bed.id,
        relation: 'left_of',
        gapCm: 6,
        dimensions: { width: 45, depth: 40, height: 52 },
      })
    }

    const studyNorth = study?.walls.find((w) => w.direction === 'N')?.wallId
    if (studyNorth) {
      const desk = e.placeAgainstWall({
        catalogId: 'desk',
        roomId: studyId,
        wallId: studyNorth,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 140, depth: 62, height: 75 },
      })
      e.placeRelativeTo({
        catalogId: 'office_chair',
        targetItemId: desk.id,
        relation: 'facing',
        gapCm: 14,
      })
    }

    const southBedWest = southBed?.walls.find((w) => w.direction === 'W')?.wallId
    if (southBedWest) {
      e.placeAgainstWall({
        catalogId: 'bed_single',
        roomId: southBedId,
        wallId: southBedWest,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 120, depth: 195, height: 90 },
      })
    }

    e.placeAtPosition({
      catalogId: 'pipe_shaft',
      roomId: bathId,
      x: 1230,
      y: 30,
      rotationDeg: 0,
      dimensions: { width: 34, depth: 34, height: 280 },
    })
    const bathEast = bath?.walls.find((w) => w.direction === 'E')?.wallId
    if (bathEast) {
      e.placeAgainstWall({
        catalogId: 'toilet',
        roomId: bathId,
        wallId: bathEast,
        align: 'end',
        offsetCm: 20,
      })
    }
    const bathSouth = bath?.walls.find((w) => w.direction === 'S')?.wallId
    if (bathSouth) {
      e.placeAgainstWall({
        catalogId: 'vanity',
        roomId: bathId,
        wallId: bathSouth,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 110, depth: 48, height: 82 },
      })
    }
  })
  return engine.getDocument()
}
