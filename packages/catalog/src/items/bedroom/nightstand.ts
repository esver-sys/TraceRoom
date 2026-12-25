import { drawerStack } from '../../geometry/cabinet.js'
import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const nightstand: CatalogItemDef = {
  id: 'nightstand',
  name: '床头柜',
  category: 'bedroom',
  placementType: 'wall_floor',
  defaultDimensions: { width: 48, depth: 40, height: 52 },
  constraints: {
    minWidth: 35,
    maxWidth: 68,
    minDepth: 32,
    maxDepth: 50,
    minHeight: 40,
    maxHeight: 65,
  },
  defaultColors: { primary: '#E8D9C3', secondary: '#DFCBB0', frame: '#B99F7E' },
  clearance: { front: 40 },
  aiHint: '紧贴双人床左右两侧靠墙摆放，台面可放台灯。',
  buildParts: ({ width, depth, height }) => {
    const legH = 12
    const topH = 2.8
    const bodyH = height - legH - topH
    return [
      // Tapered Nordic legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 5.5,
        y: depth / 2 - 5.5,
        size: 2.8,
        topSize: 3.8,
        radialSegments: 12,
        splayDeg: 3,
        height: legH,
      }),
      // Overhanging tabletop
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
      // Recessed cabinet carcase
      {
        kind: 'box',
        x: 0,
        y: -1,
        z: legH,
        width: width - 2,
        depth: depth - 2,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Twin framed drawers with round wooden knobs
      ...drawerStack({
        width: width - 6,
        frontY: depth / 2 - 0.2,
        z: legH + 2.4,
        totalHeight: bodyH - 4.8,
        rows: 2,
        pullStyle: 'knob',
      }),
    ]
  },
}
