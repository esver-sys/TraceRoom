import { cabinetDoors } from '../../geometry/cabinet.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const wardrobe: CatalogItemDef = {
  id: 'wardrobe',
  name: '定制衣柜',
  category: 'bedroom',
  placementType: 'wall_floor',
  defaultDimensions: { width: 180, depth: 60, height: 220 },
  constraints: {
    minWidth: 80,
    maxWidth: 360,
    minDepth: 50,
    maxDepth: 70,
    minHeight: 180,
    maxHeight: 265,
  },
  defaultColors: { primary: '#EFEAE1', secondary: '#E5DFD3', frame: '#B5A897' },
  clearance: { front: 60 },
  aiHint: '靠实墙摆放，避免遮挡窗户与卧室门开启区，前方留 60cm 开门空间。',
  buildParts: ({ width, depth, height }) => {
    const plinthH = 8
    const crownH = 3
    const bodyH = height - plinthH - crownH
    const doors = Math.max(2, Math.round(width / 52))
    const upperH = Math.min(44, bodyH * 0.22)
    const lowerH = bodyH - upperH - 2

    const parts: GeometryPart[] = [
      // Recessed toe-kick plinth
      {
        kind: 'box',
        x: 0,
        y: -2.2,
        z: 0,
        width: width - 2,
        depth: depth - 4.4,
        height: plinthH,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Recessed main carcase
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
      // Architectural top crown cap
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - crownH,
        width,
        depth,
        height: crownH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Lower full-height doors with slender vertical bar handles
      ...cabinetDoors({
        width: width - 3,
        frontY: depth / 2 - 0.2,
        z: plinthH + 1,
        height: lowerH,
        count: doors,
        doorDepth: 2,
        handleStyle: 'vertical',
        handleHeight: 36,
        handleZRatio: 0.48,
      }),
      // Upper seasonal-storage transom doors
      ...cabinetDoors({
        width: width - 3,
        frontY: depth / 2 - 0.2,
        z: plinthH + lowerH + 2.6,
        height: upperH - 1.6,
        count: doors,
        doorDepth: 2,
        handleStyle: 'none',
      }),
    ]

    return parts
  },
}
