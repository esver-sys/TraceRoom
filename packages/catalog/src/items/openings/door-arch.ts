import type { CatalogItemDef } from '../../types.js'

export const doorArch: CatalogItemDef = {
  id: 'door_arch',
  name: '哑口门洞',
  category: 'openings',
  placementType: 'in_wall_floor',
  defaultDimensions: { width: 120, depth: 16, height: 220 },
  constraints: {
    minWidth: 70,
    maxWidth: 360,
    minDepth: 8,
    maxDepth: 40,
    minHeight: 190,
    maxHeight: 265,
  },
  defaultColors: { primary: '#EFE8DB', frame: '#B59E82' },
  clearance: { front: 50, back: 50 },
  aiHint:
    '无门扇哑口门洞，常用于阳台连通、玄关与客餐厅过道，无开门扫掠干涉，保持前后通行净空即可。',
  buildParts: ({ width, depth, height }) => {
    const casing = 4.5
    return [
      {
        kind: 'box',
        x: -width / 2 + casing / 2,
        y: 0,
        z: 0,
        width: casing,
        depth: depth + 2.4,
        height,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - casing / 2,
        y: 0,
        z: 0,
        width: casing,
        depth: depth + 2.4,
        height,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - casing,
        width,
        depth: depth + 2.4,
        height: casing,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - casing - 2,
        width: Math.max(20, width - casing * 2),
        depth: depth + 1,
        height: 2,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
    ]
  },
}
