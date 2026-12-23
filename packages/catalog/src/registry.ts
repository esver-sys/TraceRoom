import { CATALOG_ITEMS } from './items/index.js'
import type { CatalogCategory, CatalogItemDef } from './types.js'

const CATALOG_MAP = new Map<string, CatalogItemDef>(CATALOG_ITEMS.map((item) => [item.id, item]))

export function getCatalogItem(id: string): CatalogItemDef | undefined {
  return CATALOG_MAP.get(id)
}

export function listCatalogItems(filter?: {
  category?: CatalogCategory
  maxWidth?: number
  maxDepth?: number
}): CatalogItemDef[] {
  return CATALOG_ITEMS.filter((item) => {
    if (filter?.category && item.category !== filter.category) return false
    if (filter?.maxWidth !== undefined && item.constraints.minWidth > filter.maxWidth) return false
    if (filter?.maxDepth !== undefined && item.constraints.minDepth > filter.maxDepth) return false
    return true
  })
}
