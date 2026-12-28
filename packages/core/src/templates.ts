import { getCatalogItem } from '@traceroom/catalog'
import type { SceneDocument, WallDigest } from '@traceroom/schema'
import { TraceRoomEngine } from './engine.js'
import { quantize } from './math.js'
import { getWallGeometry } from './topology.js'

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

export function createBlankRoomDoc(): SceneDocument {
  const engine = new TraceRoomEngine()
  engine.runBatch('初始化空白标准房间', (e) => {
    e.setTitle('空白白描房间')
    const { roomId } = e.createRectRoom({
      name: '主空间',
      role: 'living_room',
      x: 0,
      y: 0,
      widthCm: 500,
      depthCm: 400,
      clearExisting: true,
    })
    const room = e.getDigest().rooms.find((r) => r.id === roomId)
    const south = room?.walls.find((w) => w.direction === 'S')?.wallId
    const north = room?.walls.find((w) => w.direction === 'N')?.wallId
    if (south) {
      e.addOpening({ wallId: south, catalogId: 'window_standard', offsetCm: 250, width: 180 })
    }
    if (north) {
      e.addOpening({ wallId: north, catalogId: 'door_single', offsetCm: 95, width: 90 })
    }
  })
  return engine.getDocument()
}

export type StarterTemplateId =
  | 'studio'
  | 'blank'
  | 'two_bedroom'
  | 'three_bedroom'
  | 'open_l_plan'
  | 'compact_loft'

export interface StarterTemplateMeta {
  id: StarterTemplateId
  name: string
  subtitle: string
  create: () => SceneDocument
}

