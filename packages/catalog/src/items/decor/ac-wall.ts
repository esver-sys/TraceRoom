import type { CatalogItemDef } from '../../types.js'

export const acWall: CatalogItemDef = {
  id: 'ac_wall',
  name: '壁挂空调',
  category: 'decor',
  placementType: 'wall_mounted',
  defaultDimensions: { width: 92, depth: 22, height: 30 },
  constraints: {
    minWidth: 72,
    maxWidth: 120,
    minDepth: 18,
    maxDepth: 28,
    minHeight: 25,
    maxHeight: 36,
  },
  defaultElevation: 225,
  defaultColors: {
    primary: '#F6F7F7',
    secondary: '#E6EAEB',
    frame: '#8C9499',
  },
  clearance: {},
  aiHint: '壁挂于离地约 225cm 高墙面，尽量避免正对床头直吹，与下方家具垂向不冲突。',
  buildParts: ({ width, depth, height }) => [
    // Main indoor split AC housing
    {
      kind: 'box',
      x: 0,
      y: -1.2,
      z: 3,
      width,
      depth: depth - 2.4,
      height: height - 3,
      colorSlot: 'primary',
      edgeLevel: 'primary',
    },
    // Sleek gently stepped front cover fascia
    {
      kind: 'box',
      x: 0,
      y: depth / 2 - 1.4,
      z: 6.5,
      width: width - 2,
      depth: 2.2,
      height: height - 8,
      colorSlot: 'primary',
      edgeLevel: 'detail',
    },
    // Recessed dark lower air-outlet slot
    {
      kind: 'box',
      x: 0,
      y: depth / 2 - 2.6,
      z: 2.2,
      width: width - 10,
      depth: 3.4,
      height: 3.8,
      colorSlot: 'frame',
      edgeLevel: 'detail',
    },
    // Tilted horizontal air-deflector louver flap
    {
      kind: 'box',
      x: 0,
      y: depth / 2 - 1.2,
      z: 0.5,
      width: width - 12,
      depth: 3.8,
      height: 1.4,
      rotXDeg: 28,
      colorSlot: 'secondary',
      edgeLevel: 'detail',
    },
    // Minimal temperature LED badge strip on right front
    {
      kind: 'box',
      x: width * 0.34,
      y: depth / 2 - 0.1,
      z: height * 0.5,
      width: 10,
      depth: 0.5,
      height: 3.2,
      colorSlot: 'frame',
      edgeLevel: 'detail',
    },
  ],
}
