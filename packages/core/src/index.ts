export * from './geometry/math.js'
export * from './geometry/units.js'
export {
  type WallGeometry,
  isWallDivider,
  classifyWallDirection,
  getCornerMap,
  getWallGeometry,
  getRoomPolygon,
  findRoomContainingPoint,
  getWallRoomSide,
  getRoomWalls,
  isPointWithinOpenZone,
  isFootprintWithinOpenZone,
} from './floorplan/topology/queries.js'
export { reconcileFloorplan, detectRoomsAndReconcile } from './floorplan/topology/reconcile.js'
export { computeWallFreeSegments } from './floorplan/topology/free-segments.js'
export {
  type WallTrimSpan,
  type CornerJointEdge,
  type CornerJoint,
  type WallJointSolution,
  computeWallJoints,
} from './floorplan/wall-joints.js'
export * from './floorplan/openings.js'
export * from './audit/validator.js'
export * from './audit/repair.js'
export { buildSceneDigest } from './output/scene-digest.js'
export { buildBomSummary } from './output/bom-summary.js'
export * from './output/bom-export.js'
export * from './output/svg.js'
export { surfaceOffset, syncSurfaceChildren } from './placement/surface.js'
export {
  type WallEditPreview,
  reconcileWallChange,
  previewWallEditResult,
  previewWallEdit,
  previewWallGroupEditResult,
  previewWallGroupEdit,
} from './floorplan/walls.js'
export {
  type CollinearWallChain,
  getCollinearWallIds,
  getCollinearChainGeometry,
  isCollinearWallGroup,
} from './floorplan/wall-chains.js'
export * from './measurement/selection.js'
export { previewSelectionMove } from './engine/commands/selection.js'
export {
  SURFACE_HOST_CATALOG_IDS,
  type SnapGuideLine,
  type ClearanceRuler,
  type ItemPlacementDraft,
  type SnapItemOptions,
  type SnappedItemResult,
  isSurfaceHostItem,
  createItemPreviewDraft,
} from './placement/draft.js'
export { type MeasureSnapResult, snapMeasurePoint } from './measurement/measure-snap.js'
export { checkPlacementIssues } from './placement/placement-issues.js'
export { snapItemPlacement } from './placement/item-snap.js'
export { measureItemClearances } from './placement/clearance.js'
export * from './engine/engine.js'
export { createStarterStudioDoc } from './templates/studio.js'
export { createBlankRoomDoc } from './templates/blank.js'
export {
  type StarterTemplateId,
  type StarterTemplateMeta,
  STARTER_TEMPLATES,
  createStarterTemplateDoc,
} from './templates/index.js'
export { createTwoBedroomDoc } from './templates/two-bedroom.js'
export { createThreeBedroomDoc } from './templates/three-bedroom.js'
export { createOpenLPlanDoc } from './templates/open-l-plan.js'
export { createCompactLoftDoc } from './templates/compact-loft.js'
export { type LocalAiActionLog, runLocalSmartLayout } from './layout/smart-layout.js'