function findWallBetween(
  engine: TraceRoomEngine,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string | undefined {
  const doc = engine.getDocument()
  const cornerMap = new Map(doc.floorplan.corners.map((c) => [c.id, c]))
  return doc.floorplan.walls.find((w) => {
    const a = cornerMap.get(w.startId)
    const b = cornerMap.get(w.endId)
    if (!a || !b) return false
    return (
      (Math.hypot(a.x - x1, a.y - y1) < 2 && Math.hypot(b.x - x2, b.y - y2) < 2) ||
      (Math.hypot(a.x - x2, a.y - y2) < 2 && Math.hypot(b.x - x1, b.y - y1) < 2)
    )
  })?.id
}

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

/**
 * 62㎡ L 型开放客餐厅（含真实凹多边形起居区、哑口门洞、虚拟分区线、承重柱与外挑飘窗）。
 */
export function createOpenLPlanDoc(): SceneDocument {
  const engine = new TraceRoomEngine()
  engine.runBatch('初始化 62㎡ L 型开放客餐厅模板', (e) => {
    e.setTitle('62㎡ L 型开放客餐厅')
    // Concave L-shaped living/dining perimeter
    e.addWall(0, 0, 600, 0, { thickness: 18, isStructural: true })
    e.addWall(600, 0, 600, 720, { thickness: 14 })
    e.addWall(600, 720, 320, 720, { thickness: 18, isStructural: true })
    e.addWall(320, 720, 320, 420, { thickness: 18, isStructural: true })
    e.addWall(320, 420, 0, 420, { thickness: 18, isStructural: true })
    e.addWall(0, 420, 0, 0, { thickness: 18, isStructural: true })

    // Right wing: open study (north, separated by divider) + bedroom (south, archway + bay window)
    e.addWall(600, 0, 960, 0, { thickness: 18, isStructural: true })
    e.addWall(960, 0, 960, 280, { thickness: 18, isStructural: true })
    e.addWall(960, 280, 600, 280, { thickness: 14 })
    e.addWall(960, 280, 960, 720, { thickness: 18, isStructural: true })
    e.addWall(960, 720, 600, 720, { thickness: 18, isStructural: true })

    // Convert upper shared wall (600,0)->(600,280) into a virtual divider for open study
    const studyDivider = findWallBetween(e, 600, 0, 600, 280)
    if (studyDivider) e.modifyWall({ wallId: studyDivider, kind: 'divider' })

    const digest = e.getDigest()
    const living = digest.rooms.find((r) => r.boundsCm.minX < 10 && r.boundsCm.maxY > 700)
    const study = digest.rooms.find((r) => r.boundsCm.minX > 590 && r.boundsCm.maxY < 300)
    const bedroom = digest.rooms.find((r) => r.boundsCm.minX > 590 && r.boundsCm.maxY > 700)

    if (living) {
      e.updateRoomStyle({
        roomId: living.id,
        name: 'L 型客餐厅',
        role: 'living_room',
        floorColor: '#EFE7DA',
        floorPattern: 'wood_plank',
      })
    }
    if (study) {
      e.updateRoomStyle({
        roomId: study.id,
        name: '开放书房角',
        role: 'study',
        floorColor: '#F3EDE2',
        floorPattern: 'wood_plank',
      })
    }
    if (bedroom) {
      e.updateRoomStyle({
        roomId: bedroom.id,
        name: '阳光主卧',
        role: 'bedroom',
        floorColor: '#EDE5D7',
        floorPattern: 'wood_plank',
      })
    }

    const northWall = findWallBetween(e, 0, 0, 600, 0)
    if (northWall) {
      e.addOpening({
        wallId: northWall,
        catalogId: 'door_single',
        offsetCm: 90,
        width: 90,
        swing: { side: 'front', hinge: 'start' },
      })
    }
    const westWall = findWallBetween(e, 0, 420, 0, 0)
    if (westWall) {
      e.addOpening({
        wallId: westWall,
        catalogId: 'window_floor',
        offsetCm: 210,
        width: 220,
        height: 220,
        sillHeight: 15,
      })
    }
    const livingSouth = findWallBetween(e, 600, 720, 320, 720)
    if (livingSouth) {
      e.addOpening({ wallId: livingSouth, catalogId: 'window_standard', offsetCm: 140, width: 160 })
    }
    const bedDividerWall = findWallBetween(e, 600, 280, 600, 720)
    if (bedDividerWall) {
      e.addOpening({ wallId: bedDividerWall, catalogId: 'door_arch', offsetCm: 110, width: 120 })
    }
    const bedSouth = findWallBetween(e, 960, 720, 600, 720)
    if (bedSouth) {
      e.addOpening({
        wallId: bedSouth,
        catalogId: 'window_bay',
        offsetCm: 180,
        width: 200,
        height: 150,
        sillHeight: 50,
        bayDepthCm: 55,
      })
    }
    const studyEast = findWallBetween(e, 960, 0, 960, 280)
    if (studyEast) {
      e.addOpening({ wallId: studyEast, catalogId: 'window_standard', offsetCm: 140, width: 150 })
    }

    // Structural pillar at inner L-turn + furniture
    if (living) {
      e.placeAtPosition({
        catalogId: 'structural_pillar',
        roomId: living.id,
        x: 346,
        y: 394,
        rotationDeg: 0,
        dimensions: { width: 42, depth: 42, height: 280 },
      })
      const diningTable = e.placeAtPosition({
        catalogId: 'dining_table',
        roomId: living.id,
        x: 380,
        y: 145,
        rotationDeg: 0,
        dimensions: { width: 140, depth: 80, height: 75 },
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

      const sofa = e.placeAtPosition({
        catalogId: 'sofa_3seat',
        roomId: living.id,
        x: 165,
        y: 345,
        rotationDeg: 180,
        dimensions: { width: 200, depth: 86, height: 82 },
      })
      e.placeRelativeTo({
        catalogId: 'coffee_table',
        targetItemId: sofa.id,
        relation: 'in_front_of',
        gapCm: 42,
      })
    }
    if (study) {
      const studyNorth = findWallBetween(e, 600, 0, 960, 0)
      if (studyNorth) {
        const desk = e.placeAgainstWall({
          catalogId: 'desk',
          roomId: study.id,
          wallId: studyNorth,
          align: 'center',
          offsetCm: 0,
          dimensions: { width: 145, depth: 62, height: 75 },
        })
        e.placeRelativeTo({
          catalogId: 'office_chair',
          targetItemId: desk.id,
          relation: 'facing',
          gapCm: 14,
        })
      }
    }
    if (bedroom) {
      const bedEast = findWallBetween(e, 960, 280, 960, 720)
      if (bedEast) {
        const bed = e.placeAgainstWall({
          catalogId: 'bed_double',
          roomId: bedroom.id,
          wallId: bedEast,
          align: 'center',
          offsetCm: 20,
          dimensions: { width: 165, depth: 200, height: 96 },
        })
        e.placeRelativeTo({
          catalogId: 'nightstand',
          targetItemId: bed.id,
          relation: 'left_of',
          gapCm: 6,
        })
      }
    }
  })
  return engine.getDocument()
}

/**
 * 32㎡ 紧凑单身开间（虚拟分区线划分玄关、起居办公与睡眠飘窗区）。
 */
export function createCompactLoftDoc(): SceneDocument {
  const engine = new TraceRoomEngine()
  engine.runBatch('初始化 32㎡ 紧凑开间模板', (e) => {
    e.setTitle('32㎡ 紧凑单身开间')
    const { roomId: entryId } = e.createRectRoom({
      name: '玄关餐厨',
      role: 'hallway',
      x: 0,
      y: 0,
      widthCm: 240,
      depthCm: 220,
      floorColor: '#E9E4DA',
      floorPattern: 'tile',
      clearExisting: true,
    })
    const { roomId: bathId } = e.createRectRoom({
      name: '独立卫浴',
      role: 'bathroom',
      x: 0,
      y: 220,
      widthCm: 240,
      depthCm: 220,
      floorColor: '#E3E8E6',
      floorPattern: 'tile',
      clearExisting: false,
    })
    const { roomId: livingId } = e.createRectRoom({
      name: '起居办公区',
      role: 'living_room',
      x: 240,
      y: 0,
      widthCm: 240,
      depthCm: 440,
      floorColor: '#EFE7DA',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })
    const { roomId: sleepId } = e.createRectRoom({
      name: '睡眠飘窗区',
      role: 'bedroom',
      x: 480,
      y: 0,
      widthCm: 240,
      depthCm: 440,
      floorColor: '#EDE5D7',
      floorPattern: 'wood_plank',
      clearExisting: false,
    })

    const div1 = findWallBetween(e, 240, 0, 240, 220)
    const div2 = findWallBetween(e, 480, 0, 480, 440)
    if (div1) e.modifyWall({ wallId: div1, kind: 'divider' })
    if (div2) e.modifyWall({ wallId: div2, kind: 'divider' })

    const entryWest = findWallBetween(e, 0, 0, 0, 220)
    if (entryWest) {
      e.addOpening({
        wallId: entryWest,
        catalogId: 'door_single',
        offsetCm: 110,
        width: 88,
        swing: { side: 'back', hinge: 'start' },
      })
    }
    const bathEast = findWallBetween(e, 240, 220, 240, 440)
    if (bathEast) {
      e.addOpening({
        wallId: bathEast,
        catalogId: 'door_single',
        offsetCm: 70,
        width: 76,
        swing: { side: 'front', hinge: 'start' },
      })
    }
    const sleepEast = findWallBetween(e, 720, 0, 720, 440)
    if (sleepEast) {
      e.addOpening({
        wallId: sleepEast,
        catalogId: 'window_bay',
        offsetCm: 220,
        width: 210,
        height: 155,
        sillHeight: 50,
        bayDepthCm: 55,
      })
    }

    e.placeAtPosition({
      catalogId: 'pipe_shaft',
      roomId: bathId,
      x: 30,
      y: 410,
      rotationDeg: 0,
      dimensions: { width: 32, depth: 32, height: 280 },
    })
    const bathSouth = findWallBetween(e, 0, 440, 240, 440)
    if (bathSouth) {
      e.placeAgainstWall({
        catalogId: 'toilet',
        roomId: bathId,
        wallId: bathSouth,
        align: 'center',
        offsetCm: 10,
      })
    }
    const entryNorth = findWallBetween(e, 0, 0, 240, 0)
    if (entryNorth) {
      e.placeAgainstWall({
        catalogId: 'kitchen_base',
        roomId: entryId,
        wallId: entryNorth,
        align: 'end',
        offsetCm: 10,
        dimensions: { width: 130, depth: 56, height: 85 },
      })
    }
    const livingNorth = findWallBetween(e, 240, 0, 480, 0)
    if (livingNorth) {
      const desk = e.placeAgainstWall({
        catalogId: 'desk',
        roomId: livingId,
        wallId: livingNorth,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 130, depth: 58, height: 75 },
      })
      e.placeRelativeTo({
        catalogId: 'office_chair',
        targetItemId: desk.id,
        relation: 'facing',
        gapCm: 14,
      })
    }
    const livingSouth = findWallBetween(e, 240, 440, 480, 440)
    if (livingSouth) {
      e.placeAgainstWall({
        catalogId: 'sofa_3seat',
        roomId: livingId,
        wallId: livingSouth,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 180, depth: 82, height: 82 },
      })
    }
    const sleepNorth = findWallBetween(e, 480, 0, 720, 0)
    if (sleepNorth) {
      e.placeAgainstWall({
        catalogId: 'wardrobe',
        roomId: sleepId,
        wallId: sleepNorth,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 150, depth: 56, height: 220 },
      })
    }
    const sleepSouth = findWallBetween(e, 480, 440, 720, 440)
    if (sleepSouth) {
      e.placeAgainstWall({
        catalogId: 'bed_double',
        roomId: sleepId,
        wallId: sleepSouth,
        align: 'center',
        offsetCm: 0,
        dimensions: { width: 155, depth: 195, height: 95 },
      })
    }
  })
  return engine.getDocument()
}

