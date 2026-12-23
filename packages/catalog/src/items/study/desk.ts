import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const desk: CatalogItemDef = {
  id: 'desk',
  name: '极简书桌',
  category: 'study',
  placementType: 'wall_floor',
  defaultDimensions: { width: 140, depth: 65, height: 75 },
  constraints: {
    minWidth: 90,
    maxWidth: 220,
    minDepth: 50,
    maxDepth: 85,
    minHeight: 70,
    maxHeight: 80,
  },
  defaultColors: { primary: '#E8D8BE', frame: '#A99274' },
  clearance: { front: 75 },
  aiHint: '可靠窗或靠侧墙摆放，台面支持附着显示器与台灯，前方预留 75cm 座椅区。',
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
    ...cornerLegs({ kind: 'box', x: width / 2 - 5, y: depth / 2 - 5, size: 5, height: height - 4 }),
  ],
}
