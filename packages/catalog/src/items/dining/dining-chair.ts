import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const diningChair: CatalogItemDef = {
  id: 'dining_chair',
  name: '木质餐椅',
  category: 'dining',
  placementType: 'floor',
  defaultDimensions: { width: 46, depth: 48, height: 82 },
  constraints: {
    minWidth: 40,
    maxWidth: 58,
    minDepth: 42,
    maxDepth: 58,
    minHeight: 74,
    maxHeight: 94,
  },
  defaultColors: { primary: '#E6D6BE', frame: '#B59C7A' },
  clearance: { back: 30 },
  aiHint: '摆在餐桌旁时正面朝向餐桌中心。',
  buildParts: ({ width, depth, height }) => [
    {
      kind: 'box',
      x: 0,
      y: 0,
      z: 42,
      width,
      depth,
      height: 4,
      colorSlot: 'primary',
      edgeLevel: 'primary',
    },
    {
      kind: 'box',
      x: 0,
      y: -depth / 2 + 2.5,
      z: 46,
      width,
      depth: 5,
      height: height - 46,
      colorSlot: 'primary',
      edgeLevel: 'primary',
    },
    ...cornerLegs({ kind: 'box', x: width / 2 - 4, y: depth / 2 - 4, size: 4, height: 42 }),
  ],
}
