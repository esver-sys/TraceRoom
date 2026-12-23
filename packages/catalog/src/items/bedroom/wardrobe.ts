import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const wardrobe: CatalogItemDef = {
  id: 'wardrobe',
  name: '定制衣柜',
  category: 'bedroom',
  placementType: 'wall_floor',
  defaultDimensions: { width: 180, depth: 60, height: 220 },
  constraints: {
    minWidth: 80,
    maxWidth: 360,
    minDepth: 50,
    maxDepth: 70,
    minHeight: 180,
    maxHeight: 265,
  },
  defaultColors: { primary: '#EFEAE1', secondary: '#E5DFD3', frame: '#B5A897' },
  clearance: { front: 60 },
  aiHint: '靠实墙摆放，避免遮挡窗户与卧室门开启区，前方留 60cm 开门空间。',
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
        height,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ]
    for (let i = 0; i < doors; i++) {
      const dx = -(width - 4) / 2 + doorW * (i + 0.5)
      parts.push({
        kind: 'box',
        x: dx,
        y: depth / 2 + 0.8,
        z: 8,
        width: doorW - 2,
        depth: 1.6,
        height: height - 12,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      })
      parts.push({
        kind: 'box',
        x: dx + (i % 2 === 0 ? doorW * 0.32 : -doorW * 0.32),
        y: depth / 2 + 2.2,
        z: height * 0.42,
        width: 2,
        depth: 1.4,
        height: 28,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      })
    }
    return parts
  },
}
