import { getCatalogItem } from '@traceroom/catalog'
import type { SceneDocument, WallDigest } from '@traceroom/schema'
import type { TraceRoomEngine } from '../engine/engine.js'
import { getWallGeometry } from '../floorplan/topology/queries.js'
import { quantize } from '../geometry/math.js'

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
