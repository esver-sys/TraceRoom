import { apronRails, cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const coffeeTable: CatalogItemDef = {
  id: 'coffee_table',
  name: '原木茶几',
  category: 'living',
  placementType: 'floor',
  defaultDimensions: { width: 120, depth: 60, height: 42 },
  constraints: {
    minWidth: 60,
    maxWidth: 160,
    minDepth: 45,
    maxDepth: 95,
    minHeight: 32,
    maxHeight: 55,
  },
  defaultColors: { primary: '#E6D4B8', secondary: '#DBC4A2', frame: '#BFA582' },
  clearance: { front: 35, back: 35 },
  aiHint: '常置于沙发正前方 40~45cm 处。',
  buildParts: ({ width, depth, height }) => {
    const topH = 3.5
    const apronH = 4.2
    const legInsetX = Math.min(10, width * 0.12)
    const legInsetY = Math.min(8, depth * 0.14)
    const shelfZ = Math.max(10, height * 0.3)
    const shelfW = width - legInsetX * 2 - 2
    const shelfD = depth - legInsetY * 2 - 4
    const slats = Math.max(3, Math.min(5, Math.round(shelfD / 11)))
    const slatPitch = shelfD / slats
    const slatD = Math.max(3, slatPitch - 2.6)

    const parts: GeometryPart[] = [
      // Clean solid oak tabletop
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - topH,
        width,
        depth,
        height: topH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Recessed perimeter apron frame
      ...apronRails({
        width: width - legInsetX * 1.6,
        depth: depth - legInsetY * 1.6,
        z: height - topH - apronH,
        height: apronH,
        thickness: 2.2,
      }),
      // Tapered cylindrical legs with gentle Nordic splay
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - legInsetX,
        y: depth / 2 - legInsetY,
        size: 3.4,
        topSize: 5,
        radialSegments: 14,
        splayDeg: 3,
        height: height - topH,
      }),
      // Lower shelf side crossbars
      {
        kind: 'box',
        x: -shelfW / 2,
        y: 0,
        z: shelfZ - 1.2,
        width: 2.6,
        depth: shelfD + 2,
        height: 2.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: shelfW / 2,
        y: 0,
        z: shelfZ - 1.2,
        width: 2.6,
        depth: shelfD + 2,
        height: 2.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]

    // Slatted open storage shelf
    for (let i = 0; i < slats; i++) {
      parts.push({
        kind: 'box',
        x: 0,
        y: -shelfD / 2 + slatPitch * (i + 0.5),
        z: shelfZ + 0.6,
        width: shelfW,
        depth: slatD,
        height: 1.8,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      })
    }

    return parts
  },
}
