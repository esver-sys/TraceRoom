import { listCatalogItems } from '@traceroom/catalog'
import type { TraceRoomEngine } from '@traceroom/core'
import {
  AddOpeningInputSchema,
  AddWallInputSchema,
  ColorSlotsSchema,
  CreateRectRoomInputSchema,
  CreateVariantInputSchema,
  FloorPatternSchema,
  MergeVariantRoomInputSchema,
  ModifyItemInputSchema,
  ModifyOpeningInputSchema,
  ModifyWallInputSchema,
  OpeningCatalogIdSchema,
  PlaceAgainstWallInputSchema,
  PlaceAtPositionInputSchema,
  PlaceRelativeToInputSchema,
  RemoveOpeningInputSchema,
  RemoveWallInputSchema,
  RoomRoleSchema,
  SetSketchyModeInputSchema,
  SetUnitInputSchema,
  SwitchVariantInputSchema,
  ThemeIdSchema,
  UpdateRoomStyleInputSchema,
} from '@traceroom/schema'

import { type AiDraft, startAiDraft } from './ai-draft.js'

const EDIT_TARGETS = new Map([
  ['modify_item', 'itemId'],
  ['modify_wall', 'wallId'],
  ['modify_opening', 'openingId'],
  ['update_room_style', 'roomId'],
])

// Match individual properties, including dimension and swing fields. A successful change to
// wall height cannot resolve a failed move on that wall. New placements have no stable ID.
function editKeys(tool: string, args: Record<string, unknown>): string[] {
  const idKey = EDIT_TARGETS.get(tool)
  if (!idKey || typeof args[idKey] !== 'string') return []
  return Object.entries(args).flatMap(([field, value]) => {
    if (field === idKey) return []
    const key = [tool, args[idKey], field]
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.keys(value).map((part) => JSON.stringify([...key, part]))
    }
    return [JSON.stringify(key)]
  })
}

export interface AiApiConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export interface AiToolExecutionLog {
  tool: string
  args: Record<string, unknown>
  result: string
  isError?: boolean
}

export interface AiTurnResult {
  reply: string
  logs: AiToolExecutionLog[]
  draft: AiDraft | null
}

