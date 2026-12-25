import { cabinetDoors } from '../../geometry/cabinet.js'
import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const sideboard: CatalogItemDef = {
  id: 'sideboard',
  name: '餐边柜',
  category: 'dining',
  placementType: 'wall_floor',
  defaultDimensions: { width: 140, depth: 42, height: 85 },
  constraints: {
    minWidth: 80,
    maxWidth: 220,
    minDepth: 34,
    maxDepth: 52,
    minHeight: 72,
    maxHeight: 100,
  },
  defaultColors: {
    primary: '#EAE0CE',
    secondary: '#DFD2BC',
    accent: '#CFC0A6',
    frame: '#AC9474',
  },
  clearance: { front: 60 },
  aiHint: '靠餐厅侧墙摆放，台面支持放置咖啡机、水吧电器或台灯。',
  buildParts: ({ width, depth, height }) => {
    const legH = 14
    const topH = 3.2
    const bodyH = height - legH - topH
    const drawerH = Math.min(16, bodyH * 0.26)
    const doorH = bodyH - drawerH - 4.4
    const cols = Math.max(2, Math.round(width / 46))
    const colW = (width - 5) / cols

    const parts: GeometryPart[] = [
      // Tapered Nordic wood legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 8,
        y: depth / 2 - 7,
        size: 3.2,
        topSize: 4.5,
        radialSegments: 14,
        splayDeg: 3,
        height: legH,
      }),
      // Overhanging flat countertop surface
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
      // Recessed cabinet body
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
      // Lower framed cabinet doors with slender vertical pulls
      ...cabinetDoors({
        width: width - 5,
        frontY: depth / 2 - 0.2,
        z: legH + 2,
        height: doorH,
        count: cols,
        doorDepth: 1.8,
        handleStyle: 'vertical',
        handleHeight: 14,
        handleZRatio: 0.72,
      }),
    ]

    // Upper row of cutlery & linen drawers
    const drawerZ = legH + 2 + doorH + 1.8
    for (let i = 0; i < cols; i++) {
      const cx = -(width - 5) / 2 + colW * (i + 0.5)
      parts.push(
        {
          kind: 'box',
          x: cx,
          y: depth / 2 - 1.1,
          z: drawerZ,
          width: colW - 1.6,
          depth: 1.8,
          height: drawerH - 1.4,
          colorSlot: 'accent',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: cx,
          y: depth / 2 + 0.5,
          z: drawerZ + (drawerH - 1.4) * 0.52,
          width: Math.min(12, colW * 0.3),
          depth: 1.2,
          height: 1.2,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
      )
    }

    return parts
  },
}
