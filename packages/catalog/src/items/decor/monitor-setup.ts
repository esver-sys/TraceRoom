import type { CatalogItemDef } from '../../types.js'

export const monitorSetup: CatalogItemDef = {
  id: 'monitor_setup',
  name: '桌面显示器',
  category: 'decor',
  placementType: 'surface',
  defaultDimensions: { width: 64, depth: 22, height: 42 },
  constraints: {
    minWidth: 48,
    maxWidth: 100,
    minDepth: 16,
    maxDepth: 30,
    minHeight: 34,
    maxHeight: 55,
  },
  defaultColors: {
    primary: '#495057',
    secondary: '#32373C',
    accent: '#E2DDD2',
    frame: '#ADB5BD',
  },
  clearance: {},
  aiHint: '属于台面承托物品，放置于书桌台面（on_top_of）。',
  buildParts: ({ width, depth, height }) => {
    const screenH = height * 0.72
    const screenZ = height - screenH
    const screenY = -depth / 2 + 5.5
    const kbW = Math.min(36, width * 0.56)
    const kbD = Math.min(11, depth * 0.48)
    const kbX = -width * 0.08
    const kbY = depth / 2 - kbD / 2 - 1

    return [
      // Soft minimalist desk mat underneath
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width: width * 0.96,
        depth: depth * 0.96,
        height: 0.45,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      // Slim metallic base plate
      {
        kind: 'box',
        x: 0,
        y: screenY + 1,
        z: 0.45,
        width: Math.min(24, width * 0.36),
        depth: Math.min(13, depth * 0.56),
        height: 1.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Gently angled ergonomic monitor stand arm
      {
        kind: 'box',
        x: 0,
        y: screenY - 1.5,
        z: 1.6,
        width: 5.5,
        depth: 2.6,
        height: screenZ + screenH * 0.45,
        rotXDeg: -10,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Ultra-slim outer monitor body
      {
        kind: 'box',
        x: 0,
        y: screenY,
        z: screenZ,
        width,
        depth: 2.4,
        height: screenH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Recessed matte display glass face
      {
        kind: 'box',
        x: 0,
        y: screenY + 1.15,
        z: screenZ + 2.4,
        width: width - 3,
        depth: 0.6,
        height: screenH - 3.8,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Sleek aluminum bottom chin strip
      {
        kind: 'box',
        x: 0,
        y: screenY + 1.1,
        z: screenZ,
        width,
        depth: 0.8,
        height: 2.1,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Compact low-profile tilted keyboard
      {
        kind: 'box',
        x: kbX,
        y: kbY,
        z: 0.55,
        width: kbW,
        depth: kbD,
        height: 1.8,
        rotXDeg: 6,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Sculpted ergonomic wireless mouse beside keyboard
      {
        kind: 'cylinder',
        x: kbX + kbW / 2 + 5.5,
        y: kbY + 0.5,
        z: 0.5,
        width: 5.8,
        depth: Math.min(9.5, kbD * 0.88),
        radialSegments: 16,
        height: 2.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]
  },
}
