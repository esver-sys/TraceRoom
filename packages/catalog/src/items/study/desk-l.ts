import { drawerStack } from '../../geometry/cabinet.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const deskL: CatalogItemDef = {
  id: 'desk_l',
  name: 'L 型转角书桌',
  category: 'study',
  placementType: 'corner',
  defaultDimensions: { width: 160, depth: 130, height: 75 },
  constraints: {
    minWidth: 120,
    maxWidth: 220,
    minDepth: 100,
    maxDepth: 180,
    minHeight: 70,
    maxHeight: 80,
  },
  defaultColors: {
    primary: '#E8D8BE',
    secondary: '#DFCCA8',
    frame: '#9D876A',
  },
  clearance: { front: 75 },
  aiHint: '贴合书房墙角摆放，提供主工作区与侧翼置物台，支持放置显示器与台灯。',
  buildParts: ({ width, depth, height }) => {
    const topH = 3.6
    const mainD = Math.min(64, depth * 0.5)
    const wingW = Math.min(56, width * 0.36)
    const legH = height - topH
    const pedW = Math.min(44, wingW - 6)
    const pedD = Math.min(46, depth - mainD - 8)
    const pedX = width / 2 - wingW / 2
    const pedY = depth / 2 - pedD / 2 - 3
    const leg = (x: number, y: number): GeometryPart => ({
      kind: 'cylinder',
      x,
      y,
      z: 0,
      width: 3.4,
      topWidth: 4.4,
      depth: 3.4,
      radialSegments: 12,
      height: legH,
      colorSlot: 'frame',
      edgeLevel: 'detail',
    })

    return [
      // Main wide desktop along rear wall
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + mainD / 2,
        z: height - topH,
        width,
        depth: mainD,
        height: topH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Right return wing desktop extending forward
      {
        kind: 'box',
        x: width / 2 - wingW / 2,
        y: -depth / 2 + mainD + (depth - mainD) / 2,
        z: height - topH,
        width: wingW,
        depth: depth - mainD,
        height: topH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Support legs under main desk and corner
      leg(-width / 2 + 6, -depth / 2 + 6),
      leg(-width / 2 + 6, -depth / 2 + mainD - 6),
      leg(width / 2 - 6, -depth / 2 + 6),
      leg(width / 2 - wingW + 6, -depth / 2 + mainD - 6),
      // Rear modesty rail along main desk
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 6,
        z: height - topH - 18,
        width: width - 14,
        depth: 2,
        height: 16,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Left side stretcher bar connecting front & back legs
      {
        kind: 'box',
        x: -width / 2 + 6,
        y: -depth / 2 + mainD / 2,
        z: 16,
        width: 2.2,
        depth: mainD - 12,
        height: 2.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Integrated 3-drawer storage pedestal supporting the front end of the return wing
      {
        kind: 'box',
        x: pedX,
        y: pedY - 1,
        z: 5,
        width: pedW,
        depth: pedD - 2,
        height: legH - 5,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: pedX,
        y: pedY - 1,
        z: 0,
        width: pedW - 4,
        depth: pedD - 5,
        height: 5,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      ...drawerStack({
        x: pedX,
        width: pedW - 4,
        frontY: pedY + pedD / 2 - 0.2,
        z: 7,
        totalHeight: legH - 9,
        rows: 3,
        pullStyle: 'bar',
      }),
    ]
  },
}
