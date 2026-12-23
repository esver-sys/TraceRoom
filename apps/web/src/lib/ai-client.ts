import { listCatalogItems } from '@traceroom/catalog'
import type { TraceRoomEngine } from '@traceroom/core'
import {
  AddOpeningInputSchema,
  CreateRectRoomInputSchema,
  ModifyItemInputSchema,
  PlaceAgainstWallInputSchema,
  PlaceAtPositionInputSchema,
  PlaceRelativeToInputSchema,
  ThemeIdSchema,
  UpdateRoomStyleInputSchema,
} from '@traceroom/schema'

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
  addedItemIds: string[]
}

const TOOL_DECLARATIONS = [
  {
    type: 'function',
    function: {
      name: 'get_scene_digest',
      description:
        '读取当前户型语义摘要（房间面积、每面墙可用空白墙段、现有家具精确尺寸及空间体检告警）。',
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
      description: '查询可用的参数化白描家具原型列表。',
      parameters: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['openings', 'living', 'bedroom', 'dining', 'study', 'kitchen_bath', 'decor'],
          },
        },
      },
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
      description: '按精确坐标 (x, y) 放置家具（单位 cm）。',
      parameters: {
        type: 'object',
        required: ['catalogId', 'x', 'y'],
        properties: {
          catalogId: { type: 'string' },
          roomId: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          rotationDeg: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'modify_item',
      description: '调整已有家具的位置、旋转角、尺寸或颜色。',
      parameters: {
        type: 'object',
        required: ['itemId'],
        properties: {
          itemId: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          rotationDeg: { type: 'number' },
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
      description: '修改房间名称、角色、地板淡彩颜色或内墙颜色。',
      parameters: {
        type: 'object',
        required: ['roomId'],
        properties: {
          roomId: { type: 'string' },
          name: { type: 'string' },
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
      name: 'add_opening',
      description: '在指定墙体开设门或窗。',
      parameters: {
        type: 'object',
        required: ['wallId', 'catalogId', 'offsetCm'],
        properties: {
          wallId: { type: 'string' },
          catalogId: {
            type: 'string',
            enum: ['door_single', 'door_sliding', 'window_standard', 'window_floor'],
          },
          offsetCm: { type: 'number' },
          width: { type: 'number' },
        },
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
        const items = listCatalogItems(
          typeof args.category === 'string'
            ? {
                category: args.category as Parameters<typeof listCatalogItems>[0] extends infer F
                  ? F extends { category?: infer C }
                    ? C
                    : never
                  : never,
              }
            : undefined,
        ).map((d) => ({
          id: d.id,
          name: d.name,
          placementType: d.placementType,
          defaultDimensions: d.defaultDimensions,
          aiHint: d.aiHint,
        }))
        return { output: items, summary: `返回 ${items.length} 个家具原型` }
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
        const removed = engine.removeItem(String(args.itemId ?? ''))
        return {
          output: { removed },
          summary: removed ? `已删除 ${String(args.itemId)}` : '未找到目标物品',
        }
      }
      case 'update_room_style': {
        const ok = engine.updateRoomStyle(UpdateRoomStyleInputSchema.parse(args))
        return { output: { ok }, summary: ok ? '已更新房间样式' : '未找到房间' }
      }
      case 'apply_theme': {
        const theme = ThemeIdSchema.parse(args.theme)
        engine.setTheme(theme)
        return { output: { theme }, summary: `已切换主题 ${theme}` }
      }
      case 'create_rect_room': {
        const res = engine.createRectRoom(CreateRectRoomInputSchema.parse(args))
        return { output: res, summary: `已创建房间 ${res.roomId}` }
      }
      case 'add_opening': {
        const op = engine.addOpening(AddOpeningInputSchema.parse(args))
        return { output: op, summary: `已开设门窗 ${op.id}` }
      }
      case 'validate_layout': {
        const issues = engine.validate(typeof args.roomId === 'string' ? args.roomId : undefined)
        return {
          output: { issueCount: issues.length, issues },
          summary: `体检完成：${issues.length} 条提示`,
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
 * All scene mutations are wrapped in a single undoable batch transaction.
 */
export async function runBuiltInAiPrompt(
  engine: TraceRoomEngine,
  config: AiApiConfig,
  userPrompt: string,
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

  let finalReply = ''
  let addedItemIds: string[] = []

  const beforeIds = new Set(engine.getDocument().items.map((i) => i.id))

  // Execute tool loop; group all engine mutations via snapshot rollback on complete failure
  const beforeSnapshot = engine.getDocument()
  let mutated = false

  try {
    for (let step = 0; step < 6; step++) {
      const resp = await fetch(endpoint, {
        method: 'POST',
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
          message?: {
            content?: string | null
            tool_calls?: Array<{
              id: string
              function: { name: string; arguments: string }
            }>
          }
        }>
      }
      const msg = data.choices?.[0]?.message
      if (!msg) throw new Error('模型返回为空')

      messages.push(msg as Record<string, unknown>)

      const toolCalls = msg.tool_calls ?? []
      if (toolCalls.length === 0) {
        finalReply = msg.content ?? '已完成本次空间规划。'
        break
      }

      for (const tc of toolCalls) {
        let parsedArgs: Record<string, unknown> = {}
        try {
          parsedArgs = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>
        } catch {
          parsedArgs = {}
        }
        const exec = executeLocalTool(engine, tc.function.name, parsedArgs)
        if (
          tc.function.name !== 'get_scene_digest' &&
          tc.function.name !== 'list_catalog' &&
          tc.function.name !== 'validate_layout' &&
          !exec.isError
        ) {
          mutated = true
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

    if (mutated) {
      // Collapse multi-step mutations into a clean single document state checkpoint
      const finalDoc = engine.getDocument()
      engine.loadDocument(beforeSnapshot, '恢复快照')
      engine.undo() // pop restore
      engine.loadDocument(finalDoc, `AI：${userPrompt.slice(0, 18)}`)
      addedItemIds = finalDoc.items.filter((i) => !beforeIds.has(i.id)).map((i) => i.id)
    }
  } catch (err) {
    if (mutated) {
      engine.loadDocument(beforeSnapshot, '回滚失败的 AI 操作')
    }
    throw err
  }

  return {
    reply: finalReply || '已完成布局操作，你可以查看画布中的变更效果。',
    logs,
    addedItemIds,
  }
}
