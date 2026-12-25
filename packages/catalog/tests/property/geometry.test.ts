import type { Dimensions } from '@traceroom/schema'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { CATALOG_ITEMS, type CatalogItemDef } from '../../src/index.js'

function checkParts(item: CatalogItemDef, dimensions: Dimensions) {
  const parts = item.buildParts(Object.freeze(dimensions))
  expect(parts.length).toBeGreaterThan(0)
  expect(item.buildParts({ ...dimensions })).toEqual(parts)
  for (const part of parts) {
    expect([part.x, part.y, part.z].every(Number.isFinite)).toBe(true)
    expect([part.width, part.depth, part.height].every((n) => Number.isFinite(n) && n > 0)).toBe(
      true,
    )
    if (part.topWidth !== undefined) {
      expect(Number.isFinite(part.topWidth) && part.topWidth > 0).toBe(true)
    }
    if (part.radialSegments !== undefined) {
      expect(Number.isInteger(part.radialSegments) && part.radialSegments >= 6).toBe(true)
    }
    for (const deg of [part.rotXDeg, part.rotYDeg, part.rotZDeg]) {
      if (deg !== undefined) expect(Number.isFinite(deg)).toBe(true)
    }
    expect(item.defaultColors[part.colorSlot]).toBeDefined()
  }
}

function size(min: number, max: number) {
  return fc.double({ min, max, noNaN: true })
}

describe('Parametric geometry', () => {
  it.each(CATALOG_ITEMS)('$id generates valid parts across its size range', (item) => {
    const c = item.constraints
    checkParts(item, { ...item.defaultDimensions })
    // Random samples rarely exercise all eight combinations of extreme dimensions.
    for (const width of [c.minWidth, c.maxWidth]) {
      for (const depth of [c.minDepth, c.maxDepth]) {
        for (const height of [c.minHeight, c.maxHeight]) {
          checkParts(item, { width, depth, height })
        }
      }
    }
    const dimensions = fc.record({
      width: size(c.minWidth, c.maxWidth),
      depth: size(c.minDepth, c.maxDepth),
      height: size(c.minHeight, c.maxHeight),
    })
    fc.assert(
      fc.property(dimensions, (dim) => checkParts(item, dim)),
      { numRuns: 25 },
    )
  })
})
