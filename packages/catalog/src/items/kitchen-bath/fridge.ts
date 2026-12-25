import type { CatalogItemDef, GeometryPart } from '../../types.js'

export const fridge: CatalogItemDef = {
  id: 'fridge',
  name: '双门冰箱',
  category: 'kitchen_bath',
  placementType: 'wall_floor',
  defaultDimensions: { width: 70, depth: 68, height: 185 },
  constraints: {
    minWidth: 55,
    maxWidth: 100,
    minDepth: 58,
    maxDepth: 80,
    minHeight: 150,
    maxHeight: 210,
  },
  defaultColors: {
    primary: '#E7ECEE',
    secondary: '#D7E0E3',
    accent: '#C4D0D4',
    frame: '#8E999E',
  },
  clearance: { front: 70 },
  aiHint: '靠墙放置，前方留足开门与取物空间。',
  buildParts: ({ width, depth, height }) => {
    const footH = 3
    const bodyH = height - footH
    const bodyD = depth - 4.5
    const doorY = depth / 2 - 2
    const upperZ = footH + bodyH * 0.4
    const upperH = bodyH * 0.58
    const freezerH = bodyH * 0.37
    const isFrench = width >= 76

    const parts: GeometryPart[] = [
      // Recessed base plinth
      {
        kind: 'box',
        x: 0,
        y: -2,
        z: 0,
        width: width - 6,
        depth: bodyD - 6,
        height: footH,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      // Main refrigerator insulated body
      {
        kind: 'box',
        x: 0,
        y: -2.2,
        z: footH,
        width,
        depth: bodyD,
        height: bodyH,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ]

    if (isFrench) {
      const halfW = (width - 3.6) / 2
      for (const side of [-1, 1] as const) {
        parts.push(
          {
            kind: 'box',
            x: side * (halfW / 2 + 0.8),
            y: doorY,
            z: upperZ,
            width: halfW,
            depth: 3.6,
            height: upperH,
            colorSlot: 'secondary',
            edgeLevel: 'primary',
          },
          {
            kind: 'box',
            x: side * 3.8,
            y: depth / 2 + 0.4,
            z: upperZ + upperH * 0.16,
            width: 1.6,
            depth: 1.6,
            height: Math.min(44, upperH * 0.45),
            colorSlot: 'frame',
            edgeLevel: 'detail',
          },
        )
      }
      // Two pull-out freezer drawers at bottom
      const drawerH = (freezerH - 2) / 2
      for (let r = 0; r < 2; r++) {
        const dz = footH + 1 + r * (drawerH + 2)
        parts.push(
          {
            kind: 'box',
            x: 0,
            y: doorY,
            z: dz,
            width: width - 2,
            depth: 3.6,
            height: drawerH,
            colorSlot: 'secondary',
            edgeLevel: 'detail',
          },
          {
            kind: 'box',
            x: 0,
            y: depth / 2 + 0.4,
            z: dz + drawerH - 4,
            width: width * 0.45,
            depth: 1.5,
            height: 1.5,
            colorSlot: 'frame',
            edgeLevel: 'detail',
          },
        )
      }
    } else {
      // Classic tall refrigerator upper door + lower freezer door with slim vertical handles
      parts.push(
        {
          kind: 'box',
          x: 0,
          y: doorY,
          z: upperZ,
          width: width - 2,
          depth: 3.6,
          height: upperH,
          colorSlot: 'secondary',
          edgeLevel: 'primary',
        },
        {
          kind: 'box',
          x: -width / 2 + 6,
          y: depth / 2 + 0.4,
          z: upperZ + upperH * 0.14,
          width: 1.6,
          depth: 1.6,
          height: Math.min(36, upperH * 0.36),
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: 0,
          y: doorY,
          z: footH + 1,
          width: width - 2,
          depth: 3.6,
          height: freezerH,
          colorSlot: 'secondary',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: -width / 2 + 6,
          y: depth / 2 + 0.4,
          z: footH + freezerH - 24,
          width: 1.6,
          depth: 1.6,
          height: 20,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
      )
    }

    // Subtle dispenser / display accent strip on upper door
    parts.push({
      kind: 'box',
      x: isFrench ? -width * 0.25 : width * 0.12,
      y: depth / 2 - 0.1,
      z: upperZ + upperH * 0.52,
      width: Math.min(14, width * 0.2),
      depth: 0.6,
      height: Math.min(20, upperH * 0.2),
      colorSlot: 'accent',
      edgeLevel: 'detail',
    })

    return parts
  },
}
