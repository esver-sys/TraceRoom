import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { type CatalogCategory, listCatalogItems } from '@traceroom/catalog'
import type { TraceRoomEngine } from '@traceroom/core'
import {
  AddOpeningInputSchema,
  AddWallInputSchema,
  CreateRectRoomInputSchema,
  CreateVariantInputSchema,
  MergeVariantRoomInputSchema,
  ModifyItemInputSchema,
  ModifyOpeningInputSchema,
  ModifyWallBaseInputSchema,
  ModifyWallInputSchema,
  PlaceAgainstWallInputSchema,
  PlaceAtPositionInputSchema,
  PlaceRelativeToInputSchema,
  RemoveOpeningInputSchema,
  RemoveWallInputSchema,
  SetSketchyModeInputSchema,
  SetUnitInputSchema,
  SwitchVariantInputSchema,
  ThemeIdSchema,
  UpdateRoomStyleInputSchema,
} from '@traceroom/schema'
import { z } from 'zod'
import rootManifest from '../../../package.json' with { type: 'json' }

function okJson(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  }
}

function errText(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err)
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `Error: ${msg}` }],
  }
}

/**
 * Registers TraceRoom's semantic spatial tools on an McpServer instance.
 */
export function createTraceRoomMcpServer(engine: TraceRoomEngine): McpServer {
  const server = new McpServer({
    name: 'traceroom-mcp',
    version: rootManifest.version,
  })

  server.tool(
    'get_scene_digest',
    '读取当前 3D 白描户型的语义摘要（含房间面积、每面墙的 start/end 端点（id 和厘米坐标）及可用空白墙段、所有物品精确尺寸与当前体检告警）。建议在任何修改前先调用。',
    {
      roomId: z.string().optional().describe('可选：仅返回指定房间的摘要'),
    },
    async ({ roomId }) => {
      try {
        return okJson(engine.getDigest(roomId))
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'list_catalog',
    '查询可用的参数化白描家具与门窗原型库（含默认尺寸、伸缩范围、附着类型与摆放常识）。',
    {
      category: z
        .enum([
          'openings',
          'structure',
          'living',
          'bedroom',
          'dining',
          'study',
          'kitchen_bath',
          'decor',
        ])
        .optional(),
      maxWidth: z.number().positive().optional(),
      maxDepth: z.number().positive().optional(),
    },
    async ({ category, maxWidth, maxDepth }) => {
      const items = listCatalogItems({
        ...(category ? { category: category as CatalogCategory } : {}),
        ...(maxWidth !== undefined ? { maxWidth } : {}),
        ...(maxDepth !== undefined ? { maxDepth } : {}),
      }).map((d) => ({
        id: d.id,
        name: d.name,
        category: d.category,
        placementType: d.placementType,
        defaultDimensions: d.defaultDimensions,
        constraints: d.constraints,
        aiHint: d.aiHint,
      }))
      return okJson({ count: items.length, items })
    },
  )

  server.tool(
    'validate_layout',
    '执行确定性空间体检：检测实体碰撞、穿墙越界、门扇开启干涉、采光遮挡及通道狭窄。',
    {
      roomId: z.string().optional(),
    },
    async ({ roomId }) => {
      const issues = engine.validate(roomId)
      return okJson({
        passed: issues.filter((i) => i.severity === 'error').length === 0,
        issueCount: issues.length,
        issues,
      })
    },
  )

  server.tool(
    'get_bom_summary',
    '核算当前户型的地面净面积、扣除门窗洞口后的墙面净面积，以及家具尺寸采购清单（BOM）。',
    {},
    async () => okJson(engine.getBom()),
  )

  server.tool(
    'export_svg',
    '在无头模式下直接导出当前户型的 2D 建筑白描蓝图 SVG 矢量字符串（默认 blueprint 含尺寸标注/比例尺/指北针/图签，compact 为精简平面图）。',
    {
      preset: z.enum(['blueprint', 'compact']).optional(),
    },
    async ({ preset }) => ({
      content: [{ type: 'text' as const, text: engine.toSvg(preset ? { preset } : undefined) }],
    }),
  )

  server.tool(
    'create_rect_room',
    '创建或拼接一个矩形房间，并自动维护半边拓扑与闭合区域。',
    CreateRectRoomInputSchema.shape,
    async (args) => {
      try {
        const res = engine.createRectRoom(CreateRectRoomInputSchema.parse(args))
        return okJson({ ...res, digest: engine.getDigest(res.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'add_wall',
    '按起止点坐标 (cm) 新增一面实体墙或虚拟分区线（kind: wall | divider），自动处理角点吸附、T 型分割与闭合房间识别。',
    AddWallInputSchema.shape,
    async (args) => {
      try {
        const input = AddWallInputSchema.parse(args)
        const res = engine.addWall(input.x1, input.y1, input.x2, input.y2, {
          kind: input.kind,
          thickness: input.thickness,
          isStructural: input.isStructural,
        })
        return okJson({ ...res, digest: engine.getDigest() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'modify_wall',
    '精细编辑已有墙体：切换实体墙/虚拟分区线，或调整长度、法向平移、移动端点、厚度、高度、承重标记与正背面颜色。',
    ModifyWallBaseInputSchema.shape,
    async (args) => {
      try {
        const input = ModifyWallInputSchema.parse(args)
        engine.modifyWall(input)
        return okJson({ wallId: input.wallId, digest: engine.getDigest() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'remove_wall',
    '删除指定墙体及其上的门窗，并重新识别房间（靠墙家具留在原位并解除墙体绑定）。',
    RemoveWallInputSchema.shape,
    async (args) => {
      try {
        const { wallId } = RemoveWallInputSchema.parse(args)
        const removed = engine.removeWall(wallId)
        return okJson({ removed, digest: engine.getDigest() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'add_opening',
    '在指定实体墙面上开设门洞或窗户（支持单开门、双开门、推拉门、哑口门洞、标准窗、落地窗、外挑飘窗）。',
    AddOpeningInputSchema.shape,
    async (args) => {
      try {
        const op = engine.addOpening(AddOpeningInputSchema.parse(args))
        return okJson({ opening: op, issues: engine.validate() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'modify_opening',
    '修改已有门窗的沿墙中心距、宽高、窗台高度或平开门开启方向。',
    ModifyOpeningInputSchema.shape,
    async (args) => {
      try {
        const op = engine.modifyOpening(ModifyOpeningInputSchema.parse(args))
        return okJson({ opening: op, issues: engine.validate() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'remove_opening',
    '移除指定 ID 的门窗洞口。',
    RemoveOpeningInputSchema.shape,
    async (args) => {
      try {
        const { openingId } = RemoveOpeningInputSchema.parse(args)
        const removed = engine.removeOpening(openingId)
        return okJson({ removed, issues: engine.validate() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'update_room_style',
    '更新指定房间的名称、功能角色、地面淡彩与铺装纹样或内墙颜色。',
    UpdateRoomStyleInputSchema.shape,
    async (args) => {
      try {
        const updated = engine.updateRoomStyle(UpdateRoomStyleInputSchema.parse(args))
        return okJson({ updated })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'apply_theme',
    '切换全局白描纸张主题：paper_oak（素纸原木）、blueprint（工程蓝图）、pure_ink（极简白描）。',
    {
      theme: ThemeIdSchema,
    },
    async ({ theme }) => {
      engine.setTheme(theme)
      return okJson({ theme })
    },
  )

  server.tool(
    'set_unit',
    '切换工程显示与图纸标注的长度单位制（mm / cm / m），内部几何坐标保持厘米不变。',
    SetUnitInputSchema.shape,
    async (args) => {
      try {
        const { unit } = SetUnitInputSchema.parse(args)
        engine.setUnit(unit)
        return okJson({ unit })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'set_sketchy_mode',
    '开关全局手绘笔触感（Sketchy Mode），对白描线条施加无闪烁确定性微扰，同步影响 2D/3D 画布与 SVG 导出。',
    SetSketchyModeInputSchema.shape,
    async (args) => {
      try {
        const { enabled } = SetSketchyModeInputSchema.parse(args)
        engine.setSketchyMode(enabled)
        return okJson({ sketchyMode: enabled })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'place_against_wall',
    '优先推荐：沿指定房间某面墙贴墙摆放家具（自动朝向室内，支持 start/center/end 对齐及自定义尺寸 cm）。',
    PlaceAgainstWallInputSchema.shape,
    async (args) => {
      try {
        const item = engine.placeAgainstWall(PlaceAgainstWallInputSchema.parse(args))
        return okJson({ item, issues: engine.validate(item.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'place_relative_to',
    '优先推荐：相对已有家具摆放（支持 in_front_of / facing / behind / left_of / right_of / on_top_of 台面附着）。',
    PlaceRelativeToInputSchema.shape,
    async (args) => {
      try {
        const item = engine.placeRelativeTo(PlaceRelativeToInputSchema.parse(args))
        return okJson({ item, issues: engine.validate(item.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'place_at_position',
    '兜底工具：按精确中心坐标 (x, y) 与旋转角放置家具。',
    PlaceAtPositionInputSchema.shape,
    async (args) => {
      try {
        const item = engine.placeAtPosition(PlaceAtPositionInputSchema.parse(args))
        return okJson({ item, issues: engine.validate(item.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'modify_item',
    '微调已有家具的位置、旋转角、参数化长宽高尺寸（cm）或配色槽位。',
    ModifyItemInputSchema.shape,
    async (args) => {
      try {
        const item = engine.modifyItem(ModifyItemInputSchema.parse(args))
        return okJson({ item, issues: engine.validate(item.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'remove_item',
    '删除指定 ID 的家具（同时清理附着在其台面上的子物品）。',
    {
      itemId: z.string().min(1),
    },
    async ({ itemId }) => {
      const removed = engine.removeItem(itemId)
      return okJson({ removed, issues: engine.validate() })
    },
  )

  server.tool('undo_last_action', '撤销上一步空间修改操作。', {}, async () =>
    okJson({ undone: engine.undo(), revision: engine.getRevision() }),
  )

  server.tool(
    'list_variants',
    '列出当前工程下的所有装修方案分支，含激活状态、家具数量与空间体检统计。',
    {},
    async () => okJson({ variants: engine.listVariants() }),
  )

  server.tool(
    'create_variant',
    '在当前共享户型底座上派生一个新的装修方案分支并自动切换过去，支持克隆当前软装或清空从毛坯开始。',
    CreateVariantInputSchema.shape,
    async (args) => {
      try {
        const variant = engine.createVariant(CreateVariantInputSchema.parse(args))
        return okJson({ variant, variants: engine.listVariants() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'switch_variant',
    '切换到指定 ID 的装修方案分支（自动保存当前分支快照并保留共享户型底座）。',
    SwitchVariantInputSchema.shape,
    async (args) => {
      try {
        const variant = engine.switchVariant(SwitchVariantInputSchema.parse(args))
        return okJson({ variant, digest: engine.getDigest() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'merge_variant_room',
    '将来源方案分支中指定房间的家具布局与房间样式局部合并到当前激活方案中，其他房间保持不变。',
    MergeVariantRoomInputSchema.shape,
    async (args) => {
      try {
        const result = engine.mergeVariantRoom(MergeVariantRoomInputSchema.parse(args))
        return okJson({ ...result, issues: engine.validate(args.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  return server
}
