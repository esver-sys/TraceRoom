import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const sofa3seat: CatalogItemDef = {
  id: 'sofa_3seat',
  name: '直排布艺沙发',
  category: 'living',
  placementType: 'wall_floor',
  defaultDimensions: { width: 220, depth: 90, height: 82 },
  constraints: {
    minWidth: 140,
    maxWidth: 340,
    minDepth: 75,
    maxDepth: 115,
    minHeight: 70,
    maxHeight: 100,
  },
  defaultColors: {
    primary: '#DCE2D7',
    secondary: '#C6D0BE',
    accent: '#B8C6B0',
    frame: '#CBB89D',
  },
  clearance: { front: 60 },
  aiHint: '宜靠实墙居中摆放，正对电视墙；前方 40~50cm 常搭配茶几。',
  buildParts: ({ width, depth, height }) => {
    const armW = Math.min(16, width * 0.1)
    const backD = Math.min(18, depth * 0.22)
    const legH = 12
    const seatH = Math.min(42, height * 0.52)
    const innerW = width - armW * 2
    const cushions = Math.max(2, Math.round(innerW / 68))
    const cushionW = innerW / cushions
    const parts: GeometryPart[] = [
      // Base plinth / frame
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: legH,
        width,
        depth,
        height: 14,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 8,
        y: depth / 2 - 8,
        size: 5,
        height: legH,
      }),
      // Left & right armrests
      {
        kind: 'box',
        x: -width / 2 + armW / 2,
        y: 0,
        z: legH + 14,
        width: armW,
        depth,
        height: height * 0.52,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - armW / 2,
        y: 0,
        z: legH + 14,
        width: armW,
        depth,
        height: height * 0.52,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Backrest
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + backD / 2,
        z: legH + 14,
        width: innerW,
        depth: backD,
        height: height - legH - 14,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ]
    for (let i = 0; i < cushions; i++) {
      const cx = -innerW / 2 + cushionW * (i + 0.5)
      parts.push({
        kind: 'box',
        x: cx,
        y: backD / 2,
        z: legH + 14,
        width: cushionW - 2,
        depth: depth - backD - 2,
        height: seatH - legH - 14,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      })
      parts.push({
        kind: 'box',
        x: cx,
        y: -depth / 2 + backD + 7,
        z: seatH,
        width: cushionW - 6,
        depth: 13,
        height: Math.max(20, height - seatH - 4),
        colorSlot: 'accent',
        edgeLevel: 'detail',
      })
    }
    return parts
  },
}