const TOOL_DECLARATIONS = [
  {
    type: 'function',
    function: {
      name: 'get_scene_digest',
      description:
        '读取当前户型语义摘要（房间面积、每面墙的 start/end 端点（id 和厘米坐标）及可用空白墙段、现有家具精确尺寸及空间体检告警）。',
      parameters: {
        type: 'object',
        properties: { roomId: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_catalog',
      description: '查询可用的参数化白描家具、建筑结构与门窗原型列表。',
      parameters: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: [
              'openings',
              'structure',
              'living',
              'bedroom',
              'dining',
              'study',
              'kitchen_bath',
              'decor',
            ],
          },
          maxWidth: { type: 'number' },
          maxDepth: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_bom_summary',
      description: '核算各房间套内地面面积、墙面净面积及家具尺寸汇总清单（BOM）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'place_against_wall',
      description: '优先使用：靠房间指定墙面摆放家具，自动朝向室内。',
      parameters: {
        type: 'object',
        required: ['catalogId', 'roomId', 'wallId'],
        properties: {
          catalogId: { type: 'string' },
          roomId: { type: 'string' },
          wallId: { type: 'string' },
          align: { type: 'string', enum: ['start', 'center', 'end'] },
          offsetCm: { type: 'number' },
          dimensions: {
            type: 'object',
            properties: {
              width: { type: 'number' },
              depth: { type: 'number' },
              height: { type: 'number' },
            },
          },
          name: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'place_relative_to',
      description:
        '优先使用：相对已有家具摆放（in_front_of / facing / behind / left_of / right_of / on_top_of）。',
      parameters: {
        type: 'object',
        required: ['catalogId', 'targetItemId', 'relation'],
        properties: {
          catalogId: { type: 'string' },
          targetItemId: { type: 'string' },
          relation: {
            type: 'string',
            enum: ['in_front_of', 'behind', 'left_of', 'right_of', 'facing', 'on_top_of'],
          },
          gapCm: { type: 'number' },
          align: { type: 'string', enum: ['start', 'center', 'end'] },
          dimensions: {
            type: 'object',
            properties: {
              width: { type: 'number' },
              depth: { type: 'number' },
              height: { type: 'number' },
            },
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'place_at_position',
      description: '按精确坐标 (x, y) 放置家具（单位 cm，台面物品可指定 surfaceHostId）。',
      parameters: {
        type: 'object',
        required: ['catalogId', 'x', 'y'],
        properties: {
          catalogId: { type: 'string' },
          roomId: { type: 'string' },
          surfaceHostId: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          z: { type: 'number' },
          rotationDeg: { type: 'number' },
          dimensions: {
            type: 'object',
            properties: {
              width: { type: 'number' },
              depth: { type: 'number' },
              height: { type: 'number' },
            },
          },
          colors: {
            type: 'object',
            properties: Object.fromEntries(
              ColorSlotsSchema.keyof().options.map((name) => [
                name,
                { type: 'string', minLength: 4 },
              ]),
            ),
          },
          name: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'modify_item',
      description: '调整已有家具的位置、标高、旋转角、尺寸、名称、锁定状态或颜色。',
      parameters: {
        type: 'object',
        required: ['itemId'],
        properties: {
          itemId: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          z: { type: 'number' },
          rotationDeg: { type: 'number' },
          name: { type: 'string' },
          locked: { type: 'boolean' },
          colors: {
            type: 'object',
            properties: Object.fromEntries(
              ColorSlotsSchema.keyof().options.map((name) => [
                name,
                { type: 'string', minLength: 4 },
              ]),
            ),
          },
          dimensions: {
            type: 'object',
            properties: {
              width: { type: 'number' },
              depth: { type: 'number' },
              height: { type: 'number' },
            },
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remove_item',
      description: '移除指定 ID 家具。',
      parameters: {
        type: 'object',
        required: ['itemId'],
        properties: { itemId: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_room_style',
      description: '修改房间名称、功能角色、地板铺装纹样与淡彩颜色或内墙颜色。',
      parameters: {
        type: 'object',
        required: ['roomId'],
        properties: {
          roomId: { type: 'string' },
          name: { type: 'string' },
          role: { type: 'string', enum: RoomRoleSchema.options },
          floorPattern: { type: 'string', enum: FloorPatternSchema.options },
          floorColor: { type: 'string' },
          wallColor: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'apply_theme',
      description: '切换全局纸张白描主题。',
      parameters: {
        type: 'object',
        required: ['theme'],
        properties: {
          theme: { type: 'string', enum: ['paper_oak', 'blueprint', 'pure_ink'] },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_unit',
      description: '切换工程界面与图纸标注的长度单位制（mm / cm / m）。',
      parameters: {
        type: 'object',
        required: ['unit'],
        properties: {
          unit: { type: 'string', enum: ['mm', 'cm', 'm'] },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_sketchy_mode',
      description: '开关全局手绘笔触模式（Sketchy Mode）。',
      parameters: {
        type: 'object',
        required: ['enabled'],
        properties: {
          enabled: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_rect_room',
      description: '新建矩形房间。',
      parameters: {
        type: 'object',
        required: ['name', 'widthCm', 'depthCm'],
        properties: {
          name: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          widthCm: { type: 'number' },
          depthCm: { type: 'number' },
          clearExisting: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_wall',
      description:
        '按起止点坐标 (cm) 绘制新实体墙或虚拟分区线（kind: wall | divider），自动处理角点吸附、T 型分割与闭合房间识别。',
      parameters: {
        type: 'object',
        required: ['x1', 'y1', 'x2', 'y2'],
        properties: {
          x1: { type: 'number' },
          y1: { type: 'number' },
          x2: { type: 'number' },
          y2: { type: 'number' },
          kind: { type: 'string', enum: ['wall', 'divider'] },
          thickness: { type: 'number' },
          isStructural: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'modify_wall',
      description:
        '编辑已有墙体：切换实体墙/虚拟分区线，或调整长度、平移、移动端点、厚度、高度、承重标记或正背面颜色。',
      parameters: {
        type: 'object',
        required: ['wallId'],
        properties: {
          wallId: { type: 'string' },
          kind: { type: 'string', enum: ['wall', 'divider'] },
          lengthCm: { type: 'number' },
          shiftCm: { type: 'number' },
          corner: {
            type: 'object',
            required: ['id', 'x', 'y'],
            properties: {
              id: { type: 'string' },
              x: { type: 'number' },
              y: { type: 'number' },
            },
          },
          thickness: { type: 'number' },
          height: { type: 'number' },
          isStructural: { type: 'boolean' },
          frontColor: { type: 'string' },
          backColor: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remove_wall',
      description: '删除指定 ID 墙体及其上的门窗，并重新识别闭合房间。',
      parameters: {
        type: 'object',
        required: ['wallId'],
        properties: { wallId: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_opening',
      description:
        '在指定实体墙体开设门或窗（支持单开门、双开门、推拉门、哑口门洞、标准窗、落地窗、外挑飘窗）。',
      parameters: {
        type: 'object',
        required: ['wallId', 'catalogId', 'offsetCm'],
        properties: {
          wallId: { type: 'string' },
          catalogId: {
            type: 'string',
            enum: OpeningCatalogIdSchema.options,
          },
          offsetCm: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          sillHeight: { type: 'number' },
          bayDepthCm: { type: 'number' },
          swing: {
            type: 'object',
            required: ['side', 'hinge'],
            properties: {
              side: { type: 'string', enum: ['front', 'back'] },
              hinge: { type: 'string', enum: ['start', 'end'] },
            },
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'modify_opening',
      description: '调整已有门窗的中心距、宽高、窗台高度、飘窗外挑深度或开门方向。',
      parameters: {
        type: 'object',
        required: ['openingId'],
        properties: {
          openingId: { type: 'string' },
          offsetCm: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          sillHeight: { type: 'number' },
          bayDepthCm: { type: 'number' },
          swing: {
            type: 'object',
            required: ['side', 'hinge'],
            properties: {
              side: { type: 'string', enum: ['front', 'back'] },
              hinge: { type: 'string', enum: ['start', 'end'] },
            },
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remove_opening',
      description: '移除指定 ID 的门窗洞口。',
      parameters: {
        type: 'object',
        required: ['openingId'],
        properties: { openingId: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'validate_layout',
      description: '运行空间体检，确认没有碰撞、越界或堵门问题。',
      parameters: {
        type: 'object',
        properties: { roomId: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_variants',
      description: '列出当前工程下的所有装修方案分支（含激活状态、家具件数与体检计数）。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_variant',
      description: '在共享户型底座上派生新装修方案分支并自动切换。',
      parameters: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string' },
          baseVariantId: { type: 'string' },
          clearItems: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'switch_variant',
      description: '切换到指定 ID 的装修方案分支。',
      parameters: {
        type: 'object',
        required: ['variantId'],
        properties: { variantId: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'merge_variant_room',
      description: '将来源分支中指定房间的家具和房间样式局部合并到当前分支。',
      parameters: {
        type: 'object',
        required: ['sourceVariantId', 'roomId'],
        properties: {
          sourceVariantId: { type: 'string' },
          roomId: { type: 'string' },
          includeRoomStyle: { type: 'boolean' },
        },
      },
    },
  },
]

function executeLocalTool(
  engine: TraceRoomEngine,
  name: string,
  args: Record<string, unknown>,
): { output: unknown; summary: string; isError?: boolean } {
  try {
    switch (name) {
      case 'get_scene_digest': {
        const digest = engine.getDigest(typeof args.roomId === 'string' ? args.roomId : undefined)
        return {
          output: digest,
          summary: `读取 ${digest.rooms.length} 个房间、${digest.items.length} 件家具语义`,
        }
      }
      case 'list_catalog': {
        const items = listCatalogItems({
          ...(typeof args.category === 'string'
            ? {
                category: args.category as Parameters<typeof listCatalogItems>[0] extends infer F
                  ? F extends { category?: infer C }
                    ? C
                    : never
                  : never,
              }
            : {}),
          ...(typeof args.maxWidth === 'number' ? { maxWidth: args.maxWidth } : {}),
          ...(typeof args.maxDepth === 'number' ? { maxDepth: args.maxDepth } : {}),
        }).map((d) => ({
          id: d.id,
          name: d.name,
          category: d.category,
          placementType: d.placementType,
          defaultDimensions: d.defaultDimensions,
          aiHint: d.aiHint,
        }))
        return { output: items, summary: `返回 ${items.length} 个素材原型` }
      }
      case 'get_bom_summary': {
        const bom = engine.getBom()
        return {
          output: bom,
          summary: `核算套内 ${bom.totalFloorAreaSqm}㎡、墙面净面积 ${bom.totalNetWallAreaSqm}㎡`,
        }
      }
      case 'place_against_wall': {
        const item = engine.placeAgainstWall(PlaceAgainstWallInputSchema.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: `靠墙放置 ${item.name} (${item.id})`,
        }
      }
      case 'place_relative_to': {
        const item = engine.placeRelativeTo(PlaceRelativeToInputSchema.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: `相对摆放 ${item.name} (${item.id})`,
        }
      }
      case 'place_at_position': {
        const item = engine.placeAtPosition(PlaceAtPositionInputSchema.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: `定点摆放 ${item.name} (${item.id})`,
        }
      }
      case 'modify_item': {
        const item = engine.modifyItem(ModifyItemInputSchema.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: `调整 ${item.name} (${item.id})`,
        }
      }
      case 'remove_item': {
        if (typeof args.itemId !== 'string' || !engine.removeItem(args.itemId))
          throw new Error('未找到目标物品')
        return { output: { removed: true }, summary: `已删除 ${args.itemId}` }
      }
      case 'update_room_style': {
        const ok = engine.updateRoomStyle(UpdateRoomStyleInputSchema.parse(args))
        if (!ok) throw new Error('未找到房间')
        return { output: { ok }, summary: '已更新房间样式' }
      }
      case 'apply_theme': {
        const theme = ThemeIdSchema.parse(args.theme)
        engine.setTheme(theme)
        return { output: { theme }, summary: `已切换主题 ${theme}` }
      }
      case 'set_unit': {
        const { unit } = SetUnitInputSchema.parse(args)
        engine.setUnit(unit)
        return { output: { unit }, summary: `已切换单位制 ${unit}` }
      }
      case 'set_sketchy_mode': {
        const { enabled } = SetSketchyModeInputSchema.parse(args)
        engine.setSketchyMode(enabled)
        return {
          output: { sketchyMode: enabled },
          summary: enabled ? '已开启手绘笔触模式' : '已关闭手绘笔触模式',
        }
      }
      case 'create_rect_room': {
        const res = engine.createRectRoom(CreateRectRoomInputSchema.parse(args))
        return { output: res, summary: `已创建房间 ${res.roomId}` }
      }
      case 'add_wall': {
        const input = AddWallInputSchema.parse(args)
        const res = engine.addWall(input.x1, input.y1, input.x2, input.y2, {
          kind: input.kind,
          thickness: input.thickness,
          isStructural: input.isStructural,
        })
        return {
          output: { ...res, digest: engine.getDigest() },
          summary:
            input.kind === 'divider'
              ? `已绘制虚拟分区线 ${res.wallId}`
              : `已绘制墙体 ${res.wallId}`,
        }
      }
      case 'modify_wall': {
        const input = ModifyWallInputSchema.parse(args)
        engine.modifyWall(input)
        return {
          output: { wallId: input.wallId, digest: engine.getDigest() },
          summary: `已编辑墙体 ${input.wallId}`,
        }
      }
      case 'remove_wall': {
        const { wallId } = RemoveWallInputSchema.parse(args)
        const removed = engine.removeWall(wallId)
        if (!removed) throw new Error(`未找到墙体 ${wallId}`)
        return {
          output: { removed, digest: engine.getDigest() },
          summary: `已删除墙体 ${wallId}`,
        }
      }
      case 'add_opening': {
        const op = engine.addOpening(AddOpeningInputSchema.parse(args))
        return {
          output: { opening: op, issues: engine.validate() },
          summary: `已开设门窗 ${op.id}`,
        }
      }
      case 'modify_opening': {
        const op = engine.modifyOpening(ModifyOpeningInputSchema.parse(args))
        return {
          output: { opening: op, issues: engine.validate() },
          summary: `已调整门窗 ${op.id}`,
        }
      }
      case 'remove_opening': {
        const { openingId } = RemoveOpeningInputSchema.parse(args)
        const removed = engine.removeOpening(openingId)
        if (!removed) throw new Error(`未找到门窗 ${openingId}`)
        return {
          output: { removed, issues: engine.validate() },
          summary: `已移除门窗 ${openingId}`,
        }
      }
      case 'validate_layout': {
        const issues = engine.validate(typeof args.roomId === 'string' ? args.roomId : undefined)
        return {
          output: { issueCount: issues.length, issues },
          summary: `体检完成：${issues.length} 条提示`,
        }
      }
      case 'list_variants': {
        const variants = engine.listVariants()
        return { output: { variants }, summary: `读取 ${variants.length} 个方案分支` }
      }
      case 'create_variant': {
        const variant = engine.createVariant(CreateVariantInputSchema.parse(args))
        return {
          output: { variant, variants: engine.listVariants() },
          summary: `已创建方案分支「${variant.name}」`,
        }
      }
      case 'switch_variant': {
        const variant = engine.switchVariant(SwitchVariantInputSchema.parse(args))
        return {
          output: { variant, digest: engine.getDigest() },
          summary: `已切换至分支「${variant.name}」`,
        }
      }
      case 'merge_variant_room': {
        const input = MergeVariantRoomInputSchema.parse(args)
        const result = engine.mergeVariantRoom(input)
        return {
          output: { ...result, issues: engine.validate(input.roomId) },
          summary: `已合并「${result.roomName}」布局（${result.mergedItemCount} 件）`,
        }
      }
      default:
        return {
          output: { error: `Unknown tool: ${name}` },
          summary: `未知工具 ${name}`,
          isError: true,
        }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { output: { error: msg }, summary: `失败：${msg}`, isError: true }
  }
}

/**
 * Runs an OpenAI-compatible multi-step semantic tool-calling session against TraceRoomEngine.
 * Only a completed turn can produce a draft for explicit approval.
 */
export async function runBuiltInAiPrompt(
  engine: TraceRoomEngine,
  config: AiApiConfig,
  userPrompt: string,
  signal?: AbortSignal,
): Promise<AiTurnResult> {
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const logs: AiToolExecutionLog[] = []
  const messages: Array<Record<string, unknown>> = [
    {
      role: 'system',
      content:
        '你是 TraceRoom（描间）内置室内空间规划助手。请先调用 get_scene_digest 了解当前房间与可用空白墙段，优先使用 place_against_wall 和 place_relative_to 等语义指令摆放家具，完成后务必调用 validate_layout 确认无碰撞和堵门；若有冲突请自行调整。回复简洁友好，使用中文。',
    },
    { role: 'user', content: userPrompt },
  ]

  const { draftEngine, finish } = startAiDraft(engine, `AI：${userPrompt.slice(0, 18)}`)
  const failures = new Map<string, { step: number; message: string }>()

  for (let step = 0; step < 6; step++) {
    const resp = await fetch(endpoint, {
      method: 'POST',
      ...(signal && { signal }),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        tools: TOOL_DECLARATIONS,
        tool_choice: 'auto',
        temperature: 0.3,
      }),
    })

    if (!resp.ok) {
      const text = await resp.text()
      throw new Error(`API 请求失败 (${resp.status}): ${text.slice(0, 200)}`)
    }

    const data = (await resp.json()) as {
      choices?: Array<{
        finish_reason?: string | null
        message?: {
          content?: string | null
          tool_calls?: Array<{
            id: string
            function: { name: string; arguments: string }
          }>
        }
      }>
    }
    const choice = data.choices?.[0]
    const msg = choice?.message
    if (!msg) throw new Error('模型返回为空')
    signal?.throwIfAborted()
    const toolCalls = msg.tool_calls ?? []
    if (!Array.isArray(toolCalls)) throw new Error('模型工具调用格式错误')
    const reason = choice?.finish_reason
    if (reason && reason !== 'stop' && !(reason === 'tool_calls' && toolCalls.length > 0)) {
      throw new Error(`模型未正常完成规划（${reason}），未应用任何修改`)
    }
    if (toolCalls.length === 0) {
      if (failures.size) {
        const errors = new Set([...failures.values()].map((failure) => failure.message))
        throw new Error(`仍有工具调用失败，未应用任何修改。${[...errors].join('；')}`)
      }
      if (typeof msg.content !== 'string' || !msg.content.trim())
        throw new Error('模型未返回规划结果')
      return { reply: msg.content, logs, draft: finish() }
    }

    messages.push(msg as Record<string, unknown>)
    for (const tc of toolCalls) {
      if (
        !tc?.function ||
        typeof tc.id !== 'string' ||
        typeof tc.function.name !== 'string' ||
        typeof tc.function.arguments !== 'string'
      )
        throw new Error('模型工具调用格式错误')
      const parsedArgs: Record<string, unknown> = JSON.parse(tc.function.arguments)
      if (!parsedArgs || typeof parsedArgs !== 'object' || Array.isArray(parsedArgs)) {
        throw new Error('工具参数必须为对象')
      }
      const exec = executeLocalTool(draftEngine, tc.function.name, parsedArgs)
      const keys = editKeys(tc.function.name, parsedArgs)
      if (!keys.length && exec.isError) keys.push(String(logs.length))
      for (const key of keys) {
        // Calls issued together cannot be replies to one another's errors.
        if (exec.isError) failures.set(key, { step, message: exec.summary })
        else if (failures.get(key)?.step !== step) failures.delete(key)
      }
      logs.push({
        tool: tc.function.name,
        args: parsedArgs,
        result: exec.summary,
        ...(exec.isError ? { isError: true } : {}),
      })
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(exec.output),
      })
    }
  }

  const lastFailure = [...failures.values()].at(-1)?.message
  throw new Error(
    `已达到 6 轮规划上限，模型尚未完成，未应用任何修改${lastFailure ? `。${lastFailure}` : ''}`,
  )
}
