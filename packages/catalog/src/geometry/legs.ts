import type { ColorSlotKey, GeometryPart } from '../types.js'

/** x and y are the distances from the furniture centre to each leg centre. */
export function cornerLegs({
  kind,
  x,
  y,
  size,
  height,
  topSize,
  radialSegments,
  splayDeg,
  colorSlot = 'frame',
}: {
  kind: GeometryPart['kind']
  x: number
  y: number
  size: number
  height: number
  topSize?: number | undefined
  radialSegments?: number | undefined
  splayDeg?: number | undefined
  colorSlot?: ColorSlotKey | undefined
}): GeometryPart[] {
  const leg = (lx: number, ly: number): GeometryPart => {
    const part: GeometryPart = {
      kind,
      x: lx,
      y: ly,
      z: 0,
      width: size,
      depth: size,
      height,
      colorSlot,
      edgeLevel: 'detail',
    }
    if (kind === 'cylinder' && topSize !== undefined) {
      part.topWidth = topSize
    }
    if (kind === 'cylinder' && radialSegments !== undefined) {
      part.radialSegments = radialSegments
    }
    if (splayDeg) {
      // Splay bottom outward, top inward toward furniture center
      part.rotYDeg = lx < 0 ? splayDeg : -splayDeg
      part.rotXDeg = ly < 0 ? splayDeg : -splayDeg
    }
    return part
  }
  return [leg(-x, -y), leg(x, -y), leg(-x, y), leg(x, y)]
}

/** Four recessed perimeter apron rails directly beneath a tabletop. */
export function apronRails({
  width,
  depth,
  z,
  height,
  thickness = 2.4,
  colorSlot = 'frame',
}: {
  width: number
  depth: number
  z: number
  height: number
  thickness?: number | undefined
  colorSlot?: ColorSlotKey | undefined
}): GeometryPart[] {
  const innerD = Math.max(2, depth - thickness * 2)
  return [
    {
      kind: 'box',
      x: 0,
      y: -depth / 2 + thickness / 2,
      z,
      width,
      depth: thickness,
      height,
      colorSlot,
      edgeLevel: 'detail',
    },
    {
      kind: 'box',
      x: 0,
      y: depth / 2 - thickness / 2,
      z,
      width,
      depth: thickness,
      height,
      colorSlot,
      edgeLevel: 'detail',
    },
    {
      kind: 'box',
      x: -width / 2 + thickness / 2,
      y: 0,
      z,
      width: thickness,
      depth: innerD,
      height,
      colorSlot,
      edgeLevel: 'detail',
    },
    {
      kind: 'box',
      x: width / 2 - thickness / 2,
      y: 0,
      z,
      width: thickness,
      depth: innerD,
      height,
      colorSlot,
      edgeLevel: 'detail',
    },
  ]
}