export const STARTER_TEMPLATES: readonly StarterTemplateMeta[] = [
  {
    id: 'studio',
    name: '45㎡ 一居示范',
    subtitle: '起居室 + 静谧主卧',
    create: createStarterStudioDoc,
  },
  {
    id: 'blank',
    name: '空白标准房',
    subtitle: '5m × 4m 毛坯起点',
    create: createBlankRoomDoc,
  },
  {
    id: 'two_bedroom',
    name: '78㎡ 两室一厅',
    subtitle: '客餐厅分区 + 南向飘窗',
    create: createTwoBedroomDoc,
  },
  {
    id: 'three_bedroom',
    name: '108㎡ 三室两厅',
    subtitle: '入户双开门 + 独立书房',
    create: createThreeBedroomDoc,
  },
  {
    id: 'open_l_plan',
    name: '62㎡ L 型客餐厅',
    subtitle: '凹形客厅 + 哑口与承重柱',
    create: createOpenLPlanDoc,
  },
  {
    id: 'compact_loft',
    name: '32㎡ 紧凑开间',
    subtitle: '虚拟分区 + 飘窗卧室',
    create: createCompactLoftDoc,
  },
]

export function createStarterTemplateDoc(id: StarterTemplateId): SceneDocument {
  const found = STARTER_TEMPLATES.find((t) => t.id === id)
  return found ? found.create() : createStarterStudioDoc()
}

