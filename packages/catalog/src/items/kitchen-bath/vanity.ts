import { drawerStack } from '../../geometry/cabinet.js'
import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const vanity: CatalogItemDef = {
  id: 'vanity',
  name: '浴室洗手台',
  category: 'kitchen_bath',
  placementType: 'wall_floor',
  defaultDimensions: { width: 80, depth: 48, height: 82 },
  constraints: {
    minWidth: 50,
    maxWidth: 160,
    minDepth: 40,
    maxDepth: 58,
    minHeight: 78,
    maxHeight: 88,
  },
  defaultColors: {
    primary: '#EFECE6',
    secondary: '#E5EFF2',
    accent: '#FAFBFD',
    frame: '#A49B8E',
  },
  clearance: { front: 65 },
  aiHint: '靠卫生间侧墙，前方留出洗漱站立净空。',
  buildParts: ({ width, depth, height }) => {
    const legH = 18
    const topH = 4
    const bodyH = height - legH - topH
    const basinW = Math.min(50, width - 16)
    const basinD = Math.min(34, depth - 14)

    return [
      // Slender raised moisture-proof legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 6,
        y: depth / 2 - 6,
        size: 2.8,
        topSize: 3.4,
        radialSegments: 12,
        height: legH,
      }),
      // Recessed vanity cabinet carcase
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
      // Twin wide vanity drawers with sleek bar pulls
      ...drawerStack({
        width: width - 6,
        frontY: depth / 2 - 0.2,
        z: legH + 2.5,
        totalHeight: bodyH - 5,
        rows: 2,
        pullStyle: 'bar',
      }),
      // Overhanging ceramic/stone countertop slab
      {
        kind: 'box',
        x: 0,
        y: 0.4,
        z: height - topH,
        width,
        depth,
        height: topH,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
      // Subtle low rear backsplash lip
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 1.2,
        z: height,
        width,
        depth: 1.8,
        height: 5,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Vessel / semi-recessed oval ceramic washbasin
      {
        kind: 'cylinder',
        x: 0,
        y: 2.5,
        z: height + 0.15,
        width: basinW,
        topWidth: basinW + 2,
        depth: basinD,
        radialSegments: 24,
        height: 4.5,
        colorSlot: 'accent',
        edgeLevel: 'primary',
      },
      // Drain disc inside basin
      {
        kind: 'cylinder',
        x: 0,
        y: 2.5,
        z: height + 4.75,
        width: 4.5,
        depth: 4.5,
        radialSegments: 14,
        height: 0.35,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Slender L-shaped chrome faucet behind basin
      {
        kind: 'cylinder',
        x: 0,
        y: -basinD / 2 - 1.5,
        z: height + 0.2,
        width: 2.4,
        depth: 2.4,
        radialSegments: 12,
        height: 14,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: -basinD / 2 + 3.2,
        z: height + 12.6,
        width: 2,
        depth: 10,
        height: 1.8,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]
  },
}
