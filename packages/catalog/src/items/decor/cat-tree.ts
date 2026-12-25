import type { CatalogItemDef } from '../../types.js'

export const catTree: CatalogItemDef = {
  id: 'cat_tree',
  name: '实木猫爬架',
  category: 'decor',
  placementType: 'floor',
  defaultDimensions: { width: 58, depth: 52, height: 145 },
  constraints: {
    minWidth: 45,
    maxWidth: 85,
    minDepth: 42,
    maxDepth: 75,
    minHeight: 95,
    maxHeight: 185,
  },
  defaultColors: {
    primary: '#E8D9BF',
    secondary: '#F1EAE0',
    accent: '#D5C2A3',
    frame: '#B59B78',
  },
  clearance: {},
  aiHint: '适合摆在落地窗边或客厅阳光充足的墙角，为猫咪提供观景与攀爬空间。',
  buildParts: ({ width, depth, height }) => {
    const baseH = 3.6
    const stepZ = height * 0.32
    const houseZ = height * 0.56
    const houseH = Math.min(34, height * 0.23)
    const houseW = Math.min(38, width * 0.64)
    const houseD = Math.min(36, depth * 0.66)
    const topZ = height - 8
    const postDiam = 8.5

    return [
      // Heavy solid wood base plate
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth,
        height: baseH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Left sisal-wrapped vertical scratching column rising to condo house
      {
        kind: 'cylinder',
        x: -width * 0.24,
        y: -depth * 0.12,
        z: baseH,
        width: postDiam,
        depth: postDiam,
        radialSegments: 16,
        height: houseZ - baseH,
        colorSlot: 'accent',
        edgeLevel: 'primary',
      },
      // Right lower sisal scratching column rising to stepping perch
      {
        kind: 'cylinder',
        x: width * 0.24,
        y: depth * 0.14,
        z: baseH,
        width: postDiam,
        depth: postDiam,
        radialSegments: 16,
        height: stepZ - baseH,
        colorSlot: 'accent',
        edgeLevel: 'primary',
      },
      // Mid-lower wooden stepping perch platform + soft felt pad
      {
        kind: 'box',
        x: width * 0.2,
        y: depth * 0.1,
        z: stepZ,
        width: width * 0.52,
        depth: depth * 0.54,
        height: 2.8,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width * 0.2,
        y: depth * 0.1,
        z: stepZ + 2.9,
        width: width * 0.46,
        depth: depth * 0.48,
        height: 1.4,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Cozy mid-level wooden cat condo cubby with open front entrance accent
      {
        kind: 'box',
        x: -width * 0.15,
        y: -depth * 0.1,
        z: houseZ,
        width: houseW,
        depth: houseD,
        height: houseH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'cylinder',
        x: -width * 0.15,
        y: -depth * 0.1 + houseD / 2 - 0.1,
        z: houseZ + houseH * 0.48 - 0.8,
        width: Math.min(20, houseW * 0.54),
        depth: Math.min(20, houseH * 0.58),
        radialSegments: 20,
        height: 1.4,
        rotXDeg: 90,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Upper sisal scratching column rising solidly from condo roof to top lookout nest
      {
        kind: 'cylinder',
        x: -width * 0.05,
        y: -depth * 0.08,
        z: houseZ + houseH,
        width: postDiam,
        depth: postDiam,
        radialSegments: 16,
        height: Math.max(12, topZ - (houseZ + houseH)),
        colorSlot: 'accent',
        edgeLevel: 'primary',
      },
      // Top circular padded lookout nest platform + soft bolster rim
      {
        kind: 'cylinder',
        x: -width * 0.05,
        y: -depth * 0.08,
        z: topZ,
        width: Math.min(44, width * 0.78),
        depth: Math.min(44, depth * 0.82),
        radialSegments: 24,
        height: 3.2,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'cylinder',
        x: -width * 0.05,
        y: -depth * 0.08,
        z: topZ + 3.2,
        width: Math.min(42, width * 0.74),
        topWidth: Math.min(44, width * 0.78),
        depth: Math.min(42, depth * 0.78),
        radialSegments: 24,
        height: 4.8,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]
  },
}
