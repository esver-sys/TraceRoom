import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const barStool: CatalogItemDef = {
  id: 'bar_stool',
  name: '高脚吧台椅',
  category: 'dining',
  placementType: 'floor',
  defaultDimensions: { width: 40, depth: 40, height: 78 },
  constraints: {
    minWidth: 34,
    maxWidth: 48,
    minDepth: 34,
    maxDepth: 48,
    minHeight: 64,
    maxHeight: 92,
  },
  defaultColors: { primary: '#E5D5BC', secondary: '#D7C3A3', frame: '#6F6A63' },
  clearance: { back: 30 },
  aiHint: '成排摆放在吧台或厨房中岛前，正面朝向台面。',
  buildParts: ({ width, depth, height }) => {
    const seatZ = Math.max(54, height - 14)
    const seatH = 4.2
    const legX = width * 0.33
    const legY = depth * 0.33
    const footZ = Math.round(seatZ * 0.36)
    const backH = Math.max(8, height - seatZ - seatH + 1)

    return [
      // Four tall slender splayed metal/wood legs
      ...cornerLegs({
        kind: 'cylinder',
        x: legX,
        y: legY,
        size: 2.2,
        topSize: 2.8,
        radialSegments: 12,
        splayDeg: 4,
        height: seatZ,
      }),
      // Four-sided perimeter footrest bars
      {
        kind: 'box',
        x: 0,
        y: legY * 0.9,
        z: footZ,
        width: legX * 2,
        depth: 2,
        height: 2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: -legY * 0.9,
        z: footZ,
        width: legX * 2,
        depth: 2,
        height: 2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: -legX * 0.9,
        y: 0,
        z: footZ,
        width: 2,
        depth: legY * 1.9,
        height: 2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: legX * 0.9,
        y: 0,
        z: footZ,
        width: 2,
        depth: legY * 1.9,
        height: 2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Contoured round padded seat
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: seatZ,
        width: width - 2,
        depth: depth - 2,
        radialSegments: 22,
        height: seatH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Low sculpted lumbar backrest rail
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 4.5,
        z: seatZ + seatH - 0.6,
        width: width * 0.78,
        depth: 3.4,
        height: backH,
        rotXDeg: -10,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
    ]
  },
}
