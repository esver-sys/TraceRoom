import { z } from 'zod'

export const SCHEMA_VERSION = '1.0.0' as const

export const ThemeIdSchema = z.enum(['paper_oak', 'blueprint', 'pure_ink'])
export type ThemeId = z.infer<typeof ThemeIdSchema>

export const UnitSchema = z.enum(['mm', 'cm', 'm'])
export type Unit = z.infer<typeof UnitSchema>

export const RoomRoleSchema = z.enum([
  'living_room',
  'bedroom',
  'study',
  'kitchen',
  'bathroom',
  'dining',
  'hallway',
  'balcony',
  'storage',
  'other',
])
export type RoomRole = z.infer<typeof RoomRoleSchema>

export const FloorPatternSchema = z.enum(['none', 'grid', 'wood_plank', 'tile'])
export type FloorPattern = z.infer<typeof FloorPatternSchema>

export const PlacementTypeSchema = z.enum([
  'floor',
  'floor_mat',
  'wall_floor',
  'wall_mounted',
  'in_wall',
  'in_wall_floor',
  'corner',
  'surface',
])
export type PlacementType = z.infer<typeof PlacementTypeSchema>

export const CornerSchema = z.object({
  id: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
})
export type Corner = z.infer<typeof CornerSchema>

export const WallKindSchema = z.enum(['wall', 'divider'])
export type WallKind = z.infer<typeof WallKindSchema>

export const WallSurfaceSchema = z.object({
  color: z.string().min(4),
})
export type WallSurface = z.infer<typeof WallSurfaceSchema>

export const WallSchema = z.object({
  id: z.string().min(1),
  startId: z.string().min(1),
  endId: z.string().min(1),
  kind: WallKindSchema.default('wall'),
  thickness: z.number().positive().default(16),
  height: z.number().positive().default(280),
  isStructural: z.boolean().default(false),
  frontSurface: WallSurfaceSchema.default({ color: '#F5F2EB' }),
  backSurface: WallSurfaceSchema.default({ color: '#ECE8DF' }),
})
export type Wall = z.infer<typeof WallSchema>

export const RoomMetaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: RoomRoleSchema.default('other'),
  cornerIds: z.array(z.string().min(1)).min(3),
  floorColor: z.string().min(4).default('#F3ECE1'),
  floorPattern: FloorPatternSchema.default('wood_plank'),
})
export type RoomMeta = z.infer<typeof RoomMetaSchema>

export const DoorSwingSchema = z.object({
  side: z.enum(['front', 'back']),
  hinge: z.enum(['start', 'end']),
})
export type DoorSwing = z.infer<typeof DoorSwingSchema>

export const OpeningCatalogIdSchema = z.enum([
  'door_single',
  'door_sliding',
  'door_double',
  'door_arch',
  'window_standard',
  'window_floor',
  'window_bay',
])
export type OpeningCatalogId = z.infer<typeof OpeningCatalogIdSchema>

export const OpeningSchema = z.object({
  id: z.string().min(1),
  catalogId: z.string().min(1),
  placementType: z.enum(['in_wall', 'in_wall_floor']),
  wallId: z.string().min(1),
  /** Distance in cm from wall start corner to opening center */
  offsetCm: z.number().nonnegative(),
  width: z.number().positive(),
  height: z.number().positive(),
  sillHeight: z.number().nonnegative().default(0),
  bayDepthCm: z.number().positive().optional(),
  swing: DoorSwingSchema.optional(),
})
export type Opening = z.infer<typeof OpeningSchema>

export const ItemHostSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({
    type: z.literal('wall'),
    wallId: z.string().min(1),
    side: z.enum(['front', 'back']),
  }),
  z.object({
    type: z.literal('corner'),
    cornerId: z.string().min(1),
    primaryWallId: z.string().min(1),
  }),
  z.object({
    type: z.literal('item'),
    itemId: z.string().min(1),
    localX: z.number().finite(),
    localY: z.number().finite(),
  }),
])
export type ItemHost = z.infer<typeof ItemHostSchema>

