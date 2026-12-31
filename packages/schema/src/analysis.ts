import { z } from 'zod'
import { PlacementTypeSchema } from './catalog.js'
import { ThemeIdSchema } from './document.js'
import { RoomRoleSchema } from './document.js'
import { CornerSchema } from './document.js'
import { WallKindSchema } from './document.js'
import { ItemHostSchema } from './document.js'

export const ValidationCodeSchema = z.enum([
  'ERR_OVERLAP',
  'ERR_OUT_OF_BOUNDS',
  'ERR_DOOR_BLOCKED',
  'WARN_WINDOW_BLOCKED',
  'WARN_PASSAGE_NARROW',
  'WARN_CLEARANCE_CONFLICT',
])
export type ValidationCode = z.infer<typeof ValidationCodeSchema>

const PlanPointSchema = CornerSchema.omit({ id: true })

export const ValidationIssueSchema = z.object({
  code: ValidationCodeSchema,
  severity: z.enum(['error', 'warning']),
  message: z.string(),
  suggestion: z.string().optional(),
  roomId: z.string().optional(),
  itemIds: z.array(z.string()).default([]),
  openingId: z.string().optional(),
  clearance: z
    .object({
      side: z.enum(['front', 'back', 'left', 'right']),
      zone: z.array(PlanPointSchema).length(4),
      requiredCm: z.number().positive(),
    })
    .optional(),
  passage: z
    .object({
      start: PlanPointSchema,
      end: PlanPointSchema,
      gapCm: z.number().nonnegative(),
      requiredCm: z.number().positive(),
    })
    .optional(),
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
