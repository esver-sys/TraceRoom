import { listCatalogItems } from '@traceroom/catalog'
import type { TraceRoomEngine } from '@traceroom/core'
import {
  AddOpeningInputSchema,
  AddWallInputSchema,
  ColorSlotsSchema,
  CreateRectRoomInputSchema,
  FloorPatternSchema,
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
  ThemeIdSchema,
  UpdateRoomStyleInputSchema,
} from '@traceroom/schema'
import { i18n } from '../i18n/index.js'
import { itemName } from '../i18n/scene.js'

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
          summary: i18n.t('aiClient.read', {
            total: digest.rooms.length,
            total2: digest.items.length,
          }),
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
          name: i18n.t(`catalog.${d.id}.name`),
          category: d.category,
          placementType: d.placementType,
          defaultDimensions: d.defaultDimensions,
          aiHint: i18n.t(`catalog.${d.id}.hint`),
        }))
        return { output: items, summary: i18n.t('aiClient.catalog', { total: items.length }) }
      }
      case 'get_bom_summary': {
        const bom = engine.getBom()
        return {
          output: bom,
          summary: i18n.t('aiClient.areas', {
            totalFloorAreaSqm: bom.totalFloorAreaSqm,
            totalNetWallAreaSqm: bom.totalNetWallAreaSqm,
          }),
        }
      }
      case 'place_against_wall': {
        const item = engine.placeAgainstWall(PlaceAgainstWallInputSchema.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: i18n.t('aiClient.wall', { name: itemName(item), id: item.id }),
        }
      }
      case 'place_relative_to': {
        const item = engine.placeRelativeTo(PlaceRelativeToInputSchema.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: i18n.t('aiClient.relative', { name: itemName(item), id: item.id }),
        }
      }
      case 'place_at_position': {
        const item = engine.placeAtPosition(PlaceAtPositionInputSchema.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: i18n.t('aiClient.placed', { name: itemName(item), id: item.id }),
        }
      }
      case 'modify_item': {
        const item = engine.modifyItem(ModifyItemInputSchema.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: i18n.t('aiClient.modified', { name: itemName(item), id: item.id }),
        }
      }
      case 'remove_item': {
        if (typeof args.itemId !== 'string' || !engine.removeItem(args.itemId))
          throw new Error(i18n.t('aiClient.missingItem'))
        return {
          output: { removed: true },
          summary: i18n.t('aiClient.deleted', { itemId: args.itemId }),
        }
      }
      case 'update_room_style': {
        const ok = engine.updateRoomStyle(UpdateRoomStyleInputSchema.parse(args))
        if (!ok) throw new Error(i18n.t('aiClient.missingRoom'))
        return { output: { ok }, summary: i18n.t('aiClient.updated') }
      }
      case 'apply_theme': {
        const theme = ThemeIdSchema.parse(args.theme)
        engine.setTheme(theme)
        return { output: { theme }, summary: i18n.t('aiClient.theme', { theme }) }
      }
      case 'set_unit': {
        const { unit } = SetUnitInputSchema.parse(args)
        engine.setUnit(unit)
        return { output: { unit }, summary: i18n.t('aiClient.unit', { unit }) }
      }
      case 'set_sketchy_mode': {
        const { enabled } = SetSketchyModeInputSchema.parse(args)
        engine.setSketchyMode(enabled)
        return {
          output: { sketchyMode: enabled },
          summary: enabled ? i18n.t('aiClient.enabled') : i18n.t('aiClient.disabled'),
        }
      }
      case 'create_rect_room': {
        const res = engine.createRectRoom(CreateRectRoomInputSchema.parse(args))
        return { output: res, summary: i18n.t('aiClient.room', { roomId: res.roomId }) }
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
              ? i18n.t('aiClient.divider', { wallId: res.wallId })
              : i18n.t('aiClient.draw', { wallId: res.wallId }),
        }
      }
      case 'modify_wall': {
        const input = ModifyWallInputSchema.parse(args)
        engine.modifyWall(input)
        return {
          output: { wallId: input.wallId, digest: engine.getDigest() },
          summary: i18n.t('aiClient.edited', { wallId: input.wallId }),
        }
      }
      case 'remove_wall': {
        const { wallId } = RemoveWallInputSchema.parse(args)
        const removed = engine.removeWall(wallId)
        if (!removed) throw new Error(i18n.t('aiClient.noWall', { wallId }))
        return {
          output: { removed, digest: engine.getDigest() },
          summary: i18n.t('aiClient.removed', { wallId }),
        }
      }
      case 'add_opening': {
        const op = engine.addOpening(AddOpeningInputSchema.parse(args))
        return {
          output: { opening: op, issues: engine.validate() },
          summary: i18n.t('aiClient.opening', { id: op.id }),
        }
      }
      case 'modify_opening': {
        const op = engine.modifyOpening(ModifyOpeningInputSchema.parse(args))
        return {
          output: { opening: op, issues: engine.validate() },
          summary: i18n.t('aiClient.changed', { id: op.id }),
        }
      }
      case 'remove_opening': {
        const { openingId } = RemoveOpeningInputSchema.parse(args)
        const removed = engine.removeOpening(openingId)
        if (!removed) throw new Error(i18n.t('aiClient.missing', { openingId }))
        return {
          output: { removed, issues: engine.validate() },
          summary: i18n.t('aiClient.removeOpening', { openingId }),
        }
      }
      case 'validate_layout': {
        const issues = engine.validate(typeof args.roomId === 'string' ? args.roomId : undefined)
        return {
          output: { issueCount: issues.length, issues },
          summary: i18n.t('aiClient.checked', { total: issues.length }),
        }
      }
      default:
        return {
          output: { error: `Unknown tool: ${name}` },
          summary: i18n.t('aiClient.unknown', { name }),
          isError: true,
        }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { output: { error: msg }, summary: i18n.t('aiClient.failure', { msg }), isError: true }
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
      content: i18n.t('aiClient.system'),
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
      throw new Error(
        i18n.t('aiClient.apiError', { status: resp.status, value: text.slice(0, 200) }),
      )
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
    if (!msg) throw new Error(i18n.t('aiClient.empty'))
    signal?.throwIfAborted()
    const toolCalls = msg.tool_calls ?? []
    if (!Array.isArray(toolCalls)) throw new Error(i18n.t('aiClient.invalid'))
    const reason = choice?.finish_reason
    if (reason && reason !== 'stop' && !(reason === 'tool_calls' && toolCalls.length > 0)) {
      throw new Error(i18n.t('aiClient.unfinished', { reason }))
    }
    if (toolCalls.length === 0) {
      if (failures.size) {
        const errors = new Set([...failures.values()].map((failure) => failure.message))
        throw new Error(i18n.t('aiClient.toolFailure', { value: [...errors].join('；') }))
      }
      if (typeof msg.content !== 'string' || !msg.content.trim())
        throw new Error(i18n.t('aiClient.noResult'))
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
        throw new Error(i18n.t('aiClient.invalid'))
      const parsedArgs: Record<string, unknown> = JSON.parse(tc.function.arguments)
      if (!parsedArgs || typeof parsedArgs !== 'object' || Array.isArray(parsedArgs)) {
        throw new Error(i18n.t('aiClient.arguments'))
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
  throw new Error(i18n.t('aiClient.limit', { value: lastFailure ? `。${lastFailure}` : '' }))
}
