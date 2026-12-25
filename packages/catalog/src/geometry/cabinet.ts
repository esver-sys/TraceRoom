import type { ColorSlotKey, GeometryPart } from '../types.js'

/** Generates framed front cabinet doors with reveal gaps and vertical or knob pulls. */
export function cabinetDoors({
  width,
  frontY,
  z,
  height,
  count,
  doorDepth = 1.8,
  gap = 1.6,
  handleStyle = 'vertical',
  handleHeight = 14,
  handleZRatio = 0.5,
  doorColor = 'secondary',
  handleColor = 'frame',
}: {
  width: number
  frontY: number
  z: number
  height: number
  count: number
  doorDepth?: number | undefined
  gap?: number | undefined
  handleStyle?: 'vertical' | 'horizontal' | 'knob' | 'none' | undefined
  handleHeight?: number | undefined
  handleZRatio?: number | undefined
  doorColor?: ColorSlotKey | undefined
  handleColor?: ColorSlotKey | undefined
}): GeometryPart[] {
  const parts: GeometryPart[] = []
  const bays = Math.max(1, count)
  const bayW = width / bays
  const panelW = Math.max(4, bayW - gap)

  for (let i = 0; i < bays; i++) {
    const cx = -width / 2 + bayW * (i + 0.5)
    parts.push({
      kind: 'box',
      x: cx,
      y: frontY - doorDepth / 2,
      z,
      width: panelW,
      depth: doorDepth,
      height,
      colorSlot: doorColor,
      edgeLevel: 'detail',
    })

    if (handleStyle === 'none') continue

    const handleSide = bays === 1 ? 1 : i % 2 === 0 ? 1 : -1
    const handleOffsetX = handleSide * Math.max(2, panelW * 0.34)
    const handleY = frontY + 0.6

    if (handleStyle === 'vertical') {
      const hLen = Math.min(handleHeight, Math.max(4, height * 0.45))
      parts.push({
        kind: 'box',
        x: cx + handleOffsetX,
        y: handleY,
        z: z + (height - hLen) * handleZRatio,
        width: 1.4,
        depth: 1.4,
        height: hLen,
        colorSlot: handleColor,
        edgeLevel: 'detail',
      })
    } else if (handleStyle === 'horizontal') {
      const hW = Math.min(14, Math.max(6, panelW * 0.32))
      parts.push({
        kind: 'box',
        x: cx,
        y: handleY,
        z: z + Math.max(2, height * handleZRatio - 0.8),
        width: hW,
        depth: 1.4,
        height: 1.4,
        colorSlot: handleColor,
        edgeLevel: 'detail',
      })
    } else {
      parts.push({
        kind: 'cylinder',
        x: cx + (bays === 1 ? 0 : handleOffsetX),
        y: handleY,
        z: z + Math.max(1.5, height * handleZRatio - 1),
        width: 2.2,
        depth: 2.2,
        height: 1.6,
        rotXDeg: 90,
        radialSegments: 12,
        colorSlot: handleColor,
        edgeLevel: 'detail',
      })
    }
  }
  return parts
}

/** Generates a vertical stack of drawer fronts with centered pulls or knobs. */
export function drawerStack({
  x = 0,
  width,
  frontY,
  z,
  totalHeight,
  rows,
  drawerDepth = 1.8,
  gap = 1.6,
  pullStyle = 'bar',
  drawerColor = 'secondary',
  pullColor = 'frame',
}: {
  x?: number | undefined
  width: number
  frontY: number
  z: number
  totalHeight: number
  rows: number
  drawerDepth?: number | undefined
  gap?: number | undefined
  pullStyle?: 'bar' | 'knob' | undefined
  drawerColor?: ColorSlotKey | undefined
  pullColor?: ColorSlotKey | undefined
}): GeometryPart[] {
  const parts: GeometryPart[] = []
  const count = Math.max(1, rows)
  const rowH = (totalHeight - gap * (count - 1)) / count
  const safeRowH = Math.max(3, rowH)

  for (let r = 0; r < count; r++) {
    const rz = z + r * (safeRowH + gap)
    parts.push({
      kind: 'box',
      x,
      y: frontY - drawerDepth / 2,
      z: rz,
      width,
      depth: drawerDepth,
      height: safeRowH,
      colorSlot: drawerColor,
      edgeLevel: 'detail',
    })
    if (pullStyle === 'bar') {
      const pullW = Math.min(16, Math.max(6, width * 0.28))
      parts.push({
        kind: 'box',
        x,
        y: frontY + 0.6,
        z: rz + safeRowH * 0.56,
        width: pullW,
        depth: 1.3,
        height: 1.4,
        colorSlot: pullColor,
        edgeLevel: 'detail',
      })
    } else {
      parts.push({
        kind: 'cylinder',
        x,
        y: frontY + 0.6,
        z: rz + safeRowH * 0.5 - 0.8,
        width: 2.2,
        depth: 2.2,
        height: 1.5,
        rotXDeg: 90,
        radialSegments: 12,
        colorSlot: pullColor,
        edgeLevel: 'detail',
      })
    }
  }
  return parts
}

/** Generates a curated minimal architectural cluster of books on a shelf. */
export function shelfBooks({
  x,
  y,
  z,
  maxWidth,
  depth,
  maxHeight,
  pattern = 0,
  colors = ['accent', 'secondary', 'frame'],
}: {
  x: number
  y: number
  z: number
  maxWidth: number
  depth: number
  maxHeight: number
  pattern?: number | undefined
  colors?: readonly ColorSlotKey[] | undefined
}): GeometryPart[] {
  const parts: GeometryPart[] = []
  const bookDepth = Math.min(18, Math.max(10, depth - 6))
  const count = maxWidth >= 34 ? 4 : maxWidth >= 22 ? 3 : 2
  const slotW = Math.min(4.2, (maxWidth - 4) / (count + 1))
  if (slotW < 1.5 || maxHeight < 10) return parts

  const heights = [0.76, 0.66, 0.82, 0.58]
  const totalW = count * (slotW + 0.6)
  const startX = x - totalW / 2 + slotW / 2

  for (let i = 0; i < count; i++) {
    const bh = Math.max(
      8,
      Math.min(26, maxHeight * (heights[(i + pattern) % heights.length] ?? 0.7)),
    )
    const colorSlot = colors[(i + pattern) % colors.length] ?? 'accent'
    const isLeaning = i === count - 1 && count >= 3
    parts.push({
      kind: 'box',
      x: startX + i * (slotW + 0.6) + (isLeaning ? 1.8 : 0),
      y,
      z,
      width: slotW,
      depth: bookDepth,
      height: bh,
      rotYDeg: isLeaning ? 14 : 0,
      colorSlot,
      edgeLevel: 'detail',
    })
  }
  return parts
}
