import { apronRails, cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const desk: CatalogItemDef = {
  id: 'desk',
  name: '极简书桌',
  category: 'study',
  placementType: 'wall_floor',
  defaultDimensions: { width: 140, depth: 65, height: 75 },
  constraints: {
    minWidth: 90,
    maxWidth: 220,
    minDepth: 50,
    maxDepth: 85,
    minHeight: 70,
    maxHeight: 80,
  },
  defaultColors: { primary: '#E8D8BE', secondary: '#DFCCA8', frame: '#A99274' },
  clearance: { front: 75 },
  aiHint: '可靠窗或靠侧墙摆放，台面支持附着显示器与台灯，前方预留 75cm 座椅区。',
  buildParts: ({ width, depth, height }) => {
    const topH = 3.6
    const drawerH = 8.5
    const legH = height - topH
    const legInsetX = 5.5
    const legInsetY = 5.5
    const drawers = width >= 120 ? 2 : 1
    const drawerAreaW = width - legInsetX * 2 - 8
    const drawerW = (drawerAreaW - (drawers - 1) * 4) / drawers

    const parts: GeometryPart[] = [
      // Clean solid oak desktop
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
      // Four slender tapered legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - legInsetX,
        y: depth / 2 - legInsetY,
        size: 3.4,
        topSize: 4.8,
        radialSegments: 14,
        splayDeg: 2,
        height: legH,
      }),
      // Recessed under-desk frame apron
      ...apronRails({
        width: width - legInsetX * 2,
        depth: depth - legInsetY * 2,
        z: height - topH - drawerH,
        height: drawerH,
        thickness: 2,
      }),
      // Side stretcher bars between front and back legs for architectural rigidity
      {
        kind: 'box',
        x: -(width / 2 - legInsetX),
        y: 0,
        z: 16,
        width: 2.2,
        depth: depth - legInsetY * 2 - 2,
        height: 2.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - legInsetX,
        y: 0,
        z: 16,
        width: 2.2,
        depth: depth - legInsetY * 2 - 2,
        height: 2.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Subtle rear modesty / cable management bar
      {
        kind: 'box',
        x: 0,
        y: -(depth / 2 - legInsetY),
        z: height - topH - drawerH - 8,
        width: width - legInsetX * 2 - 2,
        depth: 2,
        height: 8,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]

    // Slim under-desk drawer fronts with horizontal bar pulls
    for (let i = 0; i < drawers; i++) {
      const dx = -drawerAreaW / 2 + drawerW / 2 + i * (drawerW + 4)
      parts.push(
        {
          kind: 'box',
          x: dx,
          y: depth / 2 - legInsetY + 0.4,
          z: height - topH - drawerH + 0.8,
          width: drawerW,
          depth: 1.8,
          height: drawerH - 1.6,
          colorSlot: 'secondary',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: dx,
          y: depth / 2 - legInsetY + 1.8,
          z: height - topH - drawerH / 2 - 0.5,
          width: Math.min(14, drawerW * 0.28),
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
