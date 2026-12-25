import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const sofa3seat: CatalogItemDef = {
  id: 'sofa_3seat',
  name: '直排布艺沙发',
  category: 'living',
  placementType: 'wall_floor',
  defaultDimensions: { width: 220, depth: 90, height: 82 },
  constraints: {
    minWidth: 140,
    maxWidth: 340,
    minDepth: 75,
    maxDepth: 115,
    minHeight: 70,
    maxHeight: 100,
  },
  defaultColors: {
    primary: '#DCE2D7',
    secondary: '#C6D0BE',
    accent: '#B8C6B0',
    frame: '#CBB89D',
  },
  clearance: { front: 60 },
  aiHint: '宜靠实墙居中摆放，正对电视墙；前方 40~50cm 常搭配茶几。',
  buildParts: ({ width, depth, height }) => {
    const armW = Math.min(15, width * 0.09)
    const backD = Math.min(14, depth * 0.17)
    const legH = 12
    const plinthH = 11
    const seatBaseZ = legH + plinthH
    const seatH = Math.min(43, height * 0.52)
    const cushionH = Math.max(11, seatH - seatBaseZ)
    const armH = Math.max(24, height * 0.44)
    const innerW = width - armW * 2
    const seatDepth = depth - backD - 3
    const cushions = Math.max(2, Math.round(innerW / 68))
    const cushionW = innerW / cushions
    const backCushionH = Math.max(22, height - seatH - 2)
    const pillowW = Math.min(28, cushionW * 0.46)

    const parts: GeometryPart[] = [
      // Tapered Nordic wood legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 9,
        y: depth / 2 - 9,
        size: 3.6,
        topSize: 5.2,
        radialSegments: 14,
        splayDeg: 4,
        height: legH,
      }),
      // Timber base plinth
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: legH,
        width: width - 2,
        depth: depth - 3,
        height: plinthH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Left & right sculpted armrests + soft top pad
      {
        kind: 'box',
        x: -width / 2 + armW / 2,
        y: -1,
        z: seatBaseZ,
        width: armW,
        depth: depth - 2,
        height: armH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -width / 2 + armW / 2,
        y: -1,
        z: seatBaseZ + armH,
        width: armW - 2,
        depth: depth - 5,
        height: 3.5,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - armW / 2,
        y: -1,
        z: seatBaseZ,
        width: armW,
        depth: depth - 2,
        height: armH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - armW / 2,
        y: -1,
        z: seatBaseZ + armH,
        width: armW - 2,
        depth: depth - 5,
        height: 3.5,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Rear structural backrest
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + backD / 2,
        z: seatBaseZ,
        width: innerW,
        depth: backD,
        height: height - seatBaseZ - 3,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ]

    for (let i = 0; i < cushions; i++) {
      const cx = -innerW / 2 + cushionW * (i + 0.5)
      // Deep seat cushion overhanging plinth slightly
      parts.push({
        kind: 'box',
        x: cx,
        y: backD / 2 + 1,
        z: seatBaseZ,
        width: cushionW - 2.2,
        depth: seatDepth,
        height: cushionH,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      })
      // Softly reclined backrest cushion
      parts.push({
        kind: 'box',
        x: cx,
        y: -depth / 2 + backD + 8.5,
        z: seatBaseZ + cushionH + 0.4,
        width: cushionW - 4,
        depth: 13.5,
        height: backCushionH,
        rotXDeg: -10,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      })
    }

    // Twin angled corner throw pillows
    for (const side of [-1, 1] as const) {
      parts.push({
        kind: 'box',
        x: side * (innerW / 2 - pillowW * 0.48 - 2.5),
        y: -depth / 2 + backD + 22,
        z: seatBaseZ + cushionH + 0.8,
        width: pillowW,
        depth: 8.5,
        height: Math.min(25, backCushionH * 0.7),
        rotXDeg: -14,
        rotZDeg: side * -26,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      })
    }

    return parts
  },
}
