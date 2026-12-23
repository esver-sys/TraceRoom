import { describe, expect, it } from 'vitest'
import { clampDimensions, getCatalogItem } from '../../src/index.js'

describe('clampDimensions', () => {
  const door = getCatalogItem('door_single')
  if (!door) throw new Error('Missing door_single')

  it('uses default dimensions for omitted axes without changing the catalog', () => {
    expect(clampDimensions(door, { width: 100, depth: undefined })).toEqual({
      width: 100,
      depth: 16,
      height: 210,
    })
    expect(clampDimensions(door)).toEqual({ width: 90, depth: 16, height: 210 })
  })

  it('clamps each axis independently and preserves fractional dimensions within bounds', () => {
    expect(clampDimensions(door, { width: 0, depth: 41, height: 205.5 })).toEqual({
      width: 70,
      depth: 40,
      height: 205.5,
    })
    expect(clampDimensions(door, { width: 125, depth: 7, height: 250 })).toEqual({
      width: 120,
      depth: 8,
      height: 240,
    })
    expect(clampDimensions(door, { height: 190 }).height).toBe(195)
  })
})
