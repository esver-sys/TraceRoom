import type { CatalogItemDef } from '../../types.js'

export const tvWall: CatalogItemDef = {
  id: 'tv_wall',
  name: '壁挂电视',
  category: 'living',
  placementType: 'wall_mounted',
  defaultDimensions: { width: 145, depth: 8, height: 84 },
  constraints: {
    minWidth: 90,
    maxWidth: 220,
    minDepth: 5,
    maxDepth: 15,
    minHeight: 55,
    maxHeight: 130,
  },
  defaultElevation: 95,
  defaultColors: { primary: '#494E54', secondary: '#35393E', frame: '#2E3236' },
  clearance: { front: 180 },
  aiHint: '壁挂在电视柜正上方离地 90~100cm，与电视柜垂向不冲突。',
  buildParts: ({ width, depth, height }) => {
    const panelD = Math.max(2.6, Math.min(4.2, depth * 0.45))
    const mountD = Math.max(1.5, depth - panelD - 0.8)
    const soundbarH = Math.min(6, height * 0.08)
    const tvH = height - soundbarH - 2
    const bezel = 2.6

    return [
      // Rear VESA mounting bracket
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + mountD / 2,
        z: soundbarH + 2 + tvH * 0.25,
        width: width * 0.42,
        depth: mountD,
        height: tvH * 0.46,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Ultra-slim outer TV chassis
      {
        kind: 'box',
        x: 0,
        y: depth / 2 - panelD / 2 - 0.6,
        z: soundbarH + 2,
        width,
        depth: panelD,
        height: tvH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Recessed matte screen surface
      {
        kind: 'box',
        x: 0,
        y: depth / 2 - 0.4,
        z: soundbarH + 2 + bezel,
        width: width - bezel * 2,
        depth: 0.9,
        height: tvH - bezel * 2,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      // Sleek minimalist soundbar mounted directly below
      {
        kind: 'box',
        x: 0,
        y: depth / 2 - panelD / 2,
        z: 0,
        width: width * 0.64,
        depth: Math.max(3, panelD + 0.8),
        height: soundbarH,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]
  },
}
