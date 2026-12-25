import type { CatalogItemDef } from '../../types.js'

export const washer: CatalogItemDef = {
  id: 'washer',
  name: '滚筒洗衣机',
  category: 'kitchen_bath',
  placementType: 'wall_floor',
  defaultDimensions: { width: 60, depth: 60, height: 85 },
  constraints: {
    minWidth: 54,
    maxWidth: 70,
    minDepth: 48,
    maxDepth: 72,
    minHeight: 78,
    maxHeight: 92,
  },
  defaultColors: {
    primary: '#F3F5F6',
    secondary: '#E1E7EA',
    accent: '#4F5A61',
    frame: '#8F999F',
  },
  clearance: { front: 65 },
  aiHint: '常置于阳台、卫生间或厨房角落，前方留 65cm 方便开合滚筒门；顶部平面可承托小件。',
  buildParts: ({ width, depth, height }) => {
    const footH = 2.5
    const topH = 2.8
    const fasciaH = 14
    const bodyH = height - footH - topH
    const drumDiam = Math.min(width * 0.68, (bodyH - fasciaH) * 0.78)
    const drumCenterZ = footH + (bodyH - fasciaH) * 0.52
    const frontY = depth / 2 - 1

    return [
      // Recessed anti-vibration base plinth
      {
        kind: 'box',
        x: 0,
        y: -1,
        z: 0,
        width: width - 6,
        depth: depth - 6,
        height: footH,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Main enameled appliance cabinet
      {
        kind: 'box',
        x: 0,
        y: -1,
        z: footH,
        width,
        depth: depth - 2,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Crisp flat top lid surface
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - topH,
        width,
        depth,
        height: topH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Upper front control fascia strip
      {
        kind: 'box',
        x: 0,
        y: frontY + 0.5,
        z: height - topH - fasciaH,
        width: width - 1,
        depth: 1.4,
        height: fasciaH - 0.5,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Left detergent dispenser drawer seam
      {
        kind: 'box',
        x: -width * 0.31,
        y: frontY + 1.2,
        z: height - topH - fasciaH + 2.2,
        width: width * 0.28,
        depth: 0.9,
        height: fasciaH - 4.4,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      // Center rotary cycle program dial
      {
        kind: 'cylinder',
        x: 0,
        y: frontY + 1.6,
        z: height - topH - fasciaH / 2 - 1.2,
        width: 6.5,
        depth: 6.5,
        radialSegments: 16,
        height: 2.4,
        rotXDeg: 90,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Right LED digital status strip
      {
        kind: 'box',
        x: width * 0.28,
        y: frontY + 1.3,
        z: height - topH - fasciaH * 0.66,
        width: width * 0.26,
        depth: 0.7,
        height: 4.5,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      // Signature front-facing circular porthole outer door ring
      {
        kind: 'cylinder',
        x: 0,
        y: frontY + 1.4,
        z: drumCenterZ - 1.8,
        width: drumDiam,
        depth: drumDiam,
        radialSegments: 26,
        height: 3.6,
        rotXDeg: 90,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Recessed dark glass porthole drum window
      {
        kind: 'cylinder',
        x: 0,
        y: frontY + 2.6,
        z: drumCenterZ - 0.9,
        width: drumDiam * 0.76,
        depth: drumDiam * 0.76,
        radialSegments: 26,
        height: 1.8,
        rotXDeg: 90,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
    ]
  },
}
