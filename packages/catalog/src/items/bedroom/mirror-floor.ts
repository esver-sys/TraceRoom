import type { CatalogItemDef } from '../../types.js'

export const mirrorFloor: CatalogItemDef = {
  id: 'mirror_floor',
  name: '落地穿衣镜',
  category: 'bedroom',
  placementType: 'wall_floor',
  defaultDimensions: { width: 55, depth: 36, height: 172 },
  constraints: {
    minWidth: 40,
    maxWidth: 85,
    minDepth: 26,
    maxDepth: 48,
    minHeight: 145,
    maxHeight: 200,
  },
  defaultColors: { primary: '#E4EFF2', secondary: '#F2F7F9', frame: '#B29776' },
  clearance: { front: 60 },
  aiHint: '置于衣柜侧旁或玄关墙角，轻盈斜靠，自带支架。',
  buildParts: ({ width, depth, height }) => {
    const frameW = Math.min(4.2, width * 0.08)
    const mirrorH = height - 4
    const mirrorY = depth * 0.16
    return [
      // Gently leaning timber mirror frame
      {
        kind: 'box',
        x: 0,
        y: mirrorY,
        z: 2,
        width,
        depth: 3.6,
        height: mirrorH,
        rotXDeg: -6,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Reflective full-length mirror glass surface
      {
        kind: 'box',
        x: 0,
        y: mirrorY + 1.6,
        z: 2 + frameW,
        width: width - frameW * 2,
        depth: 0.9,
        height: mirrorH - frameW * 2,
        rotXDeg: -6,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      // Diagonal pale specular highlight band across glass for crisp architectural readability
      {
        kind: 'box',
        x: -width * 0.12,
        y: mirrorY + 2.2,
        z: mirrorH * 0.56,
        width: width * 0.44,
        depth: 0.4,
        height: 4.5,
        rotXDeg: -6,
        rotYDeg: 32,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      // Rear A-frame wooden easel support legs
      {
        kind: 'box',
        x: -width * 0.3,
        y: -depth * 0.24,
        z: 0,
        width: 3,
        depth: 2.6,
        height: height * 0.62,
        rotXDeg: 14,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width * 0.3,
        y: -depth * 0.24,
        z: 0,
        width: 3,
        depth: 2.6,
        height: height * 0.62,
        rotXDeg: 14,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Rear easel horizontal cross-brace
      {
        kind: 'box',
        x: 0,
        y: -depth * 0.32,
        z: height * 0.22,
        width: width * 0.64,
        depth: 2.4,
        height: 2.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]
  },
}
