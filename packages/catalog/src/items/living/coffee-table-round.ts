import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const coffeeTableRound: CatalogItemDef = {
  id: 'coffee_table_round',
  name: '圆形茶几',
  category: 'living',
  placementType: 'floor',
  defaultDimensions: { width: 82, depth: 82, height: 42 },
  constraints: {
    minWidth: 50,
    maxWidth: 125,
    minDepth: 50,
    maxDepth: 125,
    minHeight: 30,
    maxHeight: 55,
  },
  defaultColors: { primary: '#E8D7BC', secondary: '#DBC6A5', frame: '#B79C78' },
  clearance: { front: 35, back: 35 },
  aiHint: '圆润无尖角，适合中小客厅或 L 型沙发前，台面可放茶具或小盆栽。',
  buildParts: ({ width, depth, height }) => {
    const topH = 3.4
    const shelfZ = Math.max(10, height * 0.32)
    const legH = height - topH
    const rx = width * 0.33
    const ry = depth * 0.33

    const parts: GeometryPart[] = [
      // Smooth circular solid wood tabletop
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height - topH,
        width,
        depth,
        radialSegments: 26,
        height: topH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Recessed circular under-apron collar
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height - topH - 3.6,
        width: width * 0.78,
        depth: depth * 0.78,
        radialSegments: 24,
        height: 3.6,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Lower circular open magazine shelf
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: shelfZ,
        width: width * 0.72,
        depth: depth * 0.72,
        radialSegments: 24,
        height: 2.2,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]

    // Four tapered splayed Nordic legs positioned around the circle
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      parts.push({
        kind: 'cylinder',
        x: sx * rx,
        y: sy * ry,
        z: 0,
        width: 3.2,
        topWidth: 4.8,
        depth: 3.2,
        radialSegments: 14,
        height: legH,
        rotYDeg: sx < 0 ? 5 : -5,
        rotXDeg: sy < 0 ? 5 : -5,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      })
    }

    return parts
  },
}
