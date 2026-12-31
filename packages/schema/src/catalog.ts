import { z } from 'zod'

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
export const CatalogCategorySchema = z.enum([
  'openings',
  'structure',
  'living',
  'bedroom',
  'dining',
  'study',
  'kitchen_bath',
  'decor',
])
export type CatalogCategory = z.infer<typeof CatalogCategorySchema>