export const DimensionsSchema = z.object({
  width: z.number().positive(),
  depth: z.number().positive(),
  height: z.number().positive(),
})
export type Dimensions = z.infer<typeof DimensionsSchema>

export const TransformSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite().default(0),
  rotationDeg: z.number().finite().default(0),
})
export type Transform = z.infer<typeof TransformSchema>

export const ColorSlotsSchema = z.object({
  primary: z.string().min(4),
  secondary: z.string().min(4).optional(),
  accent: z.string().min(4).optional(),
  frame: z.string().min(4).optional(),
})
export type ColorSlots = z.infer<typeof ColorSlotsSchema>

export const SceneItemSchema = z.object({
  id: z.string().min(1),
  catalogId: z.string().min(1),
  name: z.string().min(1),
  placementType: PlacementTypeSchema,
  roomId: z.string().min(1).optional(),
  host: ItemHostSchema.default({ type: 'none' }),
  transform: TransformSchema,
  dimensions: DimensionsSchema,
  colors: ColorSlotsSchema,
  locked: z.boolean().default(false),
})
export type SceneItem = z.infer<typeof SceneItemSchema>

export const SceneMetaSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  theme: ThemeIdSchema.default('paper_oak'),
  unit: UnitSchema.default('cm'),
  defaultWallHeight: z.number().positive().default(280),
  sunTime: z.number().min(6).max(19).default(10.5),
  showSunPatch: z.boolean().default(true),
  sketchyMode: z.boolean().default(false),
})
export type SceneMeta = z.infer<typeof SceneMetaSchema>

export const SceneVariantRoomStyleSchema = z.object({
  roomId: z.string().min(1),
  name: z.string().min(1),
  role: RoomRoleSchema.default('other'),
  floorColor: z.string().min(4).default('#F3ECE1'),
  floorPattern: FloorPatternSchema.default('wood_plank'),
})
export type SceneVariantRoomStyle = z.infer<typeof SceneVariantRoomStyleSchema>

export const SceneVariantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  theme: ThemeIdSchema.default('paper_oak'),
  roomStyles: z.array(SceneVariantRoomStyleSchema).default([]),
  items: z.array(SceneItemSchema).default([]),
  createdAt: z.number().finite().default(0),
  updatedAt: z.number().finite().default(0),
})
export type SceneVariant = z.infer<typeof SceneVariantSchema>

export const SceneDocumentSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  meta: SceneMetaSchema,
  floorplan: z.object({
    corners: z.array(CornerSchema),
    walls: z.array(WallSchema),
    rooms: z.array(RoomMetaSchema),
  }),
  openings: z.array(OpeningSchema).default([]),
  items: z.array(SceneItemSchema).default([]),
  activeVariantId: z.string().min(1).optional(),
  variants: z.array(SceneVariantSchema).optional(),
})
export type SceneDocument = z.infer<typeof SceneDocumentSchema>

// Pairing credentials stay outside the scene DSL, including exports and autosave.
export const REMOTE_PAIRING_MINUTES = 30
export const RemotePairingSchema = z.object({
  ownerToken: z.string().regex(/^[a-f0-9]{64}$/),
  clientToken: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.number().int().positive(),
})
export type RemotePairing = z.infer<typeof RemotePairingSchema>

export const RemoteCreateSchema = z.object({ doc: SceneDocumentSchema }).strict()
export const RemoteRevisionSchema = z.object({
  revision: z.number().int().nonnegative(),
})
export const RemoteSnapshotSchema = RemoteCreateSchema.extend(RemoteRevisionSchema.shape)
export type RemoteSnapshot = z.infer<typeof RemoteSnapshotSchema>

export const ValidationCodeSchema = z.enum([
  'ERR_OVERLAP',
  'ERR_OUT_OF_BOUNDS',
  'ERR_DOOR_BLOCKED',
  'WARN_WINDOW_BLOCKED',
  'WARN_PASSAGE_NARROW',
  'WARN_CLEARANCE_CONFLICT',
])
export type ValidationCode = z.infer<typeof ValidationCodeSchema>

