import type { Vec2, measureRoomClearances, measureWalls } from '@traceroom/core'
import type {
  AddOpeningInput,
  ModifyItemInput,
  ModifyOpeningInput,
  ModifyWallGroupInput,
  ModifyWallInput,
  MoveSelectionInput,
  Opening,
  PlaceAtPositionInput,
  SceneItem,
  WallKind,
} from '@traceroom/schema'

export type ViewMode = '2d' | '3d'
export type ProjectionMode = 'perspective' | 'isometric'
export type WallCutawayMode = 'auto' | 'half' | 'full'

export interface OpeningPlacementTool {
  kind?: 'opening' | undefined
  catalogId: AddOpeningInput['catalogId']
  wallId?: string | undefined
}

export interface ItemPlacementTool {
  kind: 'item'
  catalogId: string
  preferredSurfaceHostId?: string | undefined
}

export interface FloorplanUnderlay {
  imageDataUrl: string
  naturalWidth: number
  naturalHeight: number
  /** Physical centimeters represented by one natural image pixel */
  cmPerPixel: number
  /** Center X in cm */
  offsetX: number
  /** Center Y in cm */
  offsetY: number
  /** Clockwise rotation in degrees */
  rotationDeg: number
  /** 0.05..1 */
  opacity: number
  visible: boolean
  locked: boolean
  showIn3D?: boolean | undefined
}

export interface UnderlayCalibrationProjection {
  start: Vec2
  end: Vec2
  startScreen: Vec2
  endScreen: Vec2
  midScreen: Vec2
  currentCm: number
  pixelDistance: number
  locked: boolean
}

export type InteractionTool =
  | 'select'
  | 'draw_wall'
  | 'draw_divider'
  | 'measure'
  | 'calibrate_underlay'
  | 'move_underlay'
  | OpeningPlacementTool
  | ItemPlacementTool

export function isWallDrawTool(tool: InteractionTool): tool is 'draw_wall' | 'draw_divider' {
  return tool === 'draw_wall' || tool === 'draw_divider'
}

export function isOpeningPlacementTool(tool: InteractionTool): tool is OpeningPlacementTool {
  return typeof tool === 'object' && tool.kind !== 'item'
}

export function isItemPlacementTool(tool: InteractionTool): tool is ItemPlacementTool {
  return typeof tool === 'object' && tool.kind === 'item'
}

export const wallSideLabel = {
  N: '北侧墙',
  E: '东侧墙',
  S: '南侧墙',
  W: '西侧墙',
  DIAGONAL: '斜墙',
}

export interface SelectionMeasurements {
  translation?: Vec2 | undefined
  error?: string | null
  item?: { id: string; room: ReturnType<typeof measureRoomClearances>; delta: Vec2 } | undefined
  walls: ReturnType<typeof measureWalls>
  shiftCm?: number | undefined
}

export interface MeasurementProjection {
  values: SelectionMeasurements
  labels: {
    key: string
    pos: Vec2
    value: number
    target:
      | { kind: 'itemGap'; itemId: string; wallId: string }
      | { kind: 'wallGap'; wallId: string; oppositeId: string }
      | { kind: 'angle'; wallId: string; otherId: string; cornerId: string }
      | { kind: 'length'; wallIds: string[]; primary: boolean }
  }[]
}

export interface WallSelectionProjection {
  corners?: { id: string; pos: Vec2 }[]
  start?: Vec2 | undefined
  end?: Vec2 | undefined
  label: Vec2
  lengthCm: number
  segmentCount?: number | undefined
  heightHandle?: { pos: Vec2; heightCm: number } | undefined
  angleDeg?: number | undefined
  snapped?: boolean | undefined
  error: string | null
}

export type OpeningResizeHandleId = 'start' | 'end' | 'bottom'

export interface OpeningResizeHandleProjection {
  id: OpeningResizeHandleId
  kind: 'width' | 'bottom'
  pos: Vec2
  label: string
  active?: boolean | undefined
}

export interface OpeningSelectionProjection {
  openingId: string
  heightHandle?: { pos: Vec2; heightCm: number } | undefined
  resizeHandles: OpeningResizeHandleProjection[]
  widthCm: number
  heightCm: number
  sillHeightCm: number
  isWindow: boolean
  resizing?: boolean | undefined
  activeHandleId?: OpeningResizeHandleId | 'height' | undefined
  error: string | null
}

export type ItemResizeHandleId =
  | 'left'
  | 'right'
  | 'front'
  | 'back'
  | 'fl'
  | 'fr'
  | 'bl'
  | 'br'
  | 'bottom'

export interface ItemResizeHandleProjection {
  id: ItemResizeHandleId
  kind: 'edge' | 'corner' | 'bottom'
  pos: Vec2
  label: string
  active?: boolean | undefined
}

