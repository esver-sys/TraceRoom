import { cabinetDoors } from '../../geometry/cabinet.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const kitchenIsland: CatalogItemDef = {
  id: 'kitchen_island',
  name: '厨房中岛',
  category: 'kitchen_bath',
  placementType: 'floor',
  defaultDimensions: { width: 160, depth: 82, height: 88 },
  constraints: {
    minWidth: 100,
    maxWidth: 240,
    minDepth: 65,
    maxDepth: 110,
    minHeight: 82,
    maxHeight: 96,
  },
  defaultColors: {
    primary: '#EFEBE2',
    secondary: '#E3DCD0',
    accent: '#D5CBB9',
    frame: '#D8D2C7',
  },
  clearance: { front: 85, back: 90, left: 75, right: 75 },
  aiHint: '置于开放式餐厨中央，正面带悬挑早餐台可配吧台椅，四周建议保留 85~90cm 通行净距。',
  buildParts: ({ width, depth, height }) => {
    const plinthH = 9
    const topH = 4.6
    const bodyH = height - plinthH - topH
    const cabinetD = depth * 0.64
    const cabinetY = -depth / 2 + cabinetD / 2 + 1
    const doors = Math.max(2, Math.round((width - 10) / 50))
    const flutes = Math.max(6, Math.min(18, Math.round((width - 14) / 11)))
    const fluteStep = (width - 14) / flutes

    const parts: GeometryPart[] = [
      // Recessed toe-kick plinth
      {
        kind: 'box',
        x: 0,
        y: cabinetY,
        z: 0,
        width: width - 10,
        depth: cabinetD - 4,
        height: plinthH,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Main prep cabinetry core
      {
        kind: 'box',
        x: 0,
        y: cabinetY,
        z: plinthH,
        width: width - 8,
        depth: cabinetD,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Thick stone waterfall countertop with front seating overhang
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - topH,
        width,
        depth,
        height: topH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Left & right full-depth stone waterfall end cheeks
      {
        kind: 'box',
        x: -width / 2 + 2.2,
        y: 0,
        z: 0,
        width: 4.4,
        depth,
        height: height - topH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - 2.2,
        y: 0,
        z: 0,
        width: 4.4,
        depth,
        height: height - topH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Rear work-side doors & handles (facing -Y toward main kitchen counter)
      ...cabinetDoors({
        width: width - 12,
        frontY: -depth / 2 + 1.4,
        z: plinthH + 1.6,
        height: bodyH - 3.2,
        count: doors,
        doorDepth: 1.8,
        handleStyle: 'none',
      }),
    ]

    // Decorative fluted timber paneling on the front guest-facing side under the overhang
    const frontPanelY = cabinetY + cabinetD / 2
    for (let i = 0; i < flutes; i++) {
      parts.push({
        kind: 'box',
        x: -(width - 14) / 2 + fluteStep * (i + 0.5),
        y: frontPanelY + 0.8,
        z: plinthH + 2,
        width: Math.max(2, fluteStep * 0.44),
        depth: 1.5,
        height: bodyH - 4,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      })
    }

    return parts
  },
}
