import type { CatalogItemDef } from '../../types.js'

export const doorDouble: CatalogItemDef = {
  id: 'door_double',
  name: '双开平开门',
  category: 'openings',
  placementType: 'in_wall_floor',
  defaultDimensions: { width: 150, depth: 16, height: 210 },
  constraints: {
    minWidth: 110,
    maxWidth: 240,
    minDepth: 8,
    maxDepth: 40,
    minHeight: 195,
    maxHeight: 250,
  },
  defaultColors: { primary: '#DFD2BE', frame: '#8E7B64' },
  clearance: { front: 80 },
  aiHint: '双开平开门常用于主卧套间、书房或入户门厅，左右双扇 90° 开启区域均需保持净空。',
  buildParts: ({ width, depth, height }) => {
    const jamb = 5
    const innerW = Math.max(40, width - jamb * 2)
    const gap = 1
    const leafW = Math.max(18, (innerW - gap) / 2)
    const leafH = Math.max(40, height - jamb)
    const handleZ = Math.min(leafH - 18, Math.max(40, Math.round(leafH * 0.46)))
    return [
      {
        kind: 'box',
        x: -width / 2 + jamb / 2,
        y: 0,
        z: 0,
        width: jamb,
        depth: depth + 2,
        height,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - jamb / 2,
        y: 0,
        z: 0,
        width: jamb,
        depth: depth + 2,
        height,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - jamb,
        width,
        depth: depth + 2,
        height: jamb,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -(leafW + gap) / 2,
        y: 0,
        z: 0,
        width: leafW,
        depth: 4,
        height: leafH,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: (leafW + gap) / 2,
        y: 0,
        z: 0,
        width: leafW,
        depth: 4,
        height: leafH,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: -6,
        y: 0,
        z: handleZ,
        width: 2,
        depth: 7,
        height: 14,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 6,
        y: 0,
        z: handleZ,
        width: 2,
        depth: 7,
        height: 14,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ]
  },
}
