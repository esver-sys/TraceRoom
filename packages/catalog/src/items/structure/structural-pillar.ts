import type { CatalogItemDef } from '../../types.js'

export const structuralPillar: CatalogItemDef = {
  id: 'structural_pillar',
  name: '承重柱',
  category: 'structure',
  placementType: 'floor',
  defaultDimensions: { width: 45, depth: 45, height: 280 },
  constraints: {
    minWidth: 20,
    maxWidth: 150,
    minDepth: 20,
    maxDepth: 150,
    minHeight: 100,
    maxHeight: 360,
  },
  defaultColors: { primary: '#E8E3D9', secondary: '#DCD5C8', frame: '#6F6960' },
  clearance: {},
  aiHint: '建筑承重结构柱，不可随意拆除；家具应顺柱面齐平摆放或留出通行绕行空间。',
  buildParts: ({ width, depth, height }) => {
    const plinthH = Math.min(10, Math.max(4, height * 0.04))
    const capH = Math.min(8, Math.max(4, height * 0.03))
    const shaftH = Math.max(20, height - plinthH - capH)
    const inset = Math.min(1.5, width * 0.04, depth * 0.04)
    return [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth,
        height: plinthH,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: plinthH,
        width: Math.max(10, width - inset * 2),
        depth: Math.max(10, depth - inset * 2),
        height: shaftH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: plinthH + shaftH,
        width,
        depth,
        height: capH,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]
  },
}