export interface AuditFrame {
  origin: Vec2
  scale: number
  previews: SceneItem[]
}

export interface ItemSelectionProjection {
  itemId: string
  mode?: 'elevation' | 'height' | undefined
  handle?: { pos: Vec2; valueCm: number } | undefined
  resizeHandles: ItemResizeHandleProjection[]
  dimensions: { width: number; depth: number; height: number }
  elevationCm: number
  resizing?: boolean | undefined
  activeHandleId?: ItemResizeHandleId | 'vertical' | undefined
}

export interface OpeningPreview {
  cursor?: Vec2
  opening: Opening
  error: string | null
}

export interface ItemPlacementPreview {
  catalogId: string
  name: string
  x: number
  y: number
  z: number
  rotationDeg: number
  dimensions: { width: number; depth: number; height: number }
  roomId?: string | undefined
  host: SceneItem['host']
  snappedWall: boolean
  snappedCorner: boolean
  snappedAlign: boolean
  error: string | null
  blockingError: boolean
}

export interface ClearanceLabelProjection {
  direction: 'front' | 'back' | 'left' | 'right'
  distanceCm: number
  targetKind: 'wall' | 'item' | 'surface_edge'
  tight: boolean
  screenX: number
  screenY: number
}

export interface MeasureProjection {
  start: Vec2
  end: Vec2
  startScreen: Vec2
  endScreen: Vec2
  midScreen: Vec2
  distanceCm: number
  dxCm: number
  dyCm: number
  angleDeg: number
  locked: boolean
  snapKind: 'point' | 'edge' | 'angle' | 'none'
}

export interface RoomLabelProjection {
  roomId: string
  name: string
  areaSqm: number
  screenX: number
  screenY: number
}

export interface DrawWallPreview {
  start: Vec2
  end: Vec2
  lengthCm: number
  angleDeg?: number | undefined
  chained?: boolean | undefined
  closing?: boolean | undefined
}

export interface WallSelectOptions {
  toggle?: boolean | undefined
  chain?: boolean | undefined
}

export interface ObjectSelection {
  selectedWallIds: string[]
  selectedOpeningIds: string[]
  selectedItemIds: string[]
}

export interface SelectionBox {
  left: number
  top: number
  width: number
  height: number
}

export interface ViewportCallbacks {
  onMoveSelectionCommit?: (input: MoveSelectionInput) => void
  onMeasurementsChange?: (projection: MeasurementProjection | null) => void
  onSelectionBoxChange?: (box: SelectionBox | null) => void
  onSelectBox?: (ids: ObjectSelection, additive: boolean) => void
  onSelectWall?: (wallId: string, options?: WallSelectOptions) => void
  onWallSelectionChange?: (selection: WallSelectionProjection | null) => void
  onWallEditCommit?: (input: ModifyWallInput) => void
  onWallGroupEditCommit?: (input: ModifyWallGroupInput) => void
  onSelectOpening?: (id: string, toggle?: boolean) => void
  onOpeningSelectionChange?: (selection: OpeningSelectionProjection | null) => void
  onOpeningPreviewChange?: (preview: OpeningPreview | null) => void
  onAddOpeningCommit?: (input: AddOpeningInput) => void
  onMoveOpeningCommit?: (openingId: string, offsetCm: number) => void
  onOpeningEditCommit?: (input: ModifyOpeningInput) => void
  onSelectItem?: (itemId: string | null, toggle?: boolean) => void
  onItemSelectionChange?: (selection: ItemSelectionProjection | null) => void
  onAuditFrame?: (frame: AuditFrame) => void
  onSelectRoom?: (roomId: string | null) => void
  onMoveItemCommit?: (itemId: string, x: number, y: number) => void
  onModifyItemCommit?: (input: ModifyItemInput) => void
  onPlaceItemCommit?: (input: PlaceAtPositionInput) => void
  onItemPlacementPreviewChange?: (preview: ItemPlacementPreview | null) => void
  onClearanceLabelsChange?: (labels: ClearanceLabelProjection[]) => void
  onMeasureChange?: (measure: MeasureProjection | null) => void
  onUnderlayCalibrationChange?: (calibration: UnderlayCalibrationProjection | null) => void
  onUnderlayMoveCommit?: (offsetX: number, offsetY: number) => void
  onCancelTool?: () => void
  onAddWallCommit?: (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    precise?: boolean,
    kind?: WallKind,
  ) => boolean | undefined
  onRoomLabelsChange?: (labels: RoomLabelProjection[]) => void
  onDrawPreviewChange?: (preview: DrawWallPreview | null) => void
}
