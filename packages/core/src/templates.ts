import type { SceneDocument } from '@traceroom/schema'
import { TraceRoomEngine } from './engine.js'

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

export interface LocalAiActionLog {
  tool: string
  args: Record<string, unknown>
  result: string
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
      // Clear items in first room and lay out a clean living + reading corner
      for (const id of firstRoom.itemIds) {
        e.removeItem(id)
      }
      logs.push({
        tool: 'clear_room',
        args: { roomId: firstRoom.id },
        result: `已清空「${firstRoom.name}」原有软装，准备重新规划`,
      })

      const west = firstRoom.walls.find((w) => w.direction === 'W') ?? firstRoom.walls[0]
      const east = firstRoom.walls.find((w) => w.direction === 'E') ?? firstRoom.walls[1]

      if (west) {
        const sofaW = Math.min(220, Math.max(150, Math.round(west.lengthCm * 0.5)))
        const sofa = e.placeAgainstWall({
          catalogId: 'sofa_3seat',
          roomId: firstRoom.id,
          wallId: west.wallId,
          align: 'center',
          offsetCm: 0,
          dimensions: { width: sofaW, depth: 88, height: 82 },
        })
        logs.push({
          tool: 'place_against_wall',
          args: { catalogId: 'sofa_3seat', wallId: west.wallId, align: 'center', width: sofaW },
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
          roomId: firstRoom.id,
          wallId: west.wallId,
          align: 'center',
          offsetCm: 0,
        })
      }

      if (east) {
        const freeSeg = east.freeSegments.sort((a, b) => b.lengthCm - a.lengthCm)[0]
        const tvW = freeSeg ? Math.min(180, Math.max(110, Math.floor(freeSeg.lengthCm - 20))) : 160
        const tvStand = e.placeAgainstWall({
          catalogId: 'tv_stand',
          roomId: firstRoom.id,
          wallId: east.wallId,
          align: 'start',
          offsetCm: freeSeg ? Math.max(15, freeSeg.startCm) : 60,
          dimensions: { width: tvW, depth: 42, height: 48 },
        })
        logs.push({
          tool: 'place_against_wall',
          args: { catalogId: 'tv_stand', wallId: east.wallId, width: tvW },
          result: `已依据空闲墙段摆放电视柜 (${tvStand.id})`,
        })
        e.placeAgainstWall({
          catalogId: 'tv_wall',
          roomId: firstRoom.id,
          wallId: east.wallId,
          align: 'start',
          offsetCm: freeSeg ? Math.max(20, freeSeg.startCm + 10) : 70,
        })
      }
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
