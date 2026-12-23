import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const bookshelf: CatalogItemDef = {
  id: 'bookshelf',
  name: '开放书架',
  category: 'study',
  placementType: 'wall_floor',
  defaultDimensions: { width: 100, depth: 34, height: 195 },
  constraints: {
    minWidth: 50,
    maxWidth: 240,
    minDepth: 26,
    maxDepth: 45,
    minHeight: 90,
    maxHeight: 240,
  },
  defaultColors: { primary: '#E9DEC9', secondary: '#DFD2B9', frame: '#B79E7B' },
  clearance: { front: 50 },
  aiHint: '靠墙立放，适合书房或客厅侧墙。',
  buildParts: ({ width, depth, height }) => {
    const shelves = Math.max(3, Math.round(height / 38))
    const parts: GeometryPart[] = [
      {
        kind: 'box',
        x: -width / 2 + 1.5,
        y: 0,
        z: 0,
        width: 3,
        depth,
        height,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - 1.5,
        y: 0,
        z: 0,
        width: 3,
        depth,
        height,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 1,
        z: 0,
        width: width - 6,
        depth: 2,
        height,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]
    for (let i = 0; i <= shelves; i++) {
      const z = (i / shelves) * (height - 3)
      parts.push({
        kind: 'box',
        x: 0,
        y: 0,
        z,
        width: width - 6,
        depth,
        height: 3,
        colorSlot: 'primary',
        edgeLevel: i === 0 || i === shelves ? 'primary' : 'detail',
      })
    }
    return parts
  },
}
