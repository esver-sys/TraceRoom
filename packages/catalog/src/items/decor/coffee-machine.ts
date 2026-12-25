import type { CatalogItemDef } from '../../types.js'

export const coffeeMachine: CatalogItemDef = {
  id: 'coffee_machine',
  name: '意式咖啡机',
  category: 'decor',
  placementType: 'surface',
  defaultDimensions: { width: 28, depth: 30, height: 34 },
  constraints: {
    minWidth: 20,
    maxWidth: 42,
    minDepth: 22,
    maxDepth: 40,
    minHeight: 26,
    maxHeight: 44,
  },
  defaultColors: {
    primary: '#E8E3D9',
    secondary: '#D4CEC3',
    accent: '#C49A6C',
    frame: '#565A5E',
  },
  clearance: {},
  aiHint: '属于台面承托物品，适合摆放在餐边柜、吧台、厨房地柜或中岛台面上。',
  buildParts: ({ width, depth, height }) => {
    const trayH = 4.2
    const upperHeadH = height * 0.32
    const backD = depth * 0.56
    const backY = -depth / 2 + backD / 2
    const frontY = depth / 2 - (depth - backD) / 2

    return [
      // Base drip tray & stainless grate
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth,
        height: trayH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Rear vertical boiler & water reservoir body
      {
        kind: 'box',
        x: 0,
        y: backY,
        z: trayH,
        width: width - 1,
        depth: backD,
        height: height - trayH - 1.6,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Upper overhanging brew head canopy
      {
        kind: 'box',
        x: 0,
        y: frontY - 1.5,
        z: height - upperHeadH - 1.6,
        width: width - 2,
        depth: depth - backD + 2,
        height: upperHeadH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Top cup-warming tray rim
      {
        kind: 'box',
        x: 0,
        y: -1,
        z: height - 1.6,
        width: width - 3,
        depth: depth - 4,
        height: 1.6,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Front pressure gauge dial on brew head
      {
        kind: 'cylinder',
        x: 0,
        y: depth / 2 - 0.6,
        z: height - upperHeadH * 0.55 - 1.6,
        width: 5.5,
        depth: 5.5,
        radialSegments: 16,
        height: 1.2,
        rotXDeg: 90,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Cylindrical brew group collar + portafilter handle jutting forward
      {
        kind: 'cylinder',
        x: -2,
        y: frontY - 1,
        z: height - upperHeadH - 4.8,
        width: 7.5,
        depth: 7.5,
        radialSegments: 16,
        height: 3.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: -2,
        y: depth / 2 + 2.4,
        z: height - upperHeadH - 4.2,
        width: 2.4,
        depth: 10,
        height: 2.2,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      // Tiny ceramic espresso cup sitting cleanly on the drip tray
      {
        kind: 'cylinder',
        x: -2,
        y: frontY,
        z: trayH + 0.2,
        width: 6.2,
        topWidth: 7.2,
        depth: 6.2,
        radialSegments: 16,
        height: 7.5,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Side steam wand
      {
        kind: 'cylinder',
        x: width * 0.3,
        y: frontY - 1.5,
        z: trayH + 5,
        width: 1.4,
        depth: 1.4,
        radialSegments: 8,
        height: height - upperHeadH - trayH - 6,
        rotYDeg: -8,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]
  },
}
