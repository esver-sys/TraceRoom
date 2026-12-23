import type { GeometryPart } from '../types.js'

/** x and y are the distances from the furniture centre to each leg centre. */
export function cornerLegs({
  kind,
  x,
  y,
  size,
  height,
}: {
  kind: GeometryPart['kind']
  x: number
  y: number
  size: number
  height: number
}): GeometryPart[] {
  const leg = (x: number, y: number): GeometryPart => ({
    kind,
    x,
    y,
    z: 0,
    width: size,
    depth: size,
    height,
    colorSlot: 'frame',
    edgeLevel: 'detail',
  })
  return [leg(-x, -y), leg(x, -y), leg(-x, y), leg(x, y)]
}
