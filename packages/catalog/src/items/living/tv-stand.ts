import { cabinetDoors } from '../../geometry/cabinet.js'
import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const tvStand: CatalogItemDef = {
  id: 'tv_stand',
  name: '电视地柜',
  category: 'living',
  placementType: 'wall_floor',
  defaultDimensions: { width: 180, depth: 42, height: 48 },
  constraints: {
    minWidth: 100,
    maxWidth: 300,
    minDepth: 32,
    maxDepth: 55,
    minHeight: 35,
    maxHeight: 65,
  },
  defaultColors: {
    primary: '#E9DFCE',
    secondary: '#DFD2BD',
    accent: '#CBBCA3',
    frame: '#B59D7C',
  },
  clearance: { front: 45 },
  aiHint: '靠在沙发对面实墙，上方可配壁挂电视；台面支持放置小摆件。',
  buildParts: ({ width, depth, height }) => {
    const legH = 12
    const topH = 3
    const bodyH = height - legH - topH
    const carcaseD = depth - 2.2
    const hasCenterNiche = width >= 135
    const nicheW = hasCenterNiche ? Math.min(62, width * 0.34) : 0
    const sideW = hasCenterNiche ? (width - nicheW - 8) / 2 : width - 6

    const parts: GeometryPart[] = [
      // Tapered corner legs (+ center leg for wide units)
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 9,
        y: depth / 2 - 7,
        size: 3.2,
        topSize: 4.4,
        radialSegments: 14,
        splayDeg: 3,
        height: legH,
      }),
      // Overhanging top slab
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
      // Recessed main carcase
      {
        kind: 'box',
        x: 0,
        y: -1.1,
        z: legH,
        width: width - 2,
        depth: carcaseD,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ]

    if (width >= 170) {
      parts.push({
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 0,
        width: 3.4,
        depth: 3.4,
        topWidth: 4.4,
        radialSegments: 12,
        height: legH,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      })
    }

    if (hasCenterNiche) {
      // Recessed dark/accent open media bay + middle glass/wood shelf + sleek media box
      parts.push(
        {
          kind: 'box',
          x: 0,
          y: depth / 2 - 2.4,
          z: legH + 2.5,
          width: nicheW - 2,
          depth: 2.2,
          height: bodyH - 5,
          colorSlot: 'accent',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: 0,
          y: depth / 2 - 1.4,
          z: legH + bodyH * 0.48,
          width: nicheW - 2,
          depth: 3.2,
          height: 2,
          colorSlot: 'primary',
          edgeLevel: 'detail',
        },
      )

      const sideDoors = Math.max(1, Math.round(sideW / 48))
      for (const side of [-1, 1] as const) {
        const offsetX = side * (nicheW / 2 + 2 + sideW / 2)
        const doors = cabinetDoors({
          width: sideW,
          frontY: depth / 2 - 0.3,
          z: legH + 2.4,
          height: bodyH - 4.8,
          count: sideDoors,
          doorDepth: 1.8,
          handleStyle: 'horizontal',
          handleZRatio: 0.78,
        })
        for (const d of doors) {
          parts.push({ ...d, x: d.x + offsetX })
        }
      }
    } else {
      parts.push(
        ...cabinetDoors({
          width: sideW,
          frontY: depth / 2 - 0.3,
          z: legH + 2.4,
          height: bodyH - 4.8,
          count: Math.max(2, Math.round(sideW / 46)),
          doorDepth: 1.8,
          handleStyle: 'horizontal',
          handleZRatio: 0.78,
        }),
      )
    }

    return parts
  },
}
