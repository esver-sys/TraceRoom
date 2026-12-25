import type { CatalogItemDef } from '../../types.js'

export const wallArt: CatalogItemDef = {
  id: 'wall_art',
  name: '装饰挂画',
  category: 'decor',
  placementType: 'wall_mounted',
  defaultDimensions: { width: 90, depth: 4, height: 65 },
  constraints: {
    minWidth: 40,
    maxWidth: 180,
    minDepth: 2,
    maxDepth: 8,
    minHeight: 40,
    maxHeight: 130,
  },
  defaultElevation: 135,
  defaultColors: {
    primary: '#F2ECE1',
    secondary: '#DCC9AE',
    accent: '#B9CBB6',
    frame: '#6A6258',
  },
  clearance: {},
  aiHint: '悬挂于沙发或床头上方离地约 135cm 处。',
  buildParts: ({ width, depth, height }) => {
    const frameT = Math.min(3.6, Math.min(width, height) * 0.08)
    const matW = width - frameT * 2
    const matH = height - frameT * 2
    const artW = matW * 0.78
    const artH = matH * 0.76
    const faceY = depth / 2 - 0.4
    const sunR = Math.min(artW, artH) * 0.24

    return [
      // Outer architectural timber picture frame
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth,
        height,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Recessed off-white gallery mat board
      {
        kind: 'box',
        x: 0,
        y: faceY,
        z: frameT,
        width: matW,
        depth: 0.9,
        height: matH,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      // Minimalist geometric lower horizon block
      {
        kind: 'box',
        x: -artW * 0.14,
        y: faceY + 0.55,
        z: (height - artH) / 2,
        width: artW * 0.72,
        depth: 0.5,
        height: artH * 0.42,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Sage architectural vertical block
      {
        kind: 'box',
        x: artW * 0.2,
        y: faceY + 0.7,
        z: (height - artH) / 2 + artH * 0.16,
        width: artW * 0.36,
        depth: 0.5,
        height: artH * 0.72,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      // Geometric sun disc floating in upper-left composition
      {
        kind: 'cylinder',
        x: -artW * 0.22,
        y: faceY + 0.8,
        z: (height - artH) / 2 + artH * 0.7 - sunR / 2,
        width: sunR,
        depth: sunR,
        radialSegments: 20,
        height: 0.5,
        rotXDeg: 90,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]
  },
}
