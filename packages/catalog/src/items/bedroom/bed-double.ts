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
    const headD = 10
    const baseH = 26
    const mattressH = 22
    const pillowCount = width >= 145 ? 2 : 1
    const pillowW = pillowCount === 2 ? (width - 28) / 2 : width - 36
    const parts: GeometryPart[] = [
      // Headboard
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + headD / 2,
        z: 0,
        width,
        depth: headD,
        height,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Frame
      {
        kind: 'box',
        x: 0,
        y: headD / 2,
        z: 8,
        width,
        depth: depth - headD,
        height: baseH - 8,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      // Mattress
      {
        kind: 'box',
        x: 0,
        y: headD / 2,
        z: baseH,
        width: width - 6,
        depth: depth - headD - 6,
        height: mattressH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      // Duvet quilt over lower 65% (lifted cleanly above mattress to prevent Z-fighting)
      {
        kind: 'box',
        x: 0,
        y: headD / 2 + (depth - headD) * 0.16,
        z: baseH + mattressH + 0.5,
        width: width - 4,
        depth: (depth - headD) * 0.64,
        height: 4.5,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ]
    for (let i = 0; i < pillowCount; i++) {
      const px = pillowCount === 2 ? (i === 0 ? -pillowW / 2 - 4 : pillowW / 2 + 4) : 0
      parts.push({
        kind: 'box',
        x: px,
        y: -depth / 2 + headD + 22,
        z: baseH + mattressH + 0.5,
        width: pillowW,
        depth: 36,
        height: 11,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      })
    }
    return parts
  },
}
