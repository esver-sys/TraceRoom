import { z } from 'zod'
import { CatalogCategorySchema } from './catalog.js'
import { ThemeIdSchema } from './document.js'
import { UnitSchema } from './document.js'
import { RoomRoleSchema } from './document.js'
import { FloorPatternSchema } from './document.js'
import { CornerSchema } from './document.js'
import { WallKindSchema } from './document.js'
import { WallSchema } from './document.js'
import { DoorSwingSchema } from './document.js'
import { OpeningCatalogIdSchema } from './document.js'
import { OpeningSchema } from './document.js'
import { DimensionsSchema } from './document.js'
import { ColorSlotsSchema } from './document.js'
import { SceneItemSchema } from './document.js'

// Semantic Tool Input Schemas (shared by Built-in AI & External MCP)
export const PlaceAgainstWallInputSchema = z.object({
  catalogId: z.string().min(1),
  roomId: z.string().min(1),
  wallId: z.string().min(1),
  align: z.enum(['start', 'center', 'end']).default('center'),
  offsetCm: z.number().finite().default(0),
  dimensions: DimensionsSchema.partial().optional(),
  colors: ColorSlotsSchema.partial().optional(),
  name: z.string().min(1).optional(),
})
export type PlaceAgainstWallInput = z.input<typeof PlaceAgainstWallInputSchema>

export const PlaceRelativeToInputSchema = z.object({
  catalogId: z.string().min(1),
  targetItemId: z.string().min(1),
  relation: z.enum(['in_front_of', 'behind', 'left_of', 'right_of', 'facing', 'on_top_of']),
  gapCm: z.number().finite().default(40),
  align: z.enum(['start', 'center', 'end']).default('center'),
  dimensions: DimensionsSchema.partial().optional(),
  colors: ColorSlotsSchema.partial().optional(),
  name: z.string().min(1).optional(),
})
export type PlaceRelativeToInput = z.input<typeof PlaceRelativeToInputSchema>

export const PlaceAtPositionInputSchema = z.object({
  surfaceHostId: z.string().min(1).optional(),
  catalogId: z.string().min(1),
  roomId: z.string().min(1).optional(),
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite().optional(),
  rotationDeg: z.number().finite().default(0),
  dimensions: DimensionsSchema.partial().optional(),
  colors: ColorSlotsSchema.partial().optional(),
  name: z.string().min(1).optional(),
})
export type PlaceAtPositionInput = z.input<typeof PlaceAtPositionInputSchema>

export const AddWallInputSchema = z.object({
  x1: z.number().finite(),
  y1: z.number().finite(),
  x2: z.number().finite(),
  y2: z.number().finite(),
  kind: WallKindSchema.optional(),
  thickness: z.number().finite().positive().optional(),
  isStructural: z.boolean().optional(),
})
export type AddWallInput = z.input<typeof AddWallInputSchema>

export const ModifyWallBaseInputSchema = z.object({
  wallId: WallSchema.shape.id,
  kind: WallKindSchema.optional(),
  lengthCm: z.number().finite().min(10).optional(),
  shiftCm: z.number().finite().optional(),
  corner: CornerSchema.optional(),
  thickness: z.number().finite().positive().optional(),
  height: z.number().finite().positive().optional(),
  isStructural: z.boolean().optional(),
  frontColor: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  backColor: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
})

export const ModifyWallInputSchema = ModifyWallBaseInputSchema.refine(
  (v) => [v.lengthCm, v.shiftCm, v.corner].filter((x) => x !== undefined).length <= 1,
  '一次只能调整长度、平移墙体或移动一个端点',
)
export type ModifyWallInput = z.input<typeof ModifyWallInputSchema>

export const ModifyWallGroupInputSchema = ModifyWallBaseInputSchema.omit({
  wallId: true,
  corner: true,
})
  .extend({
    wallIds: z.array(WallSchema.shape.id).min(1),
    translation: CornerSchema.omit({ id: true }).optional(),
  })
  .refine(
    (v) => [v.lengthCm, v.shiftCm, v.translation].filter((x) => x !== undefined).length <= 1,
    '一次只能调整总长或整体平移墙体',
  )
export type ModifyWallGroupInput = z.input<typeof ModifyWallGroupInputSchema>

