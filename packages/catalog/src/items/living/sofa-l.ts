import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const sofaL: CatalogItemDef = {
  id: 'sofa_l',
  name: 'L 型转角沙发',
  category: 'living',
  placementType: 'corner',
  defaultDimensions: { width: 260, depth: 165, height: 82 },
  constraints: {
    minWidth: 200,
    maxWidth: 360,
    minDepth: 130,
    maxDepth: 220,
    minHeight: 70,
    maxHeight: 100,
  },
  defaultColors: {
    primary: '#DCE2D7',
    secondary: '#C9D3C2',
    accent: '#B3C2AA',
    frame: '#CBB89D',
  },
  clearance: { front: 50 },
  aiHint: '适合较大客厅靠墙角摆放，贵妃榻一侧尽量不阻挡阳台门。',
  buildParts: ({ width, depth, height }) => {
    const legH = 11
    const plinthH = 11
    const seatBaseZ = legH + plinthH
    const seatD = Math.min(90, depth * 0.56)
    const chaiseW = Math.min(94, width * 0.37)
    const armW = 14
    const backD = 14
    const seatH = Math.min(43, height * 0.52)
    const cushionH = Math.max(11, seatH - seatBaseZ)
    const armH = Math.max(24, height * 0.44)
    const mainInnerW = width - armW - chaiseW
    const mainSeats = Math.max(2, Math.round(mainInnerW / 72))
    const mainSeatW = mainInnerW / mainSeats
    const backCushionH = Math.max(22, height - seatH - 2)
    const chaiseInnerW = chaiseW - armW
    const leg = (x: number, y: number): GeometryPart => ({
      kind: 'cylinder',
      x,
      y,
      z: 0,
      width: 3.6,
      depth: 3.6,
      topWidth: 5,
      radialSegments: 14,
      height: legH,
      colorSlot: 'frame',
      edgeLevel: 'detail',
    })

    const parts: GeometryPart[] = [
      // 6 tapered support legs (4 main + 2 chaise front)
      leg(-width / 2 + 8, -depth / 2 + 8),
      leg(width / 2 - 8, -depth / 2 + 8),
      leg(-width / 2 + 8, -depth / 2 + seatD - 8),
      leg(width / 2 - chaiseW + 8, -depth / 2 + seatD - 8),
      leg(width / 2 - chaiseW + 8, depth / 2 - 8),
      leg(width / 2 - 8, depth / 2 - 8),
      // Main base plinth
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + seatD / 2,
        z: legH,
        width: width - 2,
        depth: seatD - 2,
        height: plinthH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Chaise front extension plinth
      {
        kind: 'box',
        x: width / 2 - chaiseW / 2,
        y: -depth / 2 + seatD + (depth - seatD) / 2 - 1,
        z: legH,
        width: chaiseW - 2,
        depth: Math.max(10, depth - seatD),
        height: plinthH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Rear backrest frame across full width
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + backD / 2,
        z: seatBaseZ,
        width: width - armW * 2,
        depth: backD,
        height: height - seatBaseZ - 3,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Left armrest + pad
      {
        kind: 'box',
        x: -width / 2 + armW / 2,
        y: -depth / 2 + seatD / 2,
        z: seatBaseZ,
        width: armW,
        depth: seatD,
        height: armH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Right armrest matching main section depth, leaving chaise end sleek and open
      {
        kind: 'box',
        x: width / 2 - armW / 2,
        y: -depth / 2 + seatD / 2,
        z: seatBaseZ,
        width: armW,
        depth: seatD,
        height: armH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Chaise deep lounge cushion (rear seated part inside arm + full-width open foot extension)
      {
        kind: 'box',
        x: width / 2 - armW - chaiseInnerW / 2,
        y: -depth / 2 + backD + (seatD - backD) / 2,
        z: seatBaseZ,
        width: Math.max(20, chaiseInnerW - 2),
        depth: seatD - backD - 2,
        height: cushionH,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - chaiseW / 2,
        y: -depth / 2 + seatD + (depth - seatD) / 2 - 1,
        z: seatBaseZ,
        width: Math.max(24, chaiseW - 2),
        depth: Math.max(10, depth - seatD),
        height: cushionH,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Chaise reclined back cushion
      {
        kind: 'box',
        x: width / 2 - armW - chaiseInnerW / 2,
        y: -depth / 2 + backD + 8.5,
        z: seatBaseZ + cushionH + 0.4,
        width: Math.max(18, chaiseInnerW - 5),
        depth: 13.5,
        height: backCushionH,
        rotXDeg: -10,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
    ]

    // Main section seat & reclined back cushions
    for (let i = 0; i < mainSeats; i++) {
      const cx = -width / 2 + armW + mainSeatW * (i + 0.5)
      parts.push({
        kind: 'box',
        x: cx,
        y: -depth / 2 + backD + (seatD - backD) / 2,
        z: seatBaseZ,
        width: Math.max(16, mainSeatW - 2),
        depth: seatD - backD - 2,
        height: cushionH,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      })
      parts.push({
        kind: 'box',
        x: cx,
        y: -depth / 2 + backD + 8.5,
        z: seatBaseZ + cushionH + 0.4,
        width: Math.max(14, mainSeatW - 4.5),
        depth: 13.5,
        height: backCushionH,
        rotXDeg: -10,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      })
    }

    // Accent throw pillows at left corner & chaise corner
    const pillowW = Math.min(28, mainSeatW * 0.48)
    parts.push(
      {
        kind: 'box',
        x: -width / 2 + armW + pillowW * 0.48 + 2.5,
        y: -depth / 2 + backD + 22,
        z: seatBaseZ + cushionH + 0.8,
        width: pillowW,
        depth: 8.5,
        height: Math.min(25, backCushionH * 0.7),
        rotXDeg: -14,
        rotZDeg: 24,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - armW - pillowW * 0.48 - 2.5,
        y: -depth / 2 + backD + 22,
        z: seatBaseZ + cushionH + 0.8,
        width: pillowW,
        depth: 8.5,
        height: Math.min(25, backCushionH * 0.7),
        rotXDeg: -14,
        rotZDeg: -24,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
    )

    return parts
  },
}
