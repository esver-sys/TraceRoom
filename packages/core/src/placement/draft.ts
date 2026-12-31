import { getCatalogItem } from '@traceroom/catalog'
import type { PlacementType, SceneItem } from '@traceroom/schema'
import { type Vec2, normalizeAngleDeg } from '../geometry/math.js'

export const SURFACE_HOST_CATALOG_IDS: ReadonlySet<string> = new Set([
  'desk',
  'desk_l',
  'nightstand',
  'coffee_table',
  'coffee_table_round',
  'side_table',
  'dining_table',
  'dining_table_round',
  'tv_stand',
  'shoe_cabinet',
  'sideboard',
  'bar_counter',
  'dresser',
  'bookcase_low',
  'kitchen_base',
  'kitchen_island',
  'washer',
])

export interface SnapGuideLine {
  kind: 'wall' | 'align' | 'surface'
  start: Vec2
  end: Vec2
}

export interface ClearanceRuler {
  direction: 'front' | 'back' | 'left' | 'right'
  from: Vec2
  to: Vec2
  distanceCm: number
  targetKind: 'wall' | 'item' | 'surface_edge'
  tight: boolean
}

export interface ItemPlacementDraft {
  id?: string | undefined
  catalogId: string
  placementType: PlacementType
  dimensions: { width: number; depth: number; height: number }
  x: number
  y: number
  z: number
  rotationDeg: number
}

export interface SnapItemOptions {
  disableSnap?: boolean | undefined
  autoRotateToWall?: boolean | undefined
  wallSnapThresholdCm?: number | undefined
  alignSnapThresholdCm?: number | undefined
  preferredSurfaceHostId?: string | undefined
  gridStepCm?: number | undefined
}

export interface SnappedItemResult {
  x: number
  y: number
  z: number
  rotationDeg: number
  roomId: string | undefined
  host: SceneItem['host']
  snappedWall: boolean
  snappedCorner: boolean
  snappedAlign: boolean
  guides: SnapGuideLine[]
  error: string | null
  blockingError: boolean
}

export function isSurfaceHostItem(item: SceneItem): boolean {
  return SURFACE_HOST_CATALOG_IDS.has(item.catalogId)
}

export function createItemPreviewDraft(
  catalogId: string,
  x: number,
  y: number,
  rotationDeg = 0,
): ItemPlacementDraft | null {
  const def = getCatalogItem(catalogId)
  if (!def) return null
  return {
    catalogId: def.id,
    placementType: def.placementType,
    dimensions: { ...def.defaultDimensions },
    x,
    y,
    z: def.defaultElevation ?? 0,
    rotationDeg: normalizeAngleDeg(rotationDeg),
  }
}
