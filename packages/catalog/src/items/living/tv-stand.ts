import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const tvStand: CatalogItemDef = {
  id: 'tv_stand',
  name: '电视地柜',
  category: 'living',
  placementType: 'wall_floor',
  defaultDimensions: { width: 180, depth: 42, height: 48 },
  constraints: {
    minWidth: 100,
    maxWidth: 300,
    minDepth: 32,
    maxDepth: 55,
    minHeight: 35,
    maxHeight: 65,
  },
  defaultColors: { primary: '#E9DFCE', secondary: '#DFD2BD', frame: '#B59D7C' },
  clearance: { front: 45 },
  aiHint: '靠在沙发对面实墙，上方可配壁挂电视。',
  buildParts: ({ width, depth, height }) => {
    const legH = 12
    const bodyH = height - legH
    const bays = Math.max(2, Math.round(width / 55))
    const bayW = (width - 6) / bays
    const parts: GeometryPart[] = [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: legH,
        width,
        depth,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      ...cornerLegs({ kind: 'box', x: width / 2 - 8, y: depth / 2 - 6, size: 4, height: legH }),
    ]
    for (let i = 0; i < bays; i++) {
      parts.push({
        kind: 'box',
        x: -(width - 6) / 2 + bayW * (i + 0.5),
        y: depth / 2 + 0.8,
        z: legH + 4,
        width: bayW - 3,
        depth: 1.6,
        height: bodyH - 8,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      })
    }
    return parts
  },
}
