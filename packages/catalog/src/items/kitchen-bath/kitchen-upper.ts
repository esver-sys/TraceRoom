import { cabinetDoors } from '../../geometry/cabinet.js'
import type { CatalogItemDef } from '../../types.js'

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
  defaultColors: { primary: '#F1EFE9', secondary: '#E5E1D8', frame: '#ADA69A' },
  clearance: {},
  aiHint: '悬挂于橱柜地柜正上方，默认离地 150cm，与地柜合法垂直叠放。',
  buildParts: ({ width, depth, height }) => {
    const doors = Math.max(2, Math.round(width / 48))
    return [
      // Main wall-hung carcase
      {
        kind: 'box',
        x: 0,
        y: -1,
        z: 1.4,
        width,
        depth: depth - 2,
        height: height - 1.4,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Subtle under-cabinet LED light bar strip
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 8,
        z: 0,
        width: width - 8,
        depth: 4,
        height: 1.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Framed upper doors with low ergonomic horizontal bar pulls
      ...cabinetDoors({
        width: width - 3,
        frontY: depth / 2 - 0.2,
        z: 2.2,
        height: height - 3.6,
        count: doors,
        doorDepth: 1.8,
        handleStyle: 'horizontal',
        handleZRatio: 0.14,
      }),
    ]
  },
}
