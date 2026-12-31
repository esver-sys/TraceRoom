import type { SceneDocument } from '@traceroom/schema'
import { TraceRoomEngine } from '../engine/engine.js'
import { findWallBetween } from './shared.js'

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
