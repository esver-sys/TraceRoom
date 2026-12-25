import type { CatalogItemDef } from '../../types.js'

export const bathtub: CatalogItemDef = {
  id: 'bathtub',
  name: '独立浴缸',
  category: 'kitchen_bath',
  placementType: 'wall_floor',
  defaultDimensions: { width: 165, depth: 76, height: 58 },
  constraints: {
    minWidth: 135,
    maxWidth: 195,
    minDepth: 66,
    maxDepth: 95,
    minHeight: 50,
    maxHeight: 68,
  },
  defaultColors: {
    primary: '#F6F8F9',
    secondary: '#E6EFF2',
    accent: '#D5E5EC',
    frame: '#8F9AA0',
  },
  clearance: { front: 60 },
  aiHint: '适合较大卫生间靠实墙或窗边摆放，正面保留 60cm 进出浴缸净距。',
  buildParts: ({ width, depth, height }) => {
    const wallT = 6
    const floorH = 11
    const rimH = height - floorH
    const innerW = width - wallT * 2
    const innerD = depth - wallT * 2

    return [
      // Tapered architectural plinth base beneath tub
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width: width - 10,
        depth: depth - 10,
        height: 6,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Tub interior basin floor
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 6,
        width: width - 4,
        depth: depth - 4,
        height: floorH - 6,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Four sculpted perimeter tub walls creating a true recessed hollow soaking interior
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + wallT / 2,
        z: floorH,
        width,
        depth: wallT,
        height: rimH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: depth / 2 - wallT / 2,
        z: floorH,
        width,
        depth: wallT,
        height: rimH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -width / 2 + wallT / 2,
        y: 0,
        z: floorH,
        width: wallT,
        depth: innerD,
        height: rimH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - wallT / 2,
        y: 0,
        z: floorH,
        width: wallT,
        depth: innerD,
        height: rimH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Subtle calm pale-water interior surface hint
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: floorH + 0.4,
        width: innerW - 1,
        depth: innerD - 1,
        height: 1.4,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      // Gently reclined headrest backrest slope at left end
      {
        kind: 'box',
        x: -innerW / 2 + 12,
        y: 0,
        z: floorH + 2,
        width: 4,
        depth: innerD - 4,
        height: rimH - 5,
        rotYDeg: -22,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Chrome floor drain disc
      {
        kind: 'cylinder',
        x: innerW * 0.24,
        y: 0,
        z: floorH + 1.9,
        width: 5.5,
        depth: 5.5,
        radialSegments: 14,
        height: 0.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Freestanding gooseneck tub filler faucet mounted on rear rim
      {
        kind: 'cylinder',
        x: innerW * 0.24,
        y: -depth / 2 + wallT / 2,
        z: height,
        width: 3,
        depth: 3,
        radialSegments: 12,
        height: 20,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: innerW * 0.24,
        y: -depth / 2 + wallT / 2 + 7.5,
        z: height + 18,
        width: 2.6,
        depth: 16,
        height: 2.2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]
  },
}
