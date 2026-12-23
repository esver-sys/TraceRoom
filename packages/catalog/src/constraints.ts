import type { Dimensions } from '@traceroom/schema'
import type { CatalogItemDef, PartialDimensionsInput } from './types.js'

export function clampDimensions(def: CatalogItemDef, partial?: PartialDimensionsInput): Dimensions {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
  return {
    width: clamp(
      partial?.width ?? def.defaultDimensions.width,
      def.constraints.minWidth,
      def.constraints.maxWidth,
    ),
    depth: clamp(
      partial?.depth ?? def.defaultDimensions.depth,
      def.constraints.minDepth,
      def.constraints.maxDepth,
    ),
    height: clamp(
      partial?.height ?? def.defaultDimensions.height,
      def.constraints.minHeight,
      def.constraints.maxHeight,
    ),
  }
}
