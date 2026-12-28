import type { CatalogItemDef } from '../../types.js'

export const pipeShaft: CatalogItemDef = {
  id: 'pipe_shaft',
  name: '管道井 / 包管',
  category: 'structure',
  placementType: 'wall_floor',
  defaultDimensions: { width: 35, depth: 35, height: 280 },
  constraints: {
    minWidth: 15,
    maxWidth: 120,
    minDepth: 15,
    maxDepth: 120,
    minHeight: 100,
    maxHeight: 360,
  },
  defaultColors: { primary: '#ECE8E0', secondary: '#D7D1C6', frame: '#7A746B' },
  clearance: {},
  aiHint: '厨卫或阳台角落立管包管与烟道井，通常紧贴墙角布置，橱柜、浴室柜或洗衣机需避让。',
  buildParts: ({ width, depth, height }) => {
    const baseH = Math.min(8, Math.max(4, height * 0.03))
    const bodyH = Math.max(20, height - baseH)
    const hatchW = Math.max(8, Math.min(28, width * 0.6))
    const hatchH = Math.max(12, Math.min(36, bodyH * 0.22))
    const hatchZ = Math.min(bodyH - hatchH + baseH - 6, Math.max(baseH + 10, height * 0.35))
    return [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth,
        height: baseH,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: baseH,
        width,
        depth,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: depth / 2 + 0.5,
        z: hatchZ,
        width: hatchW,
        depth: 1,
        height: hatchH,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]
  },
}
