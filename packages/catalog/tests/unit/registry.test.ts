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
      'door_double',
      'door_arch',
      'window_standard',
      'window_floor',
      'window_bay',
      'structural_pillar',
      'pipe_shaft',
      'sofa_3seat',
      'sofa_l',
      'armchair',
      'coffee_table',
      'coffee_table_round',
      'side_table',
      'tv_stand',
      'tv_wall',
      'shoe_cabinet',
      'ottoman',
      'rug',
      'dining_table',
      'dining_table_round',
      'dining_chair',
      'sideboard',
      'bar_counter',
      'bar_stool',
      'bed_double',
      'bed_single',
      'nightstand',
      'wardrobe',
      'dresser',
      'dressing_table',
      'mirror_floor',
      'desk',
      'desk_l',
      'office_chair',
      'bookshelf',
      'bookcase_low',
      'kitchen_base',
      'kitchen_upper',
      'kitchen_island',
      'fridge',
      'toilet',
      'vanity',
      'shower_enclosure',
      'bathtub',
      'washer',
      'plant_pot',
      'plant_desk',
      'lamp_table',
      'floor_lamp',
      'monitor_setup',
      'coffee_machine',
      'wall_art',
      'ac_wall',
      'cat_tree',
    ])
  })

  it('combines category and available space using inclusive minimum dimensions', () => {
    const space = { category: 'dining', maxWidth: 40, maxDepth: 42 } as const
    expect(listCatalogItems(space).map((item) => item.id)).toEqual(['dining_chair', 'bar_stool'])
    expect(listCatalogItems({ ...space, maxWidth: 34, maxDepth: 34 }).map((i) => i.id)).toEqual([
      'bar_stool',
    ])
    expect(listCatalogItems({ ...space, maxWidth: 33 })).toEqual([])
    expect(listCatalogItems({ ...space, maxDepth: 33 })).toEqual([])
    expect(listCatalogItems({ category: 'dining' })).toHaveLength(6)
  })
})
