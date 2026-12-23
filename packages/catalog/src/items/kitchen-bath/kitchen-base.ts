import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const kitchenBase: CatalogItemDef = {
  id: 'kitchen_base',
  name: '橱柜地柜',
  category: 'kitchen_bath',
  placementType: 'wall_floor',
  defaultDimensions: { width: 180, depth: 60, height: 85 },
  constraints: {
    minWidth: 60,
    maxWidth: 360,
    minDepth: 55,
    maxDepth: 70,
    minHeight: 80,
    maxHeight: 92,
  },
  defaultColors: { primary: '#EEECE7', secondary: '#E0DDD5', frame: '#A49F96' },
  clearance: { front: 80 },
  aiHint: '贴厨房实墙摆放，正上方可加挂橱柜吊柜。',
  buildParts: ({ width, depth, height }) => {
    const doors = Math.max(2, Math.round(width / 55))
    const doorW = (width - 4) / doors
    const parts: GeometryPart[] = [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth,
        height: height - 4,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - 4,
        width,
        depth: depth + 2,
        height: 4,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
    ]
    for (let i = 0; i < doors; i++) {
      parts.push({
        kind: 'box',
        x: -(width - 4) / 2 + doorW * (i + 0.5),
        y: depth / 2 + 0.8,
        z: 10,
        width: doorW - 2,
        depth: 1.6,
        height: height - 18,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      })
    }
    return parts
  },
}