export const MoveSelectionInputSchema = z.object({
  selectedWallIds: z.array(WallSchema.shape.id),
  selectedOpeningIds: z.array(OpeningSchema.shape.id),
  selectedItemIds: z.array(SceneItemSchema.shape.id),
  translation: CornerSchema.omit({ id: true }),
})
export type MoveSelectionInput = z.input<typeof MoveSelectionInputSchema>

export const DetachWallEndInputSchema = z.object({
  wallId: WallSchema.shape.id,
  cornerId: CornerSchema.shape.id,
})
export type DetachWallEndInput = z.input<typeof DetachWallEndInputSchema>

export const RemoveWallInputSchema = z.object({
  wallId: WallSchema.shape.id,
})
export type RemoveWallInput = z.input<typeof RemoveWallInputSchema>

export const AddOpeningInputSchema = z.object({
  wallId: z.string().min(1),
  catalogId: OpeningCatalogIdSchema,
  offsetCm: z.number().nonnegative(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  sillHeight: z.number().nonnegative().optional(),
  bayDepthCm: z.number().positive().optional(),
  swing: DoorSwingSchema.optional(),
})
export type AddOpeningInput = z.input<typeof AddOpeningInputSchema>

export const ModifyOpeningInputSchema = AddOpeningInputSchema.omit({
  wallId: true,
  catalogId: true,
})
  .partial()
  .extend({ openingId: OpeningSchema.shape.id })
export type ModifyOpeningInput = z.input<typeof ModifyOpeningInputSchema>

export const RemoveOpeningInputSchema = z.object({
  openingId: OpeningSchema.shape.id,
})
export type RemoveOpeningInput = z.input<typeof RemoveOpeningInputSchema>

export const CreateRectRoomInputSchema = z.object({
  name: z.string().min(1),
  role: RoomRoleSchema.default('living_room'),
  x: z.number().finite().default(0),
  y: z.number().finite().default(0),
  widthCm: z.number().min(120).max(2000),
  depthCm: z.number().min(120).max(2000),
  floorColor: z.string().min(4).optional(),
  floorPattern: FloorPatternSchema.optional(),
  clearExisting: z.boolean().default(false),
})
export type CreateRectRoomInput = z.input<typeof CreateRectRoomInputSchema>

export const ModifyItemInputSchema = z.object({
  itemId: z.string().min(1),
  x: z.number().finite().optional(),
  y: z.number().finite().optional(),
  z: z.number().finite().optional(),
  rotationDeg: z.number().finite().optional(),
  dimensions: DimensionsSchema.partial().optional(),
  colors: ColorSlotsSchema.partial().optional(),
  name: z.string().min(1).optional(),
  locked: z.boolean().optional(),
})
export type ModifyItemInput = z.input<typeof ModifyItemInputSchema>

export const UpdateRoomStyleInputSchema = z.object({
  roomId: z.string().min(1),
  name: z.string().min(1).optional(),
  role: RoomRoleSchema.optional(),
  floorColor: z.string().min(4).optional(),
  floorPattern: FloorPatternSchema.optional(),
  wallColor: z.string().min(4).optional(),
})
export type UpdateRoomStyleInput = z.input<typeof UpdateRoomStyleInputSchema>

export const SetUnitInputSchema = z.object({
  unit: UnitSchema,
})
export type SetUnitInput = z.input<typeof SetUnitInputSchema>

export const SetSketchyModeInputSchema = z.object({
  enabled: z.boolean(),
})
export type SetSketchyModeInput = z.input<typeof SetSketchyModeInputSchema>
export const DigestInputSchema = z.object({
  roomId: z.string().optional().describe('可选：仅返回指定房间的摘要'),
})
export const RoomQuerySchema = z.object({ roomId: z.string().optional() })
export const ListCatalogInputSchema = z.object({
  category: CatalogCategorySchema.optional(),
  maxWidth: z.number().positive().optional(),
  maxDepth: z.number().positive().optional(),
})
export const ApplyThemeInputSchema = z.object({ theme: ThemeIdSchema })
export const RemoveItemInputSchema = z.object({ itemId: z.string().min(1) })
export const ExportSvgInputSchema = z.object({
  preset: z.enum(['blueprint', 'compact']).optional(),
})
export const EmptyInputSchema = z.object({})
