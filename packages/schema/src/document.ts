import { z } from 'zod'
import { PlacementTypeSchema } from './catalog.js'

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
})
export type SceneDocument = z.infer<typeof SceneDocumentSchema>

export function parseSceneDocument(raw: unknown): SceneDocument {
  return SceneDocumentSchema.parse(raw)
}
