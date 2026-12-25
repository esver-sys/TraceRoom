import { drawerStack } from '../../geometry/cabinet.js'
import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const dresser: CatalogItemDef = {
  id: 'dresser',
  name: '六斗柜',
  category: 'bedroom',
  placementType: 'wall_floor',
  defaultDimensions: { width: 120, depth: 45, height: 82 },
  constraints: {
    minWidth: 65,
    maxWidth: 180,
    minDepth: 38,
    maxDepth: 55,
    minHeight: 68,
    maxHeight: 120,
  },
  defaultColors: { primary: '#EDE4D5', secondary: '#E2D6C1', frame: '#B29A7A' },
  clearance: { front: 60 },
  aiHint: '靠卧室床尾或侧墙摆放，台面可放台灯、装饰画或小盆栽。',
  buildParts: ({ width, depth, height }) => {
    const legH = 13
    const topH = 3
    const bodyH = height - legH - topH
    const cols = width >= 150 ? 3 : width >= 92 ? 2 : 1
    const rows = height >= 102 ? 4 : 3
    const innerW = width - 6
    const colGap = 2.2
    const colW = (innerW - colGap * (cols - 1)) / cols

    const parts: GeometryPart[] = [
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 7,
        y: depth / 2 - 6,
        size: 3.2,
        topSize: 4.4,
        radialSegments: 12,
        splayDeg: 3,
        height: legH,
      }),
      // Overhanging flat tabletop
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
      // Recessed chest carcase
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
    ]

    for (let c = 0; c < cols; c++) {
      const cx = -innerW / 2 + colW / 2 + c * (colW + colGap)
      parts.push(
        ...drawerStack({
          x: cx,
          width: colW,
          frontY: depth / 2 - 0.2,
          z: legH + 2.2,
          totalHeight: bodyH - 4.4,
          rows,
          pullStyle: 'knob',
        }),
      )
    }

    return parts
  },
}
