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
  defaultColors: { primary: '#EAE2D3', secondary: '#DFD6C5', accent: '#D0C4AF' },
  clearance: {},
  aiHint: '属于地面层，可压在沙发前脚和茶几下方，不计实体碰撞。',
  buildParts: ({ width, depth, height }) => {
    const border = Math.min(14, Math.min(width, depth) * 0.1)
    const innerPad = border + Math.min(8, Math.min(width, depth) * 0.06)
    const stripeW = Math.max(3, Math.min(6, width * 0.025))
    return [
      // Base woven mat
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
      // Recessed outer accent frame band
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height + 0.12,
        width: width - border * 2,
        depth: depth - border * 2,
        height: 0.22,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      // Inner soft woven field
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height + 0.36,
        width: width - innerPad * 2,
        depth: depth - innerPad * 2,
        height: 0.2,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Subtle woven end stripes on left & right sides
      {
        kind: 'box',
        x: -width / 2 + border * 0.5,
        y: 0,
        z: height + 0.12,
        width: stripeW,
        depth: depth - 10,
        height: 0.22,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - border * 0.5,
        y: 0,
        z: height + 0.12,
        width: stripeW,
        depth: depth - 10,
        height: 0.22,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
    ]
  },
}
