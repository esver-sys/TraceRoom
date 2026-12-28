import type { ColorSlots, Dimensions, PlacementType, ThemeId } from '@traceroom/schema'

export type CatalogCategory =
  | 'openings'
  | 'structure'
  | 'living'
  | 'bedroom'
  | 'dining'
  | 'study'
  | 'kitchen_bath'
  | 'decor'

export type ColorSlotKey = 'primary' | 'secondary' | 'accent' | 'frame'

export interface GeometryPart {
  kind: 'box' | 'cylinder'
  /** Local center X in cm (width axis) */
  x: number
  /** Local center Y in cm (depth axis, +Y is front facing into room) */
  y: number
  /** Local bottom Z in cm (height axis, 0 is item base) */
  z: number
  width: number
  depth: number
  height: number
  /** Optional top width in cm for tapered cylinders (cones / frustums). Defaults to `width`. */
  topWidth?: number | undefined
  /** Optional radial segment count for cylinders (defaults to 16). */
  radialSegments?: number | undefined
  /** Optional local pitch around X axis in degrees (+ tilts top forward toward +Y, - reclines toward -Y). */
  rotXDeg?: number | undefined
  /** Optional local roll around Y axis in degrees (+ tilts top right toward +X). */
  rotYDeg?: number | undefined
  /** Optional local yaw around vertical Z axis in degrees (plan rotation matching scene convention). */
  rotZDeg?: number | undefined
  colorSlot: ColorSlotKey
  edgeLevel: 'primary' | 'detail'
}

export interface ClearanceSpec {
  front?: number
  back?: number
  left?: number
  right?: number
}

export interface DimensionConstraints {
  minWidth: number
  maxWidth: number
  minDepth: number
  maxDepth: number
  minHeight: number
  maxHeight: number
}

export interface CatalogItemDef {
  id: string
  name: string
  category: CatalogCategory
  placementType: PlacementType
  defaultDimensions: Dimensions
  constraints: DimensionConstraints
  defaultElevation?: number
  defaultColors: ColorSlots
  clearance: ClearanceSpec
  aiHint: string
  buildParts: (dim: Dimensions) => GeometryPart[]
}

export interface ThemePalette {
  id: ThemeId
  name: string
  background: string
  paperGrid: string
  wallTop: string
  wallFill: string
  wallCutawayLine: string
  structuralLine: string
  primaryLine: string
  detailLine: string
  auxLine: string
  floorDefault: string
  selectionAccent: string
  sunPatchColor: string
  sunPatchOpacity: number
  diffAdded: string
  diffRemoved: string
}

export interface PartialDimensionsInput {
  width?: number | undefined
  depth?: number | undefined
  height?: number | undefined
}
