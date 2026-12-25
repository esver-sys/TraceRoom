import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const bedDouble: CatalogItemDef = {
  id: 'bed_double',
  name: '双人床',
  category: 'bedroom',
  placementType: 'wall_floor',
  defaultDimensions: { width: 180, depth: 210, height: 96 },
  constraints: {
    minWidth: 110,
    maxWidth: 230,
    minDepth: 190,
    maxDepth: 230,
    minHeight: 80,
    maxHeight: 120,
  },
  defaultColors: {
    primary: '#F4F1EA',
    secondary: '#D7E0D8',
    accent: '#E5D8C5',
    frame: '#C7B090',
  },
  clearance: { left: 50, right: 50, front: 60 },
  aiHint: '床头靠实墙，尽量避免床头正对房门或紧贴窗户；两侧宜留 50cm 下床通道。',
  buildParts: ({ width, depth, height }) => {
    const legH = 10
    const headD = 9
    const baseH = 26
    const mattressH = 21
    const sleepLen = depth - headD
    const mattressTopZ = baseH + mattressH
    const duvetLen = sleepLen * 0.6
    const duvetCenterY = headD / 2 + sleepLen * 0.19
    const cuffDepth = 15
    const cuffY = duvetCenterY - duvetLen / 2 + cuffDepth / 2
    const pillowCount = width >= 145 ? 2 : 1
    const pillowW = pillowCount === 2 ? (width - 26) / 2 : width - 34

    const parts: GeometryPart[] = [
      // Four discreet tapered corner legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 7,
        y: depth / 2 - 9,
        size: 3.8,
        topSize: 5.2,
        radialSegments: 14,
        height: legH,
      }),
      // Architectural headboard frame + subtle top cap + upholstered cushion panel
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + headD / 2,
        z: legH,
        width,
        depth: headD,
        height: height - legH - 3,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + headD / 2,
        z: height - 3,
        width: width + 1,
        depth: headD + 1.2,
        height: 3,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + headD + 1.8,
        z: mattressTopZ + 2,
        width: width - 12,
        depth: 4,
        height: Math.max(18, height - mattressTopZ - 9),
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      // Floating timber bed frame box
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
      // Plush mattress inset cleanly in the frame
      {
        kind: 'box',
        x: 0,
        y: headD / 2,
        z: baseH,
        width: width - 6,
        depth: sleepLen - 6,
        height: mattressH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Draped duvet quilt over lower 60%
      {
        kind: 'box',
        x: 0,
        y: duvetCenterY,
        z: mattressTopZ + 0.4,
        width: width - 3,
        depth: duvetLen,
        height: 4.4,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Folded-back duvet turn-down cuff along upper edge of quilt
      {
        kind: 'box',
        x: 0,
        y: cuffY,
        z: mattressTopZ + 4.9,
        width: width - 2.6,
        depth: cuffDepth,
        height: 1.8,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
    ]

    // Gently angled sleeping pillows
    for (let i = 0; i < pillowCount; i++) {
      const px = pillowCount === 2 ? (i === 0 ? -pillowW / 2 - 4 : pillowW / 2 + 4) : 0
      parts.push({
        kind: 'box',
        x: px,
        y: -depth / 2 + headD + 22,
        z: mattressTopZ + 0.8,
        width: pillowW,
        depth: 33,
        height: 11,
        rotXDeg: -14,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      })
    }

    // Center decorative bolster / lumbar cushion
    parts.push({
      kind: 'box',
      x: 0,
      y: -depth / 2 + headD + 41,
      z: mattressTopZ + 0.8,
      width: Math.min(54, width * 0.34),
      depth: 12,
      height: 14,
      rotXDeg: -16,
      colorSlot: 'secondary',
      edgeLevel: 'detail',
    })

    return parts
  },
}
