import { shelfBooks } from '../../geometry/cabinet.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const bookshelf: CatalogItemDef = {
  id: 'bookshelf',
  name: '开放书架',
  category: 'study',
  placementType: 'wall_floor',
  defaultDimensions: { width: 100, depth: 34, height: 195 },
  constraints: {
    minWidth: 50,
    maxWidth: 240,
    minDepth: 26,
    maxDepth: 45,
    minHeight: 90,
    maxHeight: 240,
  },
  defaultColors: {
    primary: '#E9DEC9',
    secondary: '#DFD2B9',
    accent: '#B9C8B6',
    frame: '#B79E7B',
  },
  clearance: { front: 50 },
  aiHint: '靠墙立放，适合书房或客厅侧墙。',
  buildParts: ({ width, depth, height }) => {
    const plinthH = 7
    const boardT = 2.8
    const innerW = width - boardT * 2
    const usableH = height - plinthH - boardT
    const shelves = Math.max(3, Math.round(usableH / 36))
    const bayH = usableH / shelves
    const hasDivider = width >= 115

    const parts: GeometryPart[] = [
      // Recessed toe-kick plinth
      {
        kind: 'box',
        x: 0,
        y: -1.5,
        z: 0,
        width: width - 2,
        depth: depth - 3,
        height: plinthH,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Left & right structural side gables
      {
        kind: 'box',
        x: -width / 2 + boardT / 2,
        y: 0,
        z: plinthH,
        width: boardT,
        depth,
        height: height - plinthH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - boardT / 2,
        y: 0,
        z: plinthH,
        width: boardT,
        depth,
        height: height - plinthH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Recessed back panel
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 1,
        z: plinthH,
        width: innerW,
        depth: 2,
        height: height - plinthH - 1,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]

    if (hasDivider) {
      parts.push({
        kind: 'box',
        x: 0,
        y: 0.6,
        z: plinthH + boardT,
        width: 2.4,
        depth: depth - 2.4,
        height: height - plinthH - boardT * 2,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      })
    }

    for (let i = 0; i <= shelves; i++) {
      const sz = plinthH + i * bayH
      parts.push({
        kind: 'box',
        x: 0,
        y: 0.4,
        z: sz,
        width: innerW,
        depth: depth - 0.8,
        height: boardT,
        colorSlot: 'primary',
        edgeLevel: i === 0 || i === shelves ? 'primary' : 'detail',
      })

      // Add restrained architectural book clusters on alternating inner shelves
      if (i > 0 && i < shelves) {
        const bookZ = sz + boardT + 0.1
        const clearH = bayH - boardT - 2
        if (hasDivider) {
          const halfBayW = innerW / 2 - 3
          const side = i % 2 === 0 ? -1 : 1
          parts.push(
            ...shelfBooks({
              x: side * (innerW / 4),
              y: -1,
              z: bookZ,
              maxWidth: halfBayW * 0.72,
              depth,
              maxHeight: clearH,
              pattern: i,
            }),
          )
        } else {
          const side = i % 2 === 0 ? -1 : 1
          parts.push(
            ...shelfBooks({
              x: side * (innerW * 0.18),
              y: -1,
              z: bookZ,
              maxWidth: innerW * 0.5,
              depth,
              maxHeight: clearH,
              pattern: i,
            }),
          )
        }
      }
    }

    return parts
  },
}
