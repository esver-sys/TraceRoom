import type { CatalogItemDef } from '../../types.js'

export const rug: CatalogItemDef = {
  id: 'rug',
  name: '编织地毯',
  category: 'living',
  placementType: 'floor_mat',
  defaultDimensions: { width: 240, depth: 170, height: 1.2 },
  constraints: {
    minWidth: 100,
    maxWidth: 420,
    minDepth: 80,
    maxDepth: 340,
    minHeight: 0.5,
    maxHeight: 3,
  },
  defaultColors: { primary: '#EAE2D3', accent: '#D8CEBC' },
  clearance: {},
  aiHint: '属于地面层，可压在沙发前脚和茶几下方，不计实体碰撞。',
  buildParts: ({ width, depth, height }) => [
    {
      kind: 'box',
      x: 0,
      y: 0,
      z: 0,
      width,
      depth,
      height,
      colorSlot: 'primary',
      edgeLevel: 'detail',
    },
    {
      kind: 'box',
      x: 0,
      y: 0,
      z: height + 0.12,
      width: width - 16,
      depth: depth - 16,
      height: 0.25,
      colorSlot: 'accent',
      edgeLevel: 'detail',
    },
  ],
}
