import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const armchair: CatalogItemDef = {
  id: 'armchair',
  name: '单人休闲椅',
  category: 'living',
  placementType: 'floor',
  defaultDimensions: { width: 80, depth: 82, height: 78 },
  constraints: {
    minWidth: 62,
    maxWidth: 105,
    minDepth: 65,
    maxDepth: 100,
    minHeight: 68,
    maxHeight: 95,
  },
  defaultColors: {
    primary: '#E8D7C3',
    secondary: '#DFC9AE',
    accent: '#C9B196',
    frame: '#A48C72',
  },
  clearance: { front: 50 },
  aiHint: '可放在客厅侧角或落地窗边构成阅读角。',
  buildParts: ({ width, depth, height }) => {
    const legH = 16
    const armW = 7
    const innerW = width - armW * 2
    const seatZ = legH + 7
    const seatH = 16
    const backZ = seatZ + seatH
    const armTopZ = Math.min(height - 14, legH + 40)
    const sideX = width / 2 - armW / 2

    return [
      // Tapered splayed timber legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 7,
        y: depth / 2 - 8,
        size: 3.4,
        topSize: 4.8,
        radialSegments: 14,
        splayDeg: 5,
        height: legH,
      }),
      // Under-seat wood cradle frame
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: legH,
        width: width - 8,
        depth: depth - 10,
        height: 7,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Open architectural wood armrests (left & right top bars + front/rear posts)
      {
        kind: 'box',
        x: -sideX,
        y: 1,
        z: armTopZ,
        width: armW,
        depth: depth - 6,
        height: 4.5,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: sideX,
        y: 1,
        z: armTopZ,
        width: armW,
        depth: depth - 6,
        height: 4.5,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      ...([-sideX, sideX] as const).flatMap((ax) => [
        {
          kind: 'box' as const,
          x: ax,
          y: depth / 2 - 9,
          z: legH + 4,
          width: 4.5,
          depth: 4.5,
          height: armTopZ - legH - 4,
          colorSlot: 'frame' as const,
          edgeLevel: 'detail' as const,
        },
        {
          kind: 'box' as const,
          x: ax,
          y: -depth / 2 + 10,
          z: legH + 4,
          width: 4.5,
          depth: 4.5,
          height: armTopZ - legH - 4,
          colorSlot: 'frame' as const,
          edgeLevel: 'detail' as const,
        },
      ]),
      // Plush seat cushion
      {
        kind: 'box',
        x: 0,
        y: 4,
        z: seatZ,
        width: innerW - 2,
        depth: depth - 14,
        height: seatH,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
      // Gently reclined upholstered backrest cushion
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 14,
        z: backZ - 2,
        width: innerW - 3,
        depth: 14,
        height: Math.max(22, height - backZ + 1),
        rotXDeg: -12,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Compact lumbar throw pillow
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 23,
        z: backZ + 0.5,
        width: Math.max(22, innerW * 0.58),
        depth: 9,
        height: Math.min(20, Math.max(12, (height - backZ) * 0.48)),
        rotXDeg: -16,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
    ]
  },
}
