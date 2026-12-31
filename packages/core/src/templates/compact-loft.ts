import type { SceneDocument } from '@traceroom/schema'
import { TraceRoomEngine } from '../engine/engine.js'
import { findWallBetween } from './shared.js'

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
