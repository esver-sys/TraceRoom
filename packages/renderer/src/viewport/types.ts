import type { Vec2 } from '@traceroom/core'
import type { AddOpeningInput, ModifyWallInput, Opening } from '@traceroom/schema'

export type ViewMode = '2d' | '3d'
export type WallCutawayMode = 'auto' | 'half' | 'full'
export type InteractionTool =
  | 'select'
  | 'draw_wall'
  | { catalogId: AddOpeningInput['catalogId']; wallId?: string }

export interface WallSelectionProjection {
  start: Vec2
  end: Vec2
  label: Vec2
  lengthCm: number
  angleDeg?: number | undefined
  snapped?: boolean | undefined
  error: string | null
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

export interface ViewportCallbacks {
  onSelectWall?: (wallId: string) => void
  onWallSelectionChange?: (selection: WallSelectionProjection | null) => void
  onWallEditCommit?: (input: ModifyWallInput) => void
  onSelectOpening?: (id: string) => void
  onOpeningPreviewChange?: (preview: OpeningPreview | null) => void
  onAddOpeningCommit?: (input: AddOpeningInput) => void
  onMoveOpeningCommit?: (openingId: string, offsetCm: number) => void
  onSelectItem?: (itemId: string | null) => void
  onSelectRoom?: (roomId: string | null) => void
  onMoveItemCommit?: (itemId: string, x: number, y: number) => void
  onAddWallCommit?: (x1: number, y1: number, x2: number, y2: number) => boolean | undefined
  onRoomLabelsChange?: (labels: RoomLabelProjection[]) => void
  onDrawPreviewChange?: (preview: DrawWallPreview | null) => void
}
