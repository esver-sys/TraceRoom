import { readdirSync } from 'node:fs'
import {
  ColorSlotsSchema,
  DimensionsSchema,
  PlacementTypeSchema,
  ThemeIdSchema,
} from '@traceroom/schema'
import { describe, expect, it } from 'vitest'
import {
  CATALOG_ITEMS,
  THEME_PALETTES,
  clampDimensions,
  getCatalogItem,
  getThemePalette,
} from '../../src/index.js'

describe('Catalog public API', () => {
  it('registers every item file under its category and ID', () => {
    const files = readdirSync(new URL('../../src/items/', import.meta.url), {
      encoding: 'utf8',
      recursive: true,
    })
      .filter((file) => file.endsWith('.ts') && file !== 'index.ts')
      .map((file) => file.replaceAll('\\', '/'))
    const registered = CATALOG_ITEMS.map(({ category, id }) =>
      `${category}/${id}.ts`.replaceAll('_', '-'),
    )
    expect(registered.sort()).toEqual(files.sort())
  })

  it('provides a matching palette for every schema theme', () => {
    expect(Object.keys(THEME_PALETTES)).toEqual(ThemeIdSchema.options)
    for (const id of ThemeIdSchema.options) {
      const palette = getThemePalette(id)
      expect(palette).toBe(THEME_PALETTES[id])
      expect(palette.id).toBe(id)
      expect(palette.sunPatchOpacity).toBeGreaterThanOrEqual(0)
      expect(palette.sunPatchOpacity).toBeLessThanOrEqual(1)
    }
  })

  it('accepts every default configuration without correction', () => {
    for (const item of CATALOG_ITEMS) {
      DimensionsSchema.parse(item.defaultDimensions)
      ColorSlotsSchema.parse(item.defaultColors)
      PlacementTypeSchema.parse(item.placementType)
      expect(clampDimensions(item), item.id).toEqual(item.defaultDimensions)
    }
  })

  it('places the four dining table legs in back-to-front order beneath the top with apron rails', () => {
    const table = getCatalogItem('dining_table')
    if (!table) throw new Error('Missing dining_table')
    const parts = table.buildParts({ width: 160, depth: 90, height: 75 })
    const legs = parts.slice(1, 5)
    const aprons = parts.slice(5)
    expect(legs.map(({ x, y }) => [x, y])).toEqual([
      [-72, -37],
      [72, -37],
      [-72, 37],
      [72, 37],
    ])
    for (const leg of legs) {
      expect(leg).toMatchObject({
        kind: 'box',
        z: 0,
        width: 6,
        depth: 6,
        height: 71,
        colorSlot: 'frame',
      })
      expect(leg.height).toBe(parts[0]?.z)
    }
    expect(aprons).toHaveLength(4)
    for (const rail of aprons) {
      expect(rail.z + rail.height).toBe(parts[0]?.z)
    }
  })
})
