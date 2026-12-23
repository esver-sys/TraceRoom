import { describe, expect, it } from 'vitest'
import { CATALOG_ITEMS, getCatalogItem, listCatalogItems } from '../../src/index.js'

describe('Catalog registry', () => {
  it('resolves each unique ID to the registered definition', () => {
    const ids = CATALOG_ITEMS.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const item of CATALOG_ITEMS) expect(getCatalogItem(item.id)).toBe(item)
    expect(getCatalogItem('unknown_item')).toBeUndefined()
  })

  it('preserves the order used by the sidebar and returns an independent list', () => {
    const items = listCatalogItems()
    expect(items).not.toBe(CATALOG_ITEMS)
    expect(items.map((item) => item.id)).toEqual([
      'door_single',
      'door_sliding',
      'window_standard',
      'window_floor',
      'sofa_3seat',
      'sofa_l',
      'armchair',
      'coffee_table',
      'tv_stand',
      'tv_wall',
      'rug',
      'dining_table',
      'dining_chair',
      'bed_double',
      'nightstand',
      'wardrobe',
      'desk',
      'office_chair',
      'bookshelf',
      'kitchen_base',
      'kitchen_upper',
      'fridge',
      'toilet',
      'vanity',
      'plant_pot',
      'lamp_table',
      'monitor_setup',
      'wall_art',
    ])
  })

  it('combines category and available space using inclusive minimum dimensions', () => {
    const space = { category: 'dining', maxWidth: 40, maxDepth: 42 } as const
    expect(listCatalogItems(space).map((item) => item.id)).toEqual(['dining_chair'])
    expect(listCatalogItems({ ...space, maxWidth: 39 })).toEqual([])
    expect(listCatalogItems({ ...space, maxDepth: 41 })).toEqual([])
    expect(listCatalogItems({ category: 'dining' })).toHaveLength(2)
  })
})