export interface LocalAiActionLog {
  tool: string
  args: Record<string, unknown>
  result: string
}

function livingWallPair(doc: SceneDocument, walls: WallDigest[]) {
  const sofaDef = getCatalogItem('sofa_3seat')
  const standDef = getCatalogItem('tv_stand')
  const tvDef = getCatalogItem('tv_wall')
  const tableDef = getCatalogItem('coffee_table')
  if (!sofaDef || !standDef || !tvDef || !tableDef)
    throw new Error('客厅预设缺少沙发、茶几、电视柜或壁挂电视素材')
  const minTvWidth = Math.max(standDef.constraints.minWidth, tvDef.constraints.minWidth)
  const standard = {
    sofa: 88,
    table: tableDef.defaultDimensions.depth,
    stand: standDef.defaultDimensions.depth,
  }
  const compact = {
    sofa: sofaDef.constraints.minDepth,
    table: tableDef.constraints.minDepth,
    stand: standDef.constraints.minDepth,
  }
  const runs = walls
    .filter((wall) => wall.kind === 'wall')
    .flatMap((wall) => {
      const geom = getWallGeometry(doc, wall.wallId)
      if (!geom) return []
      const inward = wall.side === 'front' ? geom.frontNormal : geom.backNormal
      return wall.freeSegments.map((segment) => ({
        wallId: wall.wallId,
        direction: wall.direction,
        width: segment.lengthCm,
        offsetCm: (segment.startCm + segment.endCm - geom.length) / 2,
        inward,
        thickness: geom.wall.thickness,
        x: geom.start.x + (geom.tangent.x * (segment.startCm + segment.endCm)) / 2,
        y: geom.start.y + (geom.tangent.y * (segment.startCm + segment.endCm)) / 2,
      }))
    })
    .sort((a, b) => b.width - a.width)
  // Prefer the original west/east arrangement, then try the opposite orientation or axis.
  for (const [sofaSide, tvSide] of [
    ['W', 'E'],
    ['E', 'W'],
    ['N', 'S'],
    ['S', 'N'],
  ] as const) {
    for (const sofaWall of runs) {
      if (sofaWall.direction !== sofaSide || sofaWall.width < sofaDef.constraints.minWidth) continue
      for (const tvWall of runs) {
        if (tvWall.direction !== tvSide || tvWall.width < minTvWidth) continue
        const dx = tvWall.x - sofaWall.x
        const dy = tvWall.y - sofaWall.y
        // Measure between these two wall faces, not across the bounding box of an L-shaped room.
        const depth =
          dx * sofaWall.inward.x +
          dy * sofaWall.inward.y -
          (sofaWall.thickness + tvWall.thickness) / 2
        // Leave 45 cm at the sofa, a 60 cm aisle at the TV and 0.5 cm behind each unit.
        for (const sizes of [standard, compact]) {
          if (depth >= sizes.sofa + sizes.table + sizes.stand + 45 + 60 + 1) {
            return { sofaWall, tvWall, sizes }
          }
        }
      }
    }
  }
  throw new Error('客厅缺少可放置沙发和电视柜的相对实体墙段')
}

