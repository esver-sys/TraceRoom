import { cornerLegs } from '../../geometry/legs.js'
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
  buildParts: ({ width, depth, height }) => [
    {
      kind: 'box',
      x: 0,
      y: 0,
      z: height - 4,
      width,
      depth,
      height: 4,
      colorSlot: 'primary',
      edgeLevel: 'primary',
    },
    ...cornerLegs({ kind: 'box', x: width / 2 - 8, y: depth / 2 - 8, size: 6, height: height - 4 }),
  ],
}
