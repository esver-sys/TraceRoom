import type { CatalogItemDef } from '../../types.js'

export const sofaL: CatalogItemDef = {
  id: 'sofa_l',
  name: 'L 型转角沙发',
  category: 'living',
  placementType: 'corner',
  defaultDimensions: { width: 260, depth: 165, height: 82 },
  constraints: {
    minWidth: 200,
    maxWidth: 360,
    minDepth: 130,
    maxDepth: 220,
    minHeight: 70,
    maxHeight: 100,
  },
  defaultColors: {
    primary: '#DCE2D7',
    secondary: '#C9D3C2',
    accent: '#B3C2AA',
    frame: '#CBB89D',
  },
  clearance: { front: 50 },
  aiHint: '适合较大客厅靠墙角摆放，贵妃榻一侧尽量不阻挡阳台门。',
  buildParts: ({ width, depth, height }) => {
    const seatD = 88
    const chaiseW = Math.min(92, width * 0.38)
    const armW = 14
    const seatH = 42
    return [
      // Main body
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + seatD / 2,
        z: 8,
        width,
        depth: seatD,
        height: seatH - 8,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
      // Backrest
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 9,
        z: seatH,
        width: width - armW,
        depth: 18,
        height: height - seatH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Left armrest
      {
        kind: 'box',
        x: -width / 2 + armW / 2,
        y: -depth / 2 + seatD / 2,
        z: 8,
        width: armW,
        depth: seatD,
        height: 58,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Chaise extension on right side
      {
        kind: 'box',
        x: width / 2 - chaiseW / 2,
        y: seatD / 2,
        z: 8,
        width: chaiseW,
        depth: depth - seatD,
        height: seatH - 8,
        colorSlot: 'accent',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - armW / 2,
        y: 0,
        z: 8,
        width: armW,
        depth,
        height: 58,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ]
  },
}
