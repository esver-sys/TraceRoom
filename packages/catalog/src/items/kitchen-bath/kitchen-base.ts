import { cabinetDoors } from '../../geometry/cabinet.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const kitchenBase: CatalogItemDef = {
  id: 'kitchen_base',
  name: '橱柜地柜',
  category: 'kitchen_bath',
  placementType: 'wall_floor',
  defaultDimensions: { width: 180, depth: 60, height: 85 },
  constraints: {
    minWidth: 60,
    maxWidth: 360,
    minDepth: 55,
    maxDepth: 70,
    minHeight: 80,
    maxHeight: 92,
  },
  defaultColors: {
    primary: '#EEECE7',
    secondary: '#E2DFD7',
    accent: '#D2DCE0',
    frame: '#CBC6BC',
  },
  clearance: { front: 80 },
  aiHint: '贴厨房实墙摆放，正上方可加挂橱柜吊柜，台面支持放置咖啡机等小家电。',
  buildParts: ({ width, depth, height }) => {
    const plinthH = 9
    const topH = 4
    const bodyH = height - plinthH - topH
    const doors = Math.max(2, Math.round(width / 52))

    const parts: GeometryPart[] = [
      // Recessed toe-kick plinth
      {
        kind: 'box',
        x: 0,
        y: -2.6,
        z: 0,
        width: width - 2,
        depth: depth - 5.2,
        height: plinthH,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Recessed base cabinet carcase
      {
        kind: 'box',
        x: 0,
        y: -1.1,
        z: plinthH,
        width,
        depth: depth - 2.2,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Overhanging warm quartz countertop
      {
        kind: 'box',
        x: 0,
        y: 0.4,
        z: height - topH,
        width,
        depth,
        height: topH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Cabinet doors with top-edge horizontal bar pulls
      ...cabinetDoors({
        width: width - 3,
        frontY: depth / 2 - 0.3,
        z: plinthH + 1.2,
        height: bodyH - 2.4,
        count: doors,
        doorDepth: 1.8,
        handleStyle: 'horizontal',
        handleZRatio: 0.86,
      }),
    ]

    // Inset stainless sink + slender gooseneck faucet on counters >= 105 cm
    if (width >= 105) {
      const sinkW = Math.min(54, width * 0.28)
      const sinkD = Math.min(38, depth - 18)
      const sinkX = width >= 165 ? -width * 0.24 : 0
      parts.push(
        {
          kind: 'box',
          x: sinkX,
          y: 2,
          z: height + 0.15,
          width: sinkW,
          depth: sinkD,
          height: 1.2,
          colorSlot: 'accent',
          edgeLevel: 'detail',
        },
        {
          kind: 'cylinder',
          x: sinkX,
          y: -sinkD / 2 - 2,
          z: height + 0.2,
          width: 2.2,
          depth: 2.2,
          radialSegments: 12,
          height: 19,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: sinkX,
          y: -sinkD / 2 + 4,
          z: height + 17.5,
          width: 2,
          depth: 13,
          height: 2,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
      )
    }

    // Minimalist dual induction cooktop zones on wide counters >= 165 cm
    if (width >= 165) {
      const hobX = width * 0.24
      const hobW = Math.min(62, width * 0.3)
      const hobD = Math.min(44, depth - 14)
      parts.push(
        {
          kind: 'box',
          x: hobX,
          y: 1,
          z: height + 0.15,
          width: hobW,
          depth: hobD,
          height: 0.9,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'cylinder',
          x: hobX - hobW * 0.23,
          y: 1,
          z: height + 1.15,
          width: 17,
          depth: 17,
          radialSegments: 20,
          height: 0.4,
          colorSlot: 'accent',
          edgeLevel: 'detail',
        },
        {
          kind: 'cylinder',
          x: hobX + hobW * 0.23,
          y: 1,
          z: height + 1.15,
          width: 15,
          depth: 15,
          radialSegments: 20,
          height: 0.4,
          colorSlot: 'accent',
          edgeLevel: 'detail',
        },
      )
    }

    return parts
  },
}
