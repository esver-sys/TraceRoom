import { type Vec2, pointInPolygon, polygonSignedArea } from '@traceroom/core'
import { describe, expect, it } from 'vitest'
import { clipPolygonToConcavePolygon } from '../../src/layers/floor-layer.js'
import { sketchifyLineSegments } from '../../src/shared/materials.js'

function totalArea(polys: readonly Vec2[][]): number {
  return polys.reduce((sum, p) => sum + Math.abs(polygonSignedArea(p)), 0)
}

describe('Deterministic sketchy line jitter', () => {
  it('subdivides long segments deterministically, preserves endpoints, and is direction-invariant', () => {
    const forward = sketchifyLineSegments([0, 0, 0, 300, 0, 0])
    const forwardAgain = sketchifyLineSegments([0, 0, 0, 300, 0, 0])
    const reversed = sketchifyLineSegments([300, 0, 0, 0, 0, 0])

    expect(forward).toEqual(forwardAgain)
    expect(forward).toEqual(reversed)
    expect(forward.length).toBeGreaterThan(6)

    // Endpoints stay tightly anchored at (0,0,0) and (300,0,0)
    expect(forward.slice(0, 3)).toEqual([0, 0, 0])
    expect(forward.slice(-3)).toEqual([300, 0, 0])

    // Interior knots stay subtly bounded perpendicular to the segment
    let maxOffset = 0
    for (let i = 0; i < forward.length; i += 3) {
      const y = forward[i + 1] ?? 0
      const z = forward[i + 2] ?? 0
      maxOffset = Math.max(maxOffset, Math.hypot(y, z))
    }
    expect(maxOffset).toBeGreaterThan(0.05)
    expect(maxOffset).toBeLessThan(1.5)

    // Short segments (< 8cm) pass through unchanged
    expect(sketchifyLineSegments([10, 2, 5, 14, 2, 5])).toEqual([10, 2, 5, 14, 2, 5])
  })
})

describe('Concave room polygon sun-patch clipping', () => {
  it('clips sun patches accurately inside an L-shaped concave room without leaking into the notch', () => {
    // L-shaped room: [0..600]x[0..300] union [0..300]x[300..600] (notch is [300..600]x[300..600])
    const lRoom: Vec2[] = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 300 },
      { x: 300, y: 300 },
      { x: 300, y: 600 },
      { x: 0, y: 600 },
    ]

    // Quad spanning across the reflex corner (300, 300): [200..450] x [200..450]
    // Analytical intersection with L-room = 250*250 - 150*150 (notch [300..450]x[300..450]) = 40,000 cm²
    const quad: Vec2[] = [
      { x: 200, y: 200 },
      { x: 450, y: 200 },
      { x: 450, y: 450 },
      { x: 200, y: 450 },
    ]

    const pieces = clipPolygonToConcavePolygon(quad, lRoom)
    expect(pieces.length).toBeGreaterThan(0)
    expect(totalArea(pieces)).toBeCloseTo(40000, 0)

    for (const poly of pieces) {
      for (const pt of poly) {
        expect(pointInPolygon(pt, lRoom, 0.2)).toBe(true)
        // Must never penetrate strictly inside the cutout notch
        expect(pt.x > 300.2 && pt.y > 300.2).toBe(false)
      }
    }
  })

  it('clips a sun quad cleanly across a U-shaped concave courtyard', () => {
    // U-shaped room with inner notch [200..400] x [200..500]
    const uRoom: Vec2[] = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 500 },
      { x: 400, y: 500 },
      { x: 400, y: 200 },
      { x: 200, y: 200 },
      { x: 200, y: 500 },
      { x: 0, y: 500 },
    ]

    // Quad [100..500] x [150..350] -> total 400*200 = 80,000; notch overlap [200..400]x[200..350] = 30,000 -> 50,000 cm²
    const quad: Vec2[] = [
      { x: 100, y: 150 },
      { x: 500, y: 150 },
      { x: 500, y: 350 },
      { x: 100, y: 350 },
    ]

    const pieces = clipPolygonToConcavePolygon(quad, uRoom)
    expect(totalArea(pieces)).toBeCloseTo(50000, 0)
    for (const poly of pieces) {
      for (const pt of poly) {
        expect(pointInPolygon(pt, uRoom, 0.2)).toBe(true)
      }
    }
  })
})
