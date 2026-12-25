import { cornerLegs } from '../../geometry/legs.js'
import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const dressingTable: CatalogItemDef = {
  id: 'dressing_table',
  name: '梳妆台',
  category: 'bedroom',
  placementType: 'wall_floor',
  defaultDimensions: { width: 100, depth: 46, height: 128 },
  constraints: {
    minWidth: 70,
    maxWidth: 145,
    minDepth: 38,
    maxDepth: 56,
    minHeight: 112,
    maxHeight: 145,
  },
  defaultColors: {
    primary: '#EFE6D8',
    secondary: '#E3EEF2',
    accent: '#DECBB0',
    frame: '#B39978',
  },
  clearance: { front: 65 },
  aiHint: '常置于卧室采光良好的窗侧或床尾墙边，可配布艺脚凳或餐椅。',
  buildParts: ({ width, depth, height }) => {
    const deskH = Math.min(76, Math.max(68, height * 0.59))
    const topH = 3
    const drawerBoxH = 11
    const legH = deskH - topH - drawerBoxH
    const mirrorDiam = Math.min(48, Math.max(30, Math.min(width * 0.46, height - deskH - 6)))
    const mirrorCenterZ = deskH + 5 + mirrorDiam / 2
    const mirrorY = -depth / 2 + 6
    const drawers = width >= 92 ? 2 : 1
    const drawerAreaW = width - 8
    const drawerW = (drawerAreaW - (drawers - 1) * 2.5) / drawers

    const parts: GeometryPart[] = [
      // Slender tapered vanity legs
      ...cornerLegs({
        kind: 'cylinder',
        x: width / 2 - 6,
        y: depth / 2 - 6,
        size: 2.8,
        topSize: 4,
        radialSegments: 12,
        splayDeg: 3,
        height: legH,
      }),
      // Under-table drawer cabinet housing
      {
        kind: 'box',
        x: 0,
        y: -0.6,
        z: legH,
        width: width - 3,
        depth: depth - 2.4,
        height: drawerBoxH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Clean vanity tabletop
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: deskH - topH,
        width,
        depth,
        height: topH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Slim rear tabletop organizer shelf
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 5.5,
        z: deskH,
        width: width * 0.62,
        depth: 10,
        height: 2.2,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
      // Mirror pedestal stem
      {
        kind: 'box',
        x: 0,
        y: mirrorY - 1.2,
        z: deskH + 2,
        width: 5,
        depth: 2.4,
        height: mirrorCenterZ - deskH - 1,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Circular wooden outer frame of vanity mirror
      {
        kind: 'cylinder',
        x: 0,
        y: mirrorY,
        z: mirrorCenterZ - 1.3,
        width: mirrorDiam,
        depth: mirrorDiam,
        radialSegments: 26,
        height: 2.6,
        rotXDeg: 90,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Pale reflective glass face inset in mirror frame
      {
        kind: 'cylinder',
        x: 0,
        y: mirrorY + 1.1,
        z: mirrorCenterZ - 0.5,
        width: mirrorDiam - 4.4,
        depth: mirrorDiam - 4.4,
        radialSegments: 26,
        height: 0.9,
        rotXDeg: 90,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Tiny cosmetic bottle accent on tabletop corner
      {
        kind: 'cylinder',
        x: width / 2 - 12,
        y: -depth / 2 + 12,
        z: deskH,
        width: 5.5,
        topWidth: 4.5,
        depth: 5.5,
        radialSegments: 14,
        height: 10,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
    ]

    for (let i = 0; i < drawers; i++) {
      const dx = -drawerAreaW / 2 + drawerW / 2 + i * (drawerW + 2.5)
      parts.push(
        {
          kind: 'box',
          x: dx,
          y: depth / 2 - 0.9,
          z: legH + 1.2,
          width: drawerW,
          depth: 1.6,
          height: drawerBoxH - 2.4,
          colorSlot: 'accent',
          edgeLevel: 'detail',
        },
        {
          kind: 'cylinder',
          x: dx,
          y: depth / 2 + 0.5,
          z: legH + drawerBoxH / 2 - 0.9,
          width: 2.2,
          depth: 2.2,
          radialSegments: 12,
          height: 1.5,
          rotXDeg: 90,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
      )
    }

    return parts
  },
}
