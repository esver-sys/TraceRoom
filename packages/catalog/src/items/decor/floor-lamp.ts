import type { CatalogItemDef } from '../../types.js'

export const floorLamp: CatalogItemDef = {
  id: 'floor_lamp',
  name: '弧形落地灯',
  category: 'decor',
  placementType: 'floor',
  defaultDimensions: { width: 46, depth: 46, height: 168 },
  constraints: {
    minWidth: 30,
    maxWidth: 75,
    minDepth: 30,
    maxDepth: 75,
    minHeight: 130,
    maxHeight: 205,
  },
  defaultColors: {
    primary: '#F6E9CB',
    secondary: '#E5DEC9',
    frame: '#6C665E',
  },
  clearance: {},
  aiHint: '立于沙发侧角或休闲椅旁，提供柔和阅读氛围，不占太多地面面积。',
  buildParts: ({ width, depth, height }) => {
    const baseDiam = Math.min(34, Math.min(width, depth) * 0.7)
    const baseH = 4.5
    const shadeW = Math.min(36, width * 0.78)
    const shadeD = Math.min(36, depth * 0.78)
    const shadeH = Math.min(26, height * 0.16)
    const mastY = -depth * 0.28
    const shadeY = depth * 0.2
    const mastTopZ = height * 0.78
    const archSpanY = shadeY - mastY
    const shadeZ = height - shadeH - 6

    return [
      // Weighted circular stone/marble base
      {
        kind: 'cylinder',
        x: 0,
        y: mastY,
        z: 0,
        width: baseDiam,
        topWidth: baseDiam * 0.94,
        depth: baseDiam,
        radialSegments: 24,
        height: baseH,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
      // Slender vertical brass/dark steel mast
      {
        kind: 'cylinder',
        x: 0,
        y: mastY,
        z: baseH,
        width: 2.6,
        depth: 2.6,
        radialSegments: 12,
        height: mastTopZ - baseH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Graceful angled cantilevered arch neck sweeping from mast toward shade
      {
        kind: 'cylinder',
        x: 0,
        y: mastY + archSpanY * 0.5,
        z: mastTopZ - 2,
        width: 2.2,
        depth: 2.2,
        radialSegments: 12,
        height: Math.hypot(archSpanY, height - mastTopZ),
        rotXDeg: Math.round(
          (Math.atan2(archSpanY, Math.max(8, height - mastTopZ)) * 180) / Math.PI,
        ),
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Short vertical drop pendant rod suspending the shade cleanly
      {
        kind: 'cylinder',
        x: 0,
        y: shadeY,
        z: shadeZ + shadeH - 1,
        width: 1.8,
        depth: 1.8,
        radialSegments: 10,
        height: 7,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Graceful tapered truncated-cone linen lampshade
      {
        kind: 'cylinder',
        x: 0,
        y: shadeY,
        z: shadeZ,
        width: shadeW,
        topWidth: shadeW * 0.58,
        depth: shadeD,
        radialSegments: 24,
        height: shadeH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ]
  },
}
