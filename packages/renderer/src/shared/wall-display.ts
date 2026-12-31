import type { Opening } from '@traceroom/schema'

export const CUTAWAY_HEIGHT = 18

// Project the handle and drag on the same plane, even on a lowered wall.
export function openingPlaneHeight(opening: Opening, isCutaway: boolean) {
  return isCutaway ? CUTAWAY_HEIGHT / 2 : opening.sillHeight + opening.height / 2
}
