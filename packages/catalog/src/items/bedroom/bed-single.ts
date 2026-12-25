import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef } from '../../types.js'

export const bedSingle: CatalogItemDef = {
  id: 'bed_single',
  name: '单人床',
  category: 'bedroom',
  placementType: 'wall_floor',
  defaultDimensions: { width: 120, depth: 200, height: 92 },
  constraints: {
    minWidth: 90,
    maxWidth: 145,
    minDepth: 185,
    maxDepth: 220,
    minHeight: 78,
    maxHeight: 115,
  },
  defaultColors: {
    primary: '#F4F1EA',
    secondary: '#D4DFDF',
    accent: '#E6D9C6',
    frame: '#C8B292',
  },
  clearance: { left: 50, front: 55 },
  aiHint: '适合次卧、儿童房或紧凑单身公寓，可一侧靠墙节省过道空间。',
  buildParts: ({ width, depth, height }) => {
    const legH = 10
    const headD = 8.5
    const baseH = 25
    const mattressH = 20
    const sleepLen = depth - headD
    const mattressTopZ = baseH + mattressH
    const duvetLen = sleepLen * 0.6
    const duvetCenterY = headD / 2 + sleepLen * 0.19
    const cuffDepth = 14

    return [
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 6,
        y: depth / 2 - 8,
        size: 3.6,
        topSize: 4.8,
        radialSegments: 14,
        height: legH,
      }),
      // Slatted architectural timber headboard
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + headD / 2,
        z: legH,
        width,
        depth: headD,
        height: height - legH - 2.6,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + headD / 2,
        z: height - 2.6,
        width: width + 1,
        depth: headD + 1,
        height: 2.6,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + headD + 1.4,
        z: mattressTopZ + 2,
        width: width - 10,
        depth: 3.4,
        height: Math.max(16, height - mattressTopZ - 8),
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      // Timber bed frame base
      {
        kind: 'box',
        x: 0,
        y: headD / 2,
        z: legH,
        width,
        depth: sleepLen,
        height: baseH - legH,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Mattress
      {
        kind: 'box',
        x: 0,
        y: headD / 2,
        z: baseH,
        width: width - 5,
        depth: sleepLen - 5,
        height: mattressH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Draped duvet quilt + folded-back cuff
      {
        kind: 'box',
        x: 0,
        y: duvetCenterY,
        z: mattressTopZ + 0.4,
        width: width - 2.6,
        depth: duvetLen,
        height: 4.2,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: duvetCenterY - duvetLen / 2 + cuffDepth / 2,
        z: mattressTopZ + 4.7,
        width: width - 2.2,
        depth: cuffDepth,
        height: 1.7,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      // Angled sleeping pillow + small lumbar cushion
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + headD + 21,
        z: mattressTopZ + 0.8,
        width: Math.min(72, width - 24),
        depth: 32,
        height: 11,
        rotXDeg: -14,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + headD + 39,
        z: mattressTopZ + 0.8,
        width: Math.min(44, width * 0.42),
        depth: 11,
        height: 13,
        rotXDeg: -16,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]
  },
}
