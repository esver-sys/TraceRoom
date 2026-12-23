import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const kitchenUpper: CatalogItemDef = {
  id: 'kitchen_upper',
  name: '橱柜吊柜',
  category: 'kitchen_bath',
  placementType: 'wall_mounted',
  defaultDimensions: { width: 160, depth: 35, height: 72 },
  constraints: {
    minWidth: 60,
    maxWidth: 340,
    minDepth: 30,
    maxDepth: 42,
    minHeight: 55,
    maxHeight: 95,
  },
  defaultElevation: 150,
  defaultColors: { primary: '#F1EFE9', secondary: '#E5E1D8' },
  clearance: {},
  aiHint: '悬挂于橱柜地柜正上方，默认离地 150cm，与地柜合法垂直叠放。',
  buildParts: ({ width, depth, height }) => {
    const doors = Math.max(2, Math.round(width / 50))
    const doorW = (width - 4) / doors
    const parts: GeometryPart[] = [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth,
        height,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ]
    for (let i = 0; i < doors; i++) {
      parts.push({
        kind: 'box',
        x: -(width - 4) / 2 + doorW * (i + 0.5),
        y: depth / 2 + 0.8,
        z: 3,
        width: doorW - 2,
        depth: 1.6,
        height: height - 6,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      })
    }
    return parts
  },
}
