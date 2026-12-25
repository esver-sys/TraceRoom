import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const officeChair: CatalogItemDef = {
  id: 'office_chair',
  name: '人体工学椅',
  category: 'study',
  placementType: 'floor',
  defaultDimensions: { width: 60, depth: 60, height: 96 },
  constraints: {
    minWidth: 50,
    maxWidth: 72,
    minDepth: 50,
    maxDepth: 72,
    minHeight: 82,
    maxHeight: 115,
  },
  defaultColors: {
    primary: '#D4DCE0',
    secondary: '#BFCAD0',
    accent: '#9EABB2',
    frame: '#636B70',
  },
  clearance: { back: 35 },
  aiHint: '置于书桌正前方，正面朝向书桌。',
  buildParts: ({ width, depth, height }) => {
    const baseR = Math.min(width, depth) * 0.4
    const wheelH = 5.5
    const hubZ = wheelH
    const seatZ = 42
    const seatH = 5.5
    const seatW = width - 10
    const seatD = depth - 13
    const armX = seatW / 2 + 2.5
    const armTopZ = seatZ + 20
    const hasHeadrest = height >= 94
    const headrestH = hasHeadrest ? 11 : 0
    const backStartZ = seatZ + seatH + 3
    const backH = Math.max(26, height - backStartZ - (hasHeadrest ? headrestH + 4 : 0))

    const parts: GeometryPart[] = [
      // Central hub of 5-star caster base
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: hubZ,
        width: 9,
        depth: 9,
        radialSegments: 14,
        height: 5,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Telescopic gas-lift column
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: hubZ + 5,
        width: 5.5,
        depth: 5.5,
        topWidth: 4.4,
        radialSegments: 14,
        height: seatZ - hubZ - 9,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Under-seat tilt control mechanism
      {
        kind: 'box',
        x: 0,
        y: -2,
        z: seatZ - 4.5,
        width: 14,
        depth: 18,
        height: 4.5,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Contoured seat cushion
      {
        kind: 'box',
        x: 0,
        y: 2,
        z: seatZ,
        width: seatW,
        depth: seatD,
        height: seatH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Rear structural spine connecting under-seat to lumbar backrest
      {
        kind: 'box',
        x: 0,
        y: -seatD / 2 - 1,
        z: seatZ + 1,
        width: 7,
        depth: 4,
        height: backH * 0.52 + 6,
        rotXDeg: -10,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Gently reclined ergonomic mesh backrest
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 10,
        z: backStartZ,
        width: seatW - 4,
        depth: 4.8,
        height: backH,
        rotXDeg: -9,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Lumbar support pad across lower backrest
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 12.6,
        z: backStartZ + backH * 0.16,
        width: seatW - 10,
        depth: 2.6,
        height: Math.min(11, backH * 0.28),
        rotXDeg: -9,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]

    // 5-star radial base arms + caster wheel pods
    for (let i = 0; i < 5; i++) {
      const deg = i * 72
      const rad = (deg * Math.PI) / 180
      const sin = Math.sin(rad)
      const cos = Math.cos(rad)
      parts.push(
        {
          kind: 'box',
          x: sin * (baseR * 0.5),
          y: cos * (baseR * 0.5),
          z: hubZ + 1,
          width: 3.6,
          depth: baseR,
          height: 3.2,
          rotZDeg: -deg,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'cylinder',
          x: sin * (baseR - 1.5),
          y: cos * (baseR - 1.5),
          z: 0,
          width: 4.8,
          depth: 4.8,
          radialSegments: 12,
          height: wheelH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
      )
    }

    // Left & right T-shaped ergonomic armrests
    for (const side of [-1, 1] as const) {
      parts.push(
        {
          kind: 'box',
          x: side * armX,
          y: 0,
          z: seatZ + 1,
          width: 3.2,
          depth: 4.2,
          height: armTopZ - seatZ - 1,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: side * armX,
          y: 2,
          z: armTopZ,
          width: 5.5,
          depth: Math.min(24, seatD * 0.56),
          height: 2.6,
          colorSlot: 'accent',
          edgeLevel: 'detail',
        },
      )
    }

    if (hasHeadrest) {
      parts.push(
        {
          kind: 'box',
          x: 0,
          y: -depth / 2 + 8,
          z: backStartZ + backH - 1,
          width: 5,
          depth: 2.5,
          height: 6,
          rotXDeg: -10,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: 0,
          y: -depth / 2 + 8.5,
          z: height - headrestH,
          width: Math.min(28, seatW * 0.56),
          depth: 5.5,
          height: headrestH,
          rotXDeg: -12,
          colorSlot: 'secondary',
          edgeLevel: 'primary',
        },
      )
    }

    return parts
  },
}
