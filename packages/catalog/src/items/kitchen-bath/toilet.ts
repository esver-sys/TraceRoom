import type { CatalogItemDef } from '../../types.js'

export const toilet: CatalogItemDef = {
  id: 'toilet',
  name: '坐便器',
  category: 'kitchen_bath',
  placementType: 'wall_floor',
  defaultDimensions: { width: 40, depth: 68, height: 76 },
  constraints: {
    minWidth: 36,
    maxWidth: 46,
    minDepth: 62,
    maxDepth: 74,
    minHeight: 70,
    maxHeight: 84,
  },
  defaultColors: { primary: '#F5F7F8', secondary: '#E8EDF0', frame: '#B4BFC4' },
  clearance: { front: 60, left: 20, right: 20 },
  aiHint: '靠卫生间墙面，前方至少保留 60cm 净空。',
  buildParts: ({ width, depth, height }) => {
    const tankD = 18
    const tankY = -depth / 2 + tankD / 2
    const bowlD = depth - tankD - 2
    const bowlY = -depth / 2 + tankD + bowlD / 2 - 1
    const seatZ = 39

    return [
      // Sculpted rear ceramic base column beneath cistern
      {
        kind: 'box',
        x: 0,
        y: tankY + 2,
        z: 0,
        width: width * 0.66,
        depth: tankD + 4,
        height: seatZ,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Ceramic cistern water tank
      {
        kind: 'box',
        x: 0,
        y: tankY,
        z: seatZ - 3,
        width: width - 1,
        depth: tankD,
        height: height - seatZ + 0.5,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Crisp beveled cistern top lid
      {
        kind: 'box',
        x: 0,
        y: tankY,
        z: height - 2.5,
        width,
        depth: tankD + 1.2,
        height: 2.5,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Dual-flush metallic button on top of cistern
      {
        kind: 'cylinder',
        x: 0,
        y: tankY,
        z: height + 0.1,
        width: 7,
        depth: 4,
        radialSegments: 16,
        height: 1.2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Tapered lower ceramic bowl pedestal
      {
        kind: 'cylinder',
        x: 0,
        y: bowlY - 2,
        z: 0,
        width: width * 0.58,
        topWidth: width * 0.84,
        depth: bowlD * 0.72,
        radialSegments: 22,
        height: 23,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Smooth curved oval ceramic bowl
      {
        kind: 'cylinder',
        x: 0,
        y: bowlY,
        z: 23,
        width: width - 4,
        topWidth: width - 1,
        depth: bowlD,
        radialSegments: 24,
        height: seatZ - 23,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Contoured toilet seat rim + closed lid
      {
        kind: 'cylinder',
        x: 0,
        y: bowlY,
        z: seatZ + 0.2,
        width: width - 2,
        depth: bowlD - 2,
        radialSegments: 24,
        height: 2.2,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      {
        kind: 'cylinder',
        x: 0,
        y: bowlY - 0.5,
        z: seatZ + 2.5,
        width: width - 5,
        depth: bowlD - 5,
        radialSegments: 24,
        height: 1.8,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
    ]
  },
}
