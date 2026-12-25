import { apronRails, cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const diningTable: CatalogItemDef = {
  id: 'dining_table',
  name: '实木餐桌',
  category: 'dining',
  placementType: 'floor',
  defaultDimensions: { width: 140, depth: 80, height: 75 },
  constraints: {
    minWidth: 80,
    maxWidth: 240,
    minDepth: 70,
    maxDepth: 115,
    minHeight: 70,
    maxHeight: 80,
  },
  defaultColors: { primary: '#E5CFAF', frame: '#B89B73' },
  clearance: { front: 75, back: 75, left: 60, right: 60 },
  aiHint: '四边建议留出 70~80cm 供餐椅拉出与通行。',
  buildParts: ({ width, depth, height }) => {
    const topH = 4
    const apronH = 5.5
    return [
      // Solid wood tabletop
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
      // Four sturdy corner legs in back-to-front order beneath the top
      ...cornerLegs({
        kind: 'box',
        x: width / 2 - 8,
        y: depth / 2 - 8,
        size: 6,
        height: height - topH,
      }),
      // Recessed perimeter apron frame connecting the legs beneath the top
      ...apronRails({
        width: width - 16,
        depth: depth - 16,
        z: height - topH - apronH,
        height: apronH,
        thickness: 2.6,
      }),
    ]
  },
}