/**
 * Deterministic zero-API-key local layout assistant powered by the exact same semantic commands.
 */
export function runLocalSmartLayout(
  engine: TraceRoomEngine,
  preset: 'cozy_living' | 'minimal_study_bedroom' | 'nordic_refresh',
): LocalAiActionLog[] {
  const logs: LocalAiActionLog[] = []

  engine.runBatch(`AI 智能规划：${preset}`, (e) => {
    const digest = e.getDigest()
    const firstRoom = digest.rooms[0]
    if (!firstRoom) return

    if (preset === 'nordic_refresh') {
      e.setTheme('paper_oak')
      logs.push({
        tool: 'apply_theme',
        args: { theme: 'paper_oak' },
        result: '已切换为素纸原木淡彩主题',
      })
      for (const room of digest.rooms) {
        const floorColor = room.role === 'bedroom' ? '#EFE8DC' : '#F3ECE0'
        e.updateRoomStyle({ roomId: room.id, floorColor, wallColor: '#F8F5EE' })
        logs.push({
          tool: 'update_room_style',
          args: { roomId: room.id, floorColor, wallColor: '#F8F5EE' },
          result: `已柔和化「${room.name}」墙地淡彩`,
        })
      }
      return
    }

    if (preset === 'cozy_living') {
      const living =
        digest.rooms.find((r) => r.role === 'living_room') ??
        (digest.rooms.length === 1 ? firstRoom : undefined)
      if (!living) throw new Error('请先将目标房间设为起居客厅')
      for (const item of digest.items) {
        if (item.roomId === living.id && getCatalogItem(item.catalogId)?.category !== 'structure') {
          e.removeItem(item.id)
        }
      }
      logs.push({
        tool: 'clear_room',
        args: { roomId: living.id },
        result: `已清空「${living.name}」原有软装，准备重新规划`,
      })

      // Recompute usable runs after removing furniture. Keep openings and structural elements clear.
      const walls = e.getDigest(living.id).rooms[0]?.walls ?? []
      const { sofaWall, tvWall, sizes } = livingWallPair(e.getDocument(), walls)
      const sofaW = Math.min(220, sofaWall.width, Math.max(150, Math.round(sofaWall.width / 2)))
      const sofa = e.placeAgainstWall({
        catalogId: 'sofa_3seat',
        roomId: living.id,
        wallId: sofaWall.wallId,
        align: 'center',
        offsetCm: sofaWall.offsetCm,
        dimensions: { width: sofaW, depth: sizes.sofa, height: 82 },
      })
      logs.push({
        tool: 'place_against_wall',
        args: { catalogId: 'sofa_3seat', wallId: sofaWall.wallId, align: 'center', width: sofaW },
        result: `已靠墙摆放 ${sofa.name} (${sofa.id})`,
      })

      const rug = e.placeRelativeTo({
        catalogId: 'rug',
        targetItemId: sofa.id,
        relation: 'in_front_of',
        gapCm: -15,
        dimensions: { width: sofaW + 20, depth: 160, height: 1.2 },
      })
      logs.push({
        tool: 'place_relative_to',
        args: { catalogId: 'rug', targetItemId: sofa.id, relation: 'in_front_of' },
        result: `已铺设编织地毯 (${rug.id})`,
      })

      const table = e.placeRelativeTo({
        catalogId: 'coffee_table',
        targetItemId: sofa.id,
        relation: 'in_front_of',
        gapCm: 45,
        dimensions: { width: quantize(Math.min(120, (sofaW * 2) / 3)), depth: sizes.table },
      })
      logs.push({
        tool: 'place_relative_to',
        args: {
          catalogId: 'coffee_table',
          targetItemId: sofa.id,
          relation: 'in_front_of',
          gapCm: 45,
        },
        result: `已在沙发前 45cm 摆放茶几 (${table.id})`,
      })

      e.placeAgainstWall({
        catalogId: 'wall_art',
        roomId: living.id,
        wallId: sofaWall.wallId,
        align: 'center',
        offsetCm: sofaWall.offsetCm,
      })

      const tvW = Math.min(180, tvWall.width)
      const tvStand = e.placeAgainstWall({
        catalogId: 'tv_stand',
        roomId: living.id,
        wallId: tvWall.wallId,
        align: 'center',
        offsetCm: tvWall.offsetCm,
        dimensions: { width: tvW, depth: sizes.stand, height: 48 },
      })
      logs.push({
        tool: 'place_against_wall',
        args: { catalogId: 'tv_stand', wallId: tvWall.wallId, width: tvW },
        result: `已依据空闲墙段摆放电视柜 (${tvStand.id})`,
      })
      e.placeAgainstWall({
        catalogId: 'tv_wall',
        dimensions: { width: Math.min(145, tvW) },
        roomId: living.id,
        wallId: tvWall.wallId,
        align: 'center',
        offsetCm: tvWall.offsetCm,
      })
    }

    if (preset === 'minimal_study_bedroom') {
      const targetRoom = digest.rooms.find((r) => r.role === 'bedroom') ?? firstRoom
      for (const id of targetRoom.itemIds) {
        e.removeItem(id)
      }
      const north = targetRoom.walls.find((w) => w.direction === 'N') ?? targetRoom.walls[0]
      const east = targetRoom.walls.find((w) => w.direction === 'E') ?? targetRoom.walls[1]

      if (north) {
        const bed = e.placeAgainstWall({
          catalogId: 'bed_double',
          roomId: targetRoom.id,
          wallId: north.wallId,
          align: 'center',
          offsetCm: 0,
          dimensions: { width: 160, depth: 200, height: 95 },
        })
        logs.push({
          tool: 'place_against_wall',
          args: { catalogId: 'bed_double', roomId: targetRoom.id, wallId: north.wallId },
          result: `已靠北墙居中摆放双人床 (${bed.id})`,
        })
        const ns = e.placeRelativeTo({
          catalogId: 'nightstand',
          targetItemId: bed.id,
          relation: 'left_of',
          gapCm: 8,
        })
        e.placeRelativeTo({
          catalogId: 'lamp_table',
          targetItemId: ns.id,
          relation: 'on_top_of',
          gapCm: 0,
        })
        logs.push({
          tool: 'place_relative_to',
          args: { catalogId: 'lamp_table', targetItemId: ns.id, relation: 'on_top_of' },
          result: '已添加床头柜与台面台灯',
        })
      }

      if (east) {
        const desk = e.placeAgainstWall({
          catalogId: 'desk',
          roomId: targetRoom.id,
          wallId: east.wallId,
          align: 'end',
          offsetCm: 20,
          dimensions: { width: 125, depth: 60, height: 75 },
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
          gapCm: 15,
        })
        logs.push({
          tool: 'place_against_wall',
          args: { catalogId: 'desk', wallId: east.wallId, align: 'end' },
          result: `已布置靠窗办公区 (${desk.id})`,
        })
      }
    }

    const issues = e.validate()
    logs.push({
      tool: 'validate_layout',
      args: {},
      result:
        issues.length === 0 ? '空间体检全部通过（0 冲突）' : `检测到 ${issues.length} 条空间提示`,
    })
  })

  return logs
}
