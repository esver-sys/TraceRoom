import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const barCounter: CatalogItemDef = {
  id: 'bar_counter',
  name: '吧台岛台',
  category: 'dining',
  placementType: 'floor',
  defaultDimensions: { width: 140, depth: 52, height: 102 },
  constraints: {
    minWidth: 90,
    maxWidth: 240,
    minDepth: 42,
    maxDepth: 72,
    minHeight: 92,
    maxHeight: 112,
  },
  defaultColors: {
    primary: '#EBE3D5',
    secondary: '#DDD2BE',
    accent: '#CFC2AC',
    frame: '#7D7468',
  },
  clearance: { front: 75, back: 50 },
  aiHint: '适合客餐隔断或开放式水吧区，正面可搭配 2~3 把高脚吧台椅，台面可放咖啡机。',
  buildParts: ({ width, depth, height }) => {
    const topH = 4.2
    const bodyH = height - topH
    const bodyD = depth * 0.62
    const bodyY = -depth / 2 + bodyD / 2 + 1
    const frontFaceY = bodyY + bodyD / 2
    const flutes = Math.max(6, Math.min(16, Math.round((width - 10) / 12)))
    const fluteStep = (width - 10) / flutes

    const parts: GeometryPart[] = [
      // Overhanging bar countertop creating front knee space for bar stools
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - topH,
        width,
        depth,
        height: topH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Recessed main vertical bar base
      {
        kind: 'box',
        x: 0,
        y: bodyY,
        z: 0,
        width: width - 4,
        depth: bodyD,
        height: bodyH,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
      // Side waterfall support cheeks extending slightly forward
      {
        kind: 'box',
        x: -width / 2 + 2.2,
        y: 0,
        z: 0,
        width: 4.4,
        depth: depth - 2,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - 2.2,
        y: 0,
        z: 0,
        width: 4.4,
        depth: depth - 2,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Sleek horizontal metallic footrest bar along the guest front
      {
        kind: 'box',
        x: 0,
        y: depth / 2 - 6,
        z: 22,
        width: width - 8,
        depth: 2.6,
        height: 2.6,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]

    // Architectural vertical slatted paneling along the recessed front face
    for (let i = 0; i < flutes; i++) {
      parts.push({
        kind: 'box',
        x: -(width - 10) / 2 + fluteStep * (i + 0.5),
        y: frontFaceY + 0.9,
        z: 6,
        width: Math.max(2, fluteStep * 0.42),
        depth: 1.6,
        height: bodyH - 10,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      })
    }

    return parts
  },
}
