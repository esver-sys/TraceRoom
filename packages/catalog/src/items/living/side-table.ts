import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const sideTable: CatalogItemDef = {
  id: 'side_table',
  name: '圆边几',
  category: 'living',
  placementType: 'floor',
  defaultDimensions: { width: 46, depth: 46, height: 54 },
  constraints: {
    minWidth: 34,
    maxWidth: 68,
    minDepth: 34,
    maxDepth: 68,
    minHeight: 42,
    maxHeight: 68,
  },
  defaultColors: { primary: '#EADBC3', secondary: '#DECAA9', frame: '#9C8568' },
  clearance: {},
  aiHint: '轻巧灵活，常置于沙发扶手旁、休闲椅侧或床边，台面支持放置台灯与咖啡杯。',
  buildParts: ({ width, depth, height }) => {
    const topH = 2.6
    const legH = height - topH
    const rX = width * 0.34
    const rY = depth * 0.34
    const parts: GeometryPart[] = [
      // Circular tray-profile tabletop
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height - topH,
        width,
        depth,
        radialSegments: 24,
        height: topH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Subtle recessed under-top hub plate
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height - topH - 2.6,
        width: width * 0.64,
        depth: depth * 0.64,
        radialSegments: 20,
        height: 2.6,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Lower circular brace shelf
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height * 0.34,
        width: width * 0.56,
        depth: depth * 0.56,
        radialSegments: 20,
        height: 1.8,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]

    // Graceful three-legged tripod frame spaced 120° apart
    for (let i = 0; i < 3; i++) {
      const deg = i * 120 + 30
      const rad = (deg * Math.PI) / 180
      const lx = Math.cos(rad) * rX
      const ly = Math.sin(rad) * rY
      parts.push({
        kind: 'cylinder',
        x: lx,
        y: ly,
        z: 0,
        width: 2.8,
        topWidth: 4,
        depth: 2.8,
        radialSegments: 12,
        height: legH,
        rotYDeg: -Math.cos(rad) * 5,
        rotXDeg: -Math.sin(rad) * 5,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      })
    }

    return parts
  },
}
