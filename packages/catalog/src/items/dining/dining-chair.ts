import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const diningChair: CatalogItemDef = {
  id: 'dining_chair',
  name: '木质餐椅',
  category: 'dining',
  placementType: 'floor',
  defaultDimensions: { width: 46, depth: 48, height: 82 },
  constraints: {
    minWidth: 40,
    maxWidth: 58,
    minDepth: 42,
    maxDepth: 58,
    minHeight: 74,
    maxHeight: 94,
  },
  defaultColors: { primary: '#E6D6BE', secondary: '#DEC9AA', frame: '#B59C7A' },
  clearance: { back: 30 },
  aiHint: '摆在餐桌旁时正面朝向餐桌中心。',
  buildParts: ({ width, depth, height }) => {
    const seatZ = 42
    const seatH = 3.8
    const backStartZ = seatZ + seatH - 1
    const backH = height - backStartZ
    const stileX = width / 2 - 4.2
    const legX = width / 2 - 4.5
    const legY = depth / 2 - 4.5
    return [
      // Tapered cylindrical legs
      ...cornerLegs({
        kind: 'cylinder',
        x: legX,
        y: legY,
        size: 2.8,
        topSize: 3.8,
        radialSegments: 12,
        splayDeg: 2,
        height: seatZ,
      }),
      // Side stretchers connecting front & rear legs
      {
        kind: 'box',
        x: -legX,
        y: 0,
        z: 14,
        width: 2.2,
        depth: legY * 2,
        height: 2.2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: legX,
        y: 0,
        z: 14,
        width: 2.2,
        depth: legY * 2,
        height: 2.2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Contoured wooden seat frame + subtle cushion pad
      {
        kind: 'box',
        x: 0,
        y: 0.5,
        z: seatZ,
        width: width - 1,
        depth: depth - 2,
        height: seatH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 1.5,
        z: seatZ + seatH + 0.15,
        width: width - 6,
        depth: depth - 8,
        height: 1.6,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Twin gently reclined rear backrest stiles
      {
        kind: 'box',
        x: -stileX,
        y: -depth / 2 + 4.5,
        z: backStartZ,
        width: 3.4,
        depth: 3.4,
        height: backH,
        rotXDeg: -7,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: stileX,
        y: -depth / 2 + 4.5,
        z: backStartZ,
        width: 3.4,
        depth: 3.4,
        height: backH,
        rotXDeg: -7,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Wide upper ergonomic lumbar rail
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 3.6,
        z: height - Math.min(13, backH * 0.34),
        width: width - 2,
        depth: 3.4,
        height: Math.min(12, backH * 0.32),
        rotXDeg: -8,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Open mid-back slat
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 4.8,
        z: backStartZ + backH * 0.38,
        width: width - 8,
        depth: 2.2,
        height: 3.2,
        rotXDeg: -7,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]
  },
}
