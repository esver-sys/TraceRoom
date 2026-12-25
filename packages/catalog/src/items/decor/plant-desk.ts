import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const plantDesk: CatalogItemDef = {
  id: 'plant_desk',
  name: '桌面小盆栽',
  category: 'decor',
  placementType: 'surface',
  defaultDimensions: { width: 18, depth: 18, height: 24 },
  constraints: {
    minWidth: 12,
    maxWidth: 30,
    minDepth: 12,
    maxDepth: 30,
    minHeight: 14,
    maxHeight: 38,
  },
  defaultColors: {
    primary: '#B7CEB2',
    secondary: '#9FBD99',
    accent: '#87A882',
    frame: '#E4D4BE',
  },
  clearance: {},
  aiHint: '属于台面承托物品，可摆在书桌、茶几、餐桌、床头柜或矮书柜上增添生机。',
  buildParts: ({ width, depth, height }) => {
    const potW = width * 0.62
    const potD = depth * 0.62
    const potH = height * 0.44
    const foliageSpan = height - potH

    const parts: GeometryPart[] = [
      // Tapered ceramic mini cup planter
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 0,
        width: potW * 0.76,
        topWidth: potW,
        depth: potD * 0.76,
        radialSegments: 20,
        height: potH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Soil pad at rim
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: potH - 0.3,
        width: potW * 0.84,
        depth: potD * 0.84,
        radialSegments: 16,
        height: 0.6,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
    ]

    const leaves = [
      { deg: 0, reach: 0.24, hRatio: 0.35, tilt: 42, slot: 'accent' as const },
      { deg: 72, reach: 0.26, hRatio: 0.52, tilt: 36, slot: 'primary' as const },
      { deg: 144, reach: 0.25, hRatio: 0.44, tilt: 40, slot: 'secondary' as const },
      { deg: 216, reach: 0.24, hRatio: 0.66, tilt: 30, slot: 'primary' as const },
      { deg: 288, reach: 0.22, hRatio: 0.82, tilt: 22, slot: 'secondary' as const },
    ]

    for (const lf of leaves) {
      const rad = (lf.deg * Math.PI) / 180
      parts.push({
        kind: 'cylinder',
        x: Math.sin(rad) * width * lf.reach,
        y: Math.cos(rad) * depth * lf.reach,
        z: potH + foliageSpan * lf.hRatio,
        width: Math.max(4, width * 0.38),
        depth: Math.max(5, depth * 0.48),
        radialSegments: 14,
        height: 1.1,
        rotZDeg: -lf.deg,
        rotXDeg: lf.tilt,
        colorSlot: lf.slot,
        edgeLevel: 'primary',
      })
    }

    return parts
  },
}
