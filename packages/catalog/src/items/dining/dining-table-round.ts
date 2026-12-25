import type { CatalogItemDef } from '../../types.js'

export const diningTableRound: CatalogItemDef = {
  id: 'dining_table_round',
  name: '圆形餐桌',
  category: 'dining',
  placementType: 'floor',
  defaultDimensions: { width: 110, depth: 110, height: 75 },
  constraints: {
    minWidth: 75,
    maxWidth: 160,
    minDepth: 75,
    maxDepth: 160,
    minHeight: 70,
    maxHeight: 80,
  },
  defaultColors: { primary: '#E7D3B5', secondary: '#D9C29F', frame: '#B2946C' },
  clearance: { front: 70, back: 70, left: 70, right: 70 },
  aiHint: '中柱底座便于餐椅环绕收放，适合中小餐厅或开放式客餐一体空间。',
  buildParts: ({ width, depth, height }) => {
    const topH = 4
    const apronH = 4.5
    const baseFootH = 4
    const colH = height - topH - apronH - baseFootH
    const baseSpanW = width * 0.62
    const baseSpanD = depth * 0.62

    return [
      // Smooth circular solid wood tabletop
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height - topH,
        width,
        depth,
        radialSegments: 28,
        height: topH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Recessed circular under-apron ring
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height - topH - apronH,
        width: width * 0.78,
        depth: depth * 0.78,
        radialSegments: 26,
        height: apronH,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Sculpted architectural tapered central column
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: baseFootH,
        width: Math.min(22, width * 0.2),
        topWidth: Math.min(16, width * 0.14),
        depth: Math.min(22, depth * 0.2),
        radialSegments: 20,
        height: colH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Crossed horizontal floor stabilizer blades
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width: baseSpanW,
        depth: 9,
        height: baseFootH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width: 9,
        depth: baseSpanD,
        height: baseFootH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Subtle angled architectural fin ribs along the column
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: baseFootH,
        width: baseSpanW * 0.64,
        depth: 3.4,
        height: colH * 0.55,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: baseFootH,
        width: 3.4,
        depth: baseSpanD * 0.64,
        height: colH * 0.55,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]
  },
}
