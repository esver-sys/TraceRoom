import type { Vec2 } from '@traceroom/core'
import type {
  AddOpeningInput,
  ModifyItemInput,
  ModifyOpeningInput,
  ModifyWallGroupInput,
  ModifyWallInput,
  Opening,
} from '@traceroom/schema'

export type ViewMode = '2d' | '3d'
export type WallCutawayMode = 'auto' | 'half' | 'full'
export type InteractionTool =
  | 'select'
  | 'draw_wall'
  | { catalogId: AddOpeningInput['catalogId']; wallId?: string }

export interface WallSelectionProjection {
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

export interface OpeningSelectionProjection {
  openingId: string
  heightHandle: { pos: Vec2; heightCm: number }
  sillHeightCm: number
  isWindow: boolean
  error: string | null
}

export interface ItemSelectionProjection {
  itemId: string
  mode: 'elevation' | 'height'
  handle: { pos: Vec2; valueCm: number }
}

export interface OpeningPreview {
  cursor?: Vec2
  opening: Opening
  error: string | null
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
  chained?: boolean | undefined
  closing?: boolean | undefined
}

export interface WallSelectOptions {
  toggle?: boolean | undefined
  chain?: boolean | undefined
}

export interface ViewportCallbacks {
  onSelectWall?: (wallId: string, options?: WallSelectOptions) => void
  onWallSelectionChange?: (selection: WallSelectionProjection | null) => void
  onWallEditCommit?: (input: ModifyWallInput) => void
  onWallGroupEditCommit?: (input: ModifyWallGroupInput) => void
  onSelectOpening?: (id: string) => void
  onOpeningSelectionChange?: (selection: OpeningSelectionProjection | null) => void
  onOpeningPreviewChange?: (preview: OpeningPreview | null) => void
  onAddOpeningCommit?: (input: AddOpeningInput) => void
  onMoveOpeningCommit?: (openingId: string, offsetCm: number) => void
  onOpeningEditCommit?: (input: ModifyOpeningInput) => void
  onSelectItem?: (itemId: string | null) => void
  onItemSelectionChange?: (selection: ItemSelectionProjection | null) => void
  onSelectRoom?: (roomId: string | null) => void
  onMoveItemCommit?: (itemId: string, x: number, y: number) => void
  onModifyItemCommit?: (input: ModifyItemInput) => void
  onAddWallCommit?: (x1: number, y1: number, x2: number, y2: number) => boolean | undefined
  onRoomLabelsChange?: (labels: RoomLabelProjection[]) => void
  onDrawPreviewChange?: (preview: DrawWallPreview | null) => void
}
