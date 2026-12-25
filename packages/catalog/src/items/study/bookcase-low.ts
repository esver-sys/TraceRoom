import { shelfBooks } from '../../geometry/cabinet.js'
import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const bookcaseLow: CatalogItemDef = {
  id: 'bookcase_low',
  name: '窗下矮书柜',
  category: 'study',
  placementType: 'wall_floor',
  defaultDimensions: { width: 120, depth: 34, height: 80 },
  constraints: {
    minWidth: 60,
    maxWidth: 220,
    minDepth: 26,
    maxDepth: 44,
    minHeight: 60,
    maxHeight: 95,
  },
  defaultColors: {
    primary: '#EAE0CE',
    secondary: '#DFD2BC',
    accent: '#B7C7B5',
    frame: '#B29A7A',
  },
  clearance: { front: 50 },
  aiHint: '高度低于常规窗台，适合摆放在窗户下方不遮挡采光，台面可放台灯与绿植。',
  buildParts: ({ width, depth, height }) => {
    const legH = 12
    const boardT = 2.8
    const bodyH = height - legH
    const innerW = width - boardT * 2
    const bays = Math.max(2, Math.min(4, Math.round(width / 48)))
    const bayW = innerW / bays
    const midShelfZ = legH + bodyH * 0.5 - boardT / 2
    const clearH = bodyH * 0.5 - boardT * 1.5 - 1

    const parts: GeometryPart[] = [
      // Tapered Nordic legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 7,
        y: depth / 2 - 6,
        size: 3,
        topSize: 4.2,
        radialSegments: 12,
        splayDeg: 3,
        height: legH,
      }),
      // Top surface slab
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - boardT,
        width,
        depth,
        height: boardT,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Bottom base board
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: legH,
        width,
        depth,
        height: boardT,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Left & right side panels
      {
        kind: 'box',
        x: -width / 2 + boardT / 2,
        y: 0,
        z: legH + boardT,
        width: boardT,
        depth,
        height: bodyH - boardT * 2,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - boardT / 2,
        y: 0,
        z: legH + boardT,
        width: boardT,
        depth,
        height: bodyH - boardT * 2,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Recessed rear backing panel
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 1,
        z: legH + boardT,
        width: innerW,
        depth: 2,
        height: bodyH - boardT * 2,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Middle horizontal shelf
      {
        kind: 'box',
        x: 0,
        y: 0.4,
        z: midShelfZ,
        width: innerW,
        depth: depth - 1,
        height: boardT,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
    ]

    // Vertical cubby dividers + minimal curated books in alternating bays
    for (let i = 1; i < bays; i++) {
      parts.push({
        kind: 'box',
        x: -innerW / 2 + bayW * i,
        y: 0.4,
        z: legH + boardT,
        width: 2.2,
        depth: depth - 2,
        height: bodyH - boardT * 2,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      })
    }

    for (let i = 0; i < bays; i++) {
      const cx = -innerW / 2 + bayW * (i + 0.5)
      const bookZ = i % 2 === 0 ? midShelfZ + boardT + 0.1 : legH + boardT + 0.1
      parts.push(
        ...shelfBooks({
          x: cx,
          y: -1,
          z: bookZ,
          maxWidth: bayW - 5,
          depth,
          maxHeight: clearH,
          pattern: i + 1,
        }),
      )
    }

    return parts
  },
}
