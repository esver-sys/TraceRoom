import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const ottoman: CatalogItemDef = {
  id: 'ottoman',
  name: '布艺脚凳',
  category: 'living',
  placementType: 'floor',
  defaultDimensions: { width: 58, depth: 58, height: 42 },
  constraints: {
    minWidth: 40,
    maxWidth: 95,
    minDepth: 40,
    maxDepth: 85,
    minHeight: 32,
    maxHeight: 50,
  },
  defaultColors: { primary: '#E5DDD0', secondary: '#D7CDBC', frame: '#B59D7C' },
  clearance: {},
  aiHint: '可搭配休闲椅或沙发作搁脚凳，也可摆在玄关或梳妆台前当坐凳。',
  buildParts: ({ width, depth, height }) => {
    const legH = Math.max(10, height * 0.3)
    const plinthH = 5
    const cushionH = height - legH - plinthH - 3
    return [
      // Four short tapered splayed wooden legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width * 0.28,
        y: depth * 0.28,
        size: 3,
        topSize: 4.2,
        radialSegments: 12,
        splayDeg: 6,
        height: legH,
      }),
      // Recessed wood plinth ring
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: legH,
        width: width * 0.88,
        depth: depth * 0.88,
        radialSegments: 24,
        height: plinthH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Main upholstered drum cushion
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: legH + plinthH,
        width,
        depth,
        radialSegments: 24,
        height: cushionH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Soft crowned upper piping pad
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: legH + plinthH + cushionH,
        width: width * 0.94,
        topWidth: width * 0.86,
        depth: depth * 0.94,
        radialSegments: 24,
        height: 3,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]
  },
}
