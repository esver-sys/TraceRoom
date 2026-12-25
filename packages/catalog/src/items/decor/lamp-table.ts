import type { CatalogItemDef } from '../../types.js'

export const lampTable: CatalogItemDef = {
  id: 'lamp_table',
  name: '圆罩台灯',
  category: 'decor',
  placementType: 'surface',
  defaultDimensions: { width: 26, depth: 26, height: 42 },
  constraints: {
    minWidth: 16,
    maxWidth: 40,
    minDepth: 16,
    maxDepth: 40,
    minHeight: 28,
    maxHeight: 62,
  },
  defaultColors: { primary: '#F5E7C6', secondary: '#E8D8B2', frame: '#8A7E6E' },
  clearance: {},
  aiHint: '属于台面承托物品，可放在书桌、床头柜、边几或餐边柜上方（on_top_of）。',
  buildParts: ({ width, depth, height }) => {
    const baseH = 3.2
    const collarH = 4.5
    const shadeH = height * 0.43
    const shadeZ = height - shadeH - 2
    const stemH = Math.max(8, shadeZ - baseH - collarH + 4)

    return [
      // Weighted circular pedestal base
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 0,
        width: width * 0.56,
        topWidth: width * 0.5,
        depth: depth * 0.56,
        radialSegments: 22,
        height: baseH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Sculpted lower ceramic/wood neck vase collar
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: baseH,
        width: width * 0.34,
        topWidth: width * 0.2,
        depth: depth * 0.34,
        radialSegments: 20,
        height: collarH,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Slender metallic lamp stem
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: baseH + collarH,
        width: 2.2,
        depth: 2.2,
        radialSegments: 12,
        height: stemH,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Graceful tapered truncated-cone linen lampshade
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: shadeZ,
        width,
        topWidth: width * 0.62,
        depth,
        radialSegments: 24,
        height: shadeH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Delicate top brass finial knob
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: shadeZ + shadeH,
        width: 2.8,
        topWidth: 1.6,
        depth: 2.8,
        radialSegments: 12,
        height: 2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]
  },
}