export const ValidationIssueSchema = z.object({
  code: ValidationCodeSchema,
  severity: z.enum(['error', 'warning']),
  message: z.string(),
  suggestion: z.string().optional(),
  roomId: z.string().optional(),
  itemIds: z.array(z.string()).default([]),
  openingId: z.string().optional(),
})
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>

export const WallFreeSegmentSchema = z.object({
  startCm: z.number(),
  endCm: z.number(),
  lengthCm: z.number(),
})
export type WallFreeSegment = z.infer<typeof WallFreeSegmentSchema>

export const WallDigestSchema = z.object({
  start: CornerSchema,
  end: CornerSchema,
  wallId: z.string(),
  kind: WallKindSchema.default('wall'),
  side: z.enum(['front', 'back']),
  direction: z.enum(['N', 'S', 'E', 'W', 'DIAGONAL']),
  lengthCm: z.number(),
  openings: z.array(
    z.object({
      id: z.string(),
      catalogId: z.string(),
      startCm: z.number(),
      endCm: z.number(),
    }),
  ),
  freeSegments: z.array(WallFreeSegmentSchema),
})
export type WallDigest = z.infer<typeof WallDigestSchema>

export const RoomDigestSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: RoomRoleSchema,
  areaSqm: z.number(),
  perimeterCm: z.number(),
  boundsCm: z.object({
    minX: z.number(),
    minY: z.number(),
    maxX: z.number(),
    maxY: z.number(),
    width: z.number(),
    depth: z.number(),
  }),
  walls: z.array(WallDigestSchema),
  itemIds: z.array(z.string()),
})
export type RoomDigest = z.infer<typeof RoomDigestSchema>

export const SceneDigestSchema = z.object({
  title: z.string(),
  theme: ThemeIdSchema,
  totalAreaSqm: z.number(),
  rooms: z.array(RoomDigestSchema),
  items: z.array(
    z.object({
      id: z.string(),
      catalogId: z.string(),
      name: z.string(),
      placementType: PlacementTypeSchema,
      roomId: z.string().optional(),
      x: z.number(),
      y: z.number(),
      z: z.number(),
      rotationDeg: z.number(),
      width: z.number(),
      depth: z.number(),
      height: z.number(),
      host: ItemHostSchema,
    }),
  ),
  issues: z.array(ValidationIssueSchema),
})
export type SceneDigest = z.infer<typeof SceneDigestSchema>

export const BomSummarySchema = z.object({
  totalFloorAreaSqm: z.number(),
  totalNetWallAreaSqm: z.number(),
  rooms: z.array(
    z.object({
      roomId: z.string(),
      name: z.string(),
      floorAreaSqm: z.number(),
      netWallAreaSqm: z.number(),
    }),
  ),
  items: z.array(
    z.object({
      catalogId: z.string(),
      name: z.string(),
      count: z.number().int().positive(),
      dimensionsListCm: z.array(z.string()),
    }),
  ),
})
export type BomSummary = z.infer<typeof BomSummarySchema>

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

export const CreateVariantInputSchema = z.object({
  name: z.string().min(1),
  baseVariantId: z.string().min(1).optional(),
  clearItems: z.boolean().default(false),
})
export type CreateVariantInput = z.input<typeof CreateVariantInputSchema>

export const SwitchVariantInputSchema = z.object({
  variantId: z.string().min(1),
})
export type SwitchVariantInput = z.input<typeof SwitchVariantInputSchema>

export const MergeVariantRoomInputSchema = z.object({
  sourceVariantId: z.string().min(1),
  roomId: z.string().min(1),
  includeRoomStyle: z.boolean().default(true),
})
export type MergeVariantRoomInput = z.input<typeof MergeVariantRoomInputSchema>

export function parseSceneDocument(raw: unknown): SceneDocument {
  return SceneDocumentSchema.parse(raw)
}
