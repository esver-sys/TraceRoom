import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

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
  defaultColors: { primary: '#E6D4B8', frame: '#BFA582' },
  clearance: { front: 35, back: 35 },
  aiHint: '常置于沙发正前方 40~45cm 处。',
  buildParts: ({ width, depth, height }) => {
    const topH = 4
    const legInsetX = Math.min(10, width * 0.12)
    const legInsetY = Math.min(8, depth * 0.15)
    return [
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
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height * 0.36,
        width: width - legInsetX * 2,
        depth: depth - legInsetY * 2,
        height: 3,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      ...cornerLegs({
        kind: 'box',
        x: width / 2 - legInsetX,
        y: depth / 2 - legInsetY,
        size: 5,
        height: height - topH,
      }),
    ]
  },
}
