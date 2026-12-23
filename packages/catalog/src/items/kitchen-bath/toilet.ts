import type { CatalogItemDef } from '../../types.js'

export const toilet: CatalogItemDef = {
  id: 'toilet',
  name: '坐便器',
  category: 'kitchen_bath',
  placementType: 'wall_floor',
  defaultDimensions: { width: 40, depth: 68, height: 76 },
  constraints: {
    minWidth: 36,
    maxWidth: 46,
    minDepth: 62,
    maxDepth: 74,
    minHeight: 70,
    maxHeight: 84,
  },
  defaultColors: { primary: '#F5F7F8', secondary: '#E8EDF0' },
  clearance: { front: 60, left: 20, right: 20 },
  aiHint: '靠卫生间墙面，前方至少保留 60cm 净空。',
  buildParts: ({ width, depth, height }) => [
    {
      kind: 'box',
      x: 0,
      y: -depth / 2 + 10,
      z: 36,
      width,
      depth: 20,
      height: height - 36,
      colorSlot: 'primary',
      edgeLevel: 'primary',
    },
    {
      kind: 'cylinder',
      x: 0,
      y: 8,
      z: 0,
      width: width - 4,
      depth: depth - 24,
      height: 40,
      colorSlot: 'secondary',
      edgeLevel: 'primary',
    },
  ],
}
