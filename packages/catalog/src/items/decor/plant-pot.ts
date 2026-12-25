import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const plantPot: CatalogItemDef = {
  id: 'plant_pot',
  name: '落地龟背竹',
  category: 'decor',
  placementType: 'floor',
  defaultDimensions: { width: 42, depth: 42, height: 118 },
  constraints: {
    minWidth: 24,
    maxWidth: 70,
    minDepth: 24,
    maxDepth: 70,
    minHeight: 45,
    maxHeight: 180,
  },
  defaultColors: {
    primary: '#B8CEB4',
    secondary: '#A3BF9E',
    accent: '#8EAD89',
    frame: '#DFCDB8',
  },
  clearance: {},
  aiHint: '适合点缀窗边、沙发旁或墙角空隙，活跃白描画面。',
  buildParts: ({ width, depth, height }) => {
    const potW = width * 0.62
    const potD = depth * 0.62
    const potH = Math.max(16, Math.min(44, height * 0.32))
    const foliageSpan = height - potH
    const leafScaleW = width * 0.44
    const leafScaleD = depth * 0.56

    const parts: GeometryPart[] = [
      // Ceramic saucer dish
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 0,
        width: potW * 0.84,
        topWidth: potW * 0.92,
        depth: potD * 0.84,
        radialSegments: 20,
        height: 2.2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Tapered architectural ceramic planter pot
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 2.2,
        width: potW * 0.72,
        topWidth: potW,
        depth: potD * 0.72,
        radialSegments: 20,
        height: potH - 4.2,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Crisp planter rim collar
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: potH - 2,
        width: potW * 1.03,
        depth: potD * 1.03,
        radialSegments: 20,
        height: 2.4,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Soil disc inside pot top
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: potH - 0.3,
        width: potW * 0.86,
        depth: potD * 0.86,
        radialSegments: 18,
        height: 0.8,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
    ]

    // Radiating botanical stems and sculpted angled Monstera foliage paddles
    const leaves = [
      { deg: 15, reach: 0.25, hRatio: 0.36, tilt: 38, scale: 0.9, slot: 'accent' as const },
      { deg: 78, reach: 0.28, hRatio: 0.5, tilt: 34, scale: 0.95, slot: 'primary' as const },
      { deg: 142, reach: 0.26, hRatio: 0.42, tilt: 40, scale: 0.9, slot: 'secondary' as const },
      { deg: 205, reach: 0.28, hRatio: 0.62, tilt: 30, scale: 1.0, slot: 'primary' as const },
      { deg: 268, reach: 0.25, hRatio: 0.56, tilt: 35, scale: 0.92, slot: 'accent' as const },
      { deg: 325, reach: 0.22, hRatio: 0.78, tilt: 26, scale: 0.85, slot: 'secondary' as const },
      { deg: 110, reach: 0.14, hRatio: 0.9, tilt: 20, scale: 0.76, slot: 'primary' as const },
    ]

    for (const lf of leaves) {
      const rad = (lf.deg * Math.PI) / 180
      const sin = Math.sin(rad)
      const cos = Math.cos(rad)
      const leafZ = potH + foliageSpan * lf.hRatio
      const leafX = sin * (width * lf.reach)
      const leafY = cos * (depth * lf.reach)
      const stemH = Math.max(8, leafZ - potH + 3)

      // Slender angled plant stem emerging from soil
      parts.push({
        kind: 'cylinder',
        x: leafX * 0.46,
        y: leafY * 0.46,
        z: potH - 1,
        width: 1.6,
        topWidth: 1.1,
        depth: 1.6,
        radialSegments: 8,
        height: stemH,
        rotZDeg: -lf.deg,
        rotXDeg: 18,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      })

      // Broad tilted elliptical botanical leaf blade
      parts.push({
        kind: 'cylinder',
        x: leafX,
        y: leafY,
        z: leafZ,
        width: Math.max(6, leafScaleW * lf.scale),
        depth: Math.max(8, leafScaleD * lf.scale),
        radialSegments: 16,
        height: 1.4,
        rotZDeg: -lf.deg,
        rotXDeg: lf.tilt,
        colorSlot: lf.slot,
        edgeLevel: 'primary',
      })
    }

    return parts
  },
}
