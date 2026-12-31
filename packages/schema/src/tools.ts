import * as input from './tool-inputs.js'

// A null webDescription reserves the tool for MCP. Both clients use the same input shape.
export const semanticTools = {
  get_scene_digest: {
    input: input.DigestInputSchema,
    description:
      '读取当前 3D 白描户型的语义摘要（含房间面积、每面墙的 start/end 端点（id 和厘米坐标）及可用空白墙段、所有物品精确尺寸与当前体检告警）。建议在任何修改前先调用。',
    webDescription:
      '读取当前户型语义摘要（房间面积、每面墙的 start/end 端点（id 和厘米坐标）及可用空白墙段、现有家具精确尺寸及空间体检告警）。',
  },
  list_catalog: {
    input: input.ListCatalogInputSchema,
    description:
      '查询可用的参数化白描家具与门窗原型库（含默认尺寸、伸缩范围、附着类型与摆放常识）。',
    webDescription: '查询可用的参数化白描家具、建筑结构与门窗原型列表。',
  },
  validate_layout: {
    input: input.RoomQuerySchema,
    description: '执行确定性空间体检：检测实体碰撞、穿墙越界、门扇开启干涉、采光遮挡及通道狭窄。',
    webDescription: '运行空间体检，确认没有碰撞、越界或堵门问题。',
  },
  get_bom_summary: {
    input: input.EmptyInputSchema,
    description:
      '核算当前户型的地面净面积、扣除门窗洞口后的墙面净面积，以及家具尺寸采购清单（BOM）。',
    webDescription: '核算各房间套内地面面积、墙面净面积及家具尺寸汇总清单（BOM）。',
  },
  export_svg: {
    input: input.ExportSvgInputSchema,
    description:
      '在无头模式下直接导出当前户型的 2D 建筑白描蓝图 SVG 矢量字符串（默认 blueprint 含尺寸标注/比例尺/指北针/图签，compact 为精简平面图）。',
    webDescription: null,
  },
  create_rect_room: {
    input: input.CreateRectRoomInputSchema,
    description: '创建或拼接一个矩形房间，并自动维护半边拓扑与闭合区域。',
    webDescription: '新建矩形房间。',
  },
  add_wall: {
    input: input.AddWallInputSchema,
    description:
      '按起止点坐标 (cm) 新增一面实体墙或虚拟分区线（kind: wall | divider），自动处理角点吸附、T 型分割与闭合房间识别。',
    webDescription:
      '按起止点坐标 (cm) 绘制新实体墙或虚拟分区线（kind: wall | divider），自动处理角点吸附、T 型分割与闭合房间识别。',
  },
  modify_wall: {
    input: input.ModifyWallBaseInputSchema,
    description:
      '精细编辑已有墙体：切换实体墙/虚拟分区线，或调整长度、法向平移、移动端点、厚度、高度、承重标记与正背面颜色。',
    webDescription:
      '编辑已有墙体：切换实体墙/虚拟分区线，或调整长度、平移、移动端点、厚度、高度、承重标记或正背面颜色。',
    // The protocol needs an object shape. Execution also enforces mutually exclusive wall edits.
    validate: input.ModifyWallInputSchema,
  },
  remove_wall: {
    input: input.RemoveWallInputSchema,
    description: '删除指定墙体及其上的门窗，并重新识别房间（靠墙家具留在原位并解除墙体绑定）。',
    webDescription: '删除指定 ID 墙体及其上的门窗，并重新识别闭合房间。',
  },
  add_opening: {
    input: input.AddOpeningInputSchema,
    description:
      '在指定实体墙面上开设门洞或窗户（支持单开门、双开门、推拉门、哑口门洞、标准窗、落地窗、外挑飘窗）。',
    webDescription:
      '在指定实体墙体开设门或窗（支持单开门、双开门、推拉门、哑口门洞、标准窗、落地窗、外挑飘窗）。',
  },
  modify_opening: {
    input: input.ModifyOpeningInputSchema,
    description: '修改已有门窗的沿墙中心距、宽高、窗台高度或平开门开启方向。',
    webDescription: '调整已有门窗的中心距、宽高、窗台高度、飘窗外挑深度或开门方向。',
  },
  remove_opening: {
    input: input.RemoveOpeningInputSchema,
    description: '移除指定 ID 的门窗洞口。',
    webDescription: '移除指定 ID 的门窗洞口。',
  },
  update_room_style: {
    input: input.UpdateRoomStyleInputSchema,
    description: '更新指定房间的名称、功能角色、地面淡彩与铺装纹样或内墙颜色。',
    webDescription: '修改房间名称、功能角色、地板铺装纹样与淡彩颜色或内墙颜色。',
  },
  apply_theme: {
    input: input.ApplyThemeInputSchema,
    description:
      '切换全局白描纸张主题：paper_oak（素纸原木）、blueprint（工程蓝图）、pure_ink（极简白描）。',
    webDescription: '切换全局纸张白描主题。',
  },
  set_unit: {
    input: input.SetUnitInputSchema,
    description: '切换工程显示与图纸标注的长度单位制（mm / cm / m），内部几何坐标保持厘米不变。',
    webDescription: '切换工程界面与图纸标注的长度单位制（mm / cm / m）。',
  },
  set_sketchy_mode: {
    input: input.SetSketchyModeInputSchema,
    description:
      '开关全局手绘笔触感（Sketchy Mode），对白描线条施加无闪烁确定性微扰，同步影响 2D/3D 画布与 SVG 导出。',
    webDescription: '开关全局手绘笔触模式（Sketchy Mode）。',
  },
  place_against_wall: {
    input: input.PlaceAgainstWallInputSchema,
    description:
      '优先推荐：沿指定房间某面墙贴墙摆放家具（自动朝向室内，支持 start/center/end 对齐及自定义尺寸 cm）。',
    webDescription: '优先使用：靠房间指定墙面摆放家具，自动朝向室内。',
  },
  place_relative_to: {
    input: input.PlaceRelativeToInputSchema,
    description:
      '优先推荐：相对已有家具摆放（支持 in_front_of / facing / behind / left_of / right_of / on_top_of 台面附着）。',
    webDescription:
      '优先使用：相对已有家具摆放（in_front_of / facing / behind / left_of / right_of / on_top_of）。',
  },
  place_at_position: {
    input: input.PlaceAtPositionInputSchema,
    description: '兜底工具：按精确中心坐标 (x, y) 与旋转角放置家具。',
    webDescription: '按精确坐标 (x, y) 放置家具（单位 cm，台面物品可指定 surfaceHostId）。',
  },
  modify_item: {
    input: input.ModifyItemInputSchema,
    description: '微调已有家具的位置、旋转角、参数化长宽高尺寸（cm）或配色槽位。',
    webDescription: '调整已有家具的位置、标高、旋转角、尺寸、名称、锁定状态或颜色。',
  },
  remove_item: {
    input: input.RemoveItemInputSchema,
    description: '删除指定 ID 的家具（同时清理附着在其台面上的子物品）。',
    webDescription: '移除指定 ID 家具。',
  },
  undo_last_action: {
    input: input.EmptyInputSchema,
    description: '撤销上一步空间修改操作。',
    webDescription: null,
  },
} as const
