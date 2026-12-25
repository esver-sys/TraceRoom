import { cabinetDoors } from '../../geometry/cabinet.js'
import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const shoeCabinet: CatalogItemDef = {
  id: 'shoe_cabinet',
  name: '玄关鞋柜',
  category: 'living',
  placementType: 'wall_floor',
  defaultDimensions: { width: 110, depth: 36, height: 105 },
  constraints: {
    minWidth: 60,
    maxWidth: 200,
    minDepth: 28,
    maxDepth: 45,
    minHeight: 80,
    maxHeight: 135,
  },
  defaultColors: {
    primary: '#EFE8DC',
    secondary: '#E3D7C4',
    accent: '#D0C1A8',
    frame: '#A99274',
  },
  clearance: { front: 60 },
  aiHint: '靠入户玄关侧墙摆放，底部悬空便于放常穿拖鞋，台面可放随手物品或台灯。',
  buildParts: ({ width, depth, height }) => {
    const legH = 16
    const topH = 3
    const drawerH = 13
    const bodyH = height - legH - topH
    const doorH = bodyH - drawerH - 4
    const doors = Math.max(2, Math.round(width / 42))
    const drawers = width >= 95 ? 2 : 1
    const drawerAreaW = width - 6
    const drawerW = (drawerAreaW - (drawers - 1) * 2) / drawers

    const parts: GeometryPart[] = [
      // Raised legs leaving a bottom daily-shoe recess
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 7,
        y: depth / 2 - 6,
        size: 3.2,
        topSize: 4.2,
        radialSegments: 12,
        height: legH,
      }),
      // Overhanging entryway drop-zone countertop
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
      // Recessed main cabinet carcase
      {
        kind: 'box',
        x: 0,
        y: -1.1,
        z: legH,
        width: width - 2,
        depth: depth - 2.2,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Lower shoe storage cabinet doors with vertical handles
      ...cabinetDoors({
        width: width - 5,
        frontY: depth / 2 - 0.2,
        z: legH + 2,
        height: Math.max(24, doorH),
        count: doors,
        doorDepth: 1.8,
        handleStyle: 'vertical',
        handleHeight: 16,
        handleZRatio: 0.72,
      }),
    ]

    // Upper slim key & umbrella drawers directly below the tabletop
    const drawerZ = legH + 2 + Math.max(24, doorH) + 1.8
    for (let i = 0; i < drawers; i++) {
      const dx = -drawerAreaW / 2 + drawerW / 2 + i * (drawerW + 2)
      parts.push(
        {
          kind: 'box',
          x: dx,
          y: depth / 2 - 1.1,
          z: drawerZ,
          width: drawerW,
          depth: 1.8,
          height: Math.max(6, height - topH - drawerZ - 1.6),
          colorSlot: 'accent',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: dx,
          y: depth / 2 + 0.5,
          z: drawerZ + Math.max(6, height - topH - drawerZ - 1.6) * 0.5,
          width: Math.min(14, drawerW * 0.3),
          depth: 1.2,
          height: 1.3,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
      )
    }

    return parts
  },
}
