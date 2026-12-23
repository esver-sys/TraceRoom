import type { ColorSlots, Dimensions, PlacementType, ThemeId } from '@traceroom/schema'

export type CatalogCategory =
  | 'openings'
  | 'living'
  | 'bedroom'
  | 'dining'
  | 'study'
  | 'kitchen_bath'
  | 'decor'

export type ColorSlotKey = 'primary' | 'secondary' | 'accent' | 'frame'

export interface GeometryPart {
  kind: 'box' | 'cylinder'
  /** Local center X in cm (width axis) */
  x: number
  /** Local center Y in cm (depth axis, +Y is front facing into room) */
  y: number
  /** Local bottom Z in cm (height axis, 0 is item base) */
  z: number
  width: number
  depth: number
  height: number
  colorSlot: ColorSlotKey
  edgeLevel: 'primary' | 'detail'
}

export interface ClearanceSpec {
  front?: number
  back?: number
  left?: number
  right?: number
}

export interface DimensionConstraints {
  minWidth: number
  maxWidth: number
  minDepth: number
  maxDepth: number
  minHeight: number
  maxHeight: number
}

export interface CatalogItemDef {
  id: string
  name: string
  category: CatalogCategory
  placementType: PlacementType
  defaultDimensions: Dimensions
  constraints: DimensionConstraints
  defaultElevation?: number
  defaultColors: ColorSlots
  clearance: ClearanceSpec
  aiHint: string
  buildParts: (dim: Dimensions) => GeometryPart[]
}

export interface ThemePalette {
  id: ThemeId
  name: string
  background: string
  paperGrid: string
  wallTop: string
  wallFill: string
  wallCutawayLine: string
  structuralLine: string
  primaryLine: string
  detailLine: string
  auxLine: string
  floorDefault: string
  selectionAccent: string
  sunPatchColor: string
  sunPatchOpacity: number
  diffAdded: string
  diffRemoved: string
}

export const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  paper_oak: {
    id: 'paper_oak',
    name: '素纸原木',
    background: '#F6F2EA',
    paperGrid: '#E4DDD0',
    wallTop: '#EFECE5',
    wallFill: '#FAF7F1',
    wallCutawayLine: '#7E786E',
    structuralLine: '#2A2723',
    primaryLine: '#38342F',
    detailLine: '#7D766D',
    auxLine: '#B5AEA2',
    floorDefault: '#EFE7DA',
    selectionAccent: '#3D7A68',
    sunPatchColor: '#F7D78A',
    sunPatchOpacity: 0.24,
    diffAdded: '#2E8B57',
    diffRemoved: '#C84B4B',
  },
  blueprint: {
    id: 'blueprint',
    name: '工程蓝图',
    background: '#162F4D',
    paperGrid: '#23446B',
    wallTop: '#244C7A',
    wallFill: '#1D3E63',
    wallCutawayLine: '#78A9D6',
    structuralLine: '#F2F8FF',
    primaryLine: '#D6EBFF',
    detailLine: '#84B7E3',
    auxLine: '#4E7FAD',
    floorDefault: '#1B3A5C',
    selectionAccent: '#63E6BE',
    sunPatchColor: '#8CE99A',
    sunPatchOpacity: 0.14,
    diffAdded: '#63E6BE',
    diffRemoved: '#FF8787',
  },
  pure_ink: {
    id: 'pure_ink',
    name: '极简白描',
    background: '#FFFFFF',
    paperGrid: '#ECECEC',
    wallTop: '#F0F0F0',
    wallFill: '#FAFAFA',
    wallCutawayLine: '#757575',
    structuralLine: '#121212',
    primaryLine: '#262626',
    detailLine: '#7A7A7A',
    auxLine: '#BDBDBD',
    floorDefault: '#F7F7F7',
    selectionAccent: '#1F6FEB',
    sunPatchColor: '#FFE08A',
    sunPatchOpacity: 0.2,
    diffAdded: '#1A7F37',
    diffRemoved: '#CF222E',
  },
}

export function getThemePalette(theme: ThemeId): ThemePalette {
  return THEME_PALETTES[theme]
}

export const CATALOG_ITEMS: readonly CatalogItemDef[] = [
  // --- Openings ---
  {
    id: 'door_single',
    name: '单开平开门',
    category: 'openings',
    placementType: 'in_wall_floor',
    defaultDimensions: { width: 90, depth: 16, height: 210 },
    constraints: {
      minWidth: 70,
      maxWidth: 120,
      minDepth: 8,
      maxDepth: 40,
      minHeight: 195,
      maxHeight: 240,
    },
    defaultColors: { primary: '#DFD2BE', frame: '#8E7B64' },
    clearance: { front: 90 },
    aiHint: '平开门需保持门扇开启 90° 扇形区域完全净空。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: -width / 2 + 2.5,
        y: 0,
        z: 0,
        width: 5,
        depth: depth + 2,
        height,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - 2.5,
        y: 0,
        z: 0,
        width: 5,
        depth: depth + 2,
        height,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - 5,
        width,
        depth: depth + 2,
        height: 5,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width: width - 10,
        depth: 4,
        height: height - 5,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'door_sliding',
    name: '双扇推拉门',
    category: 'openings',
    placementType: 'in_wall_floor',
    defaultDimensions: { width: 160, depth: 16, height: 215 },
    constraints: {
      minWidth: 120,
      maxWidth: 320,
      minDepth: 8,
      maxDepth: 40,
      minHeight: 200,
      maxHeight: 250,
    },
    defaultColors: { primary: '#DCE8EC', frame: '#5B6268' },
    clearance: { front: 50, back: 50 },
    aiHint: '推拉门无扇形扫掠占用，但前后需留出通行通道。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - 4,
        width,
        depth: depth + 2,
        height: 4,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -width / 4,
        y: -2,
        z: 0,
        width: width / 2 + 2,
        depth: 3,
        height: height - 4,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 4,
        y: 2,
        z: 0,
        width: width / 2 + 2,
        depth: 3,
        height: height - 4,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'window_standard',
    name: '标准平开窗',
    category: 'openings',
    placementType: 'in_wall',
    defaultDimensions: { width: 160, depth: 16, height: 145 },
    constraints: {
      minWidth: 60,
      maxWidth: 360,
      minDepth: 8,
      maxDepth: 40,
      minHeight: 60,
      maxHeight: 200,
    },
    defaultElevation: 90,
    defaultColors: { primary: '#D8ECF5', frame: '#6F7378' },
    clearance: { front: 35 },
    aiHint: '标准窗台高约 90cm，窗前宜避开高大衣柜以保证采光。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth: depth + 4,
        height: 4,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - 4,
        width,
        depth: depth + 2,
        height: 4,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -width / 2 + 2,
        y: 0,
        z: 4,
        width: 4,
        depth: depth + 2,
        height: height - 8,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - 2,
        y: 0,
        z: 4,
        width: 4,
        depth: depth + 2,
        height: height - 8,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 4,
        width: 3,
        depth: 6,
        height: height - 8,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'window_floor',
    name: '全景落地窗',
    category: 'openings',
    placementType: 'in_wall',
    defaultDimensions: { width: 240, depth: 16, height: 225 },
    constraints: {
      minWidth: 120,
      maxWidth: 460,
      minDepth: 8,
      maxDepth: 40,
      minHeight: 180,
      maxHeight: 250,
    },
    defaultElevation: 15,
    defaultColors: { primary: '#D8ECF5', frame: '#4C5257' },
    clearance: { front: 50 },
    aiHint: '落地窗是客厅/卧室主采光面，避免高家具遮挡。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth: depth + 2,
        height: 5,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - 5,
        width,
        depth: depth + 2,
        height: 5,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -width / 2 + 2.5,
        y: 0,
        z: 5,
        width: 5,
        depth: depth + 2,
        height: height - 10,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - 2.5,
        y: 0,
        z: 5,
        width: 5,
        depth: depth + 2,
        height: height - 10,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
    ],
  },

  // --- Living ---
  {
    id: 'sofa_3seat',
    name: '直排布艺沙发',
    category: 'living',
    placementType: 'wall_floor',
    defaultDimensions: { width: 220, depth: 90, height: 82 },
    constraints: {
      minWidth: 140,
      maxWidth: 340,
      minDepth: 75,
      maxDepth: 115,
      minHeight: 70,
      maxHeight: 100,
    },
    defaultColors: {
      primary: '#DCE2D7',
      secondary: '#C6D0BE',
      accent: '#B8C6B0',
      frame: '#CBB89D',
    },
    clearance: { front: 60 },
    aiHint: '宜靠实墙居中摆放，正对电视墙；前方 40~50cm 常搭配茶几。',
    buildParts: ({ width, depth, height }) => {
      const armW = Math.min(16, width * 0.1)
      const backD = Math.min(18, depth * 0.22)
      const legH = 12
      const seatH = Math.min(42, height * 0.52)
      const innerW = width - armW * 2
      const cushions = Math.max(2, Math.round(innerW / 68))
      const cushionW = innerW / cushions
      const parts: GeometryPart[] = [
        // Base plinth / frame
        {
          kind: 'box',
          x: 0,
          y: 0,
          z: legH,
          width,
          depth,
          height: 14,
          colorSlot: 'frame',
          edgeLevel: 'primary',
        },
        // 4 legs
        {
          kind: 'cylinder',
          x: -width / 2 + 8,
          y: -depth / 2 + 8,
          z: 0,
          width: 5,
          depth: 5,
          height: legH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'cylinder',
          x: width / 2 - 8,
          y: -depth / 2 + 8,
          z: 0,
          width: 5,
          depth: 5,
          height: legH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'cylinder',
          x: -width / 2 + 8,
          y: depth / 2 - 8,
          z: 0,
          width: 5,
          depth: 5,
          height: legH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'cylinder',
          x: width / 2 - 8,
          y: depth / 2 - 8,
          z: 0,
          width: 5,
          depth: 5,
          height: legH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        // Left & right armrests
        {
          kind: 'box',
          x: -width / 2 + armW / 2,
          y: 0,
          z: legH + 14,
          width: armW,
          depth,
          height: height * 0.52,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        {
          kind: 'box',
          x: width / 2 - armW / 2,
          y: 0,
          z: legH + 14,
          width: armW,
          depth,
          height: height * 0.52,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        // Backrest
        {
          kind: 'box',
          x: 0,
          y: -depth / 2 + backD / 2,
          z: legH + 14,
          width: innerW,
          depth: backD,
          height: height - legH - 14,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
      ]
      for (let i = 0; i < cushions; i++) {
        const cx = -innerW / 2 + cushionW * (i + 0.5)
        parts.push({
          kind: 'box',
          x: cx,
          y: backD / 2,
          z: legH + 14,
          width: cushionW - 2,
          depth: depth - backD - 2,
          height: seatH - legH - 14,
          colorSlot: 'secondary',
          edgeLevel: 'detail',
        })
        parts.push({
          kind: 'box',
          x: cx,
          y: -depth / 2 + backD + 7,
          z: seatH,
          width: cushionW - 6,
          depth: 13,
          height: Math.max(20, height - seatH - 4),
          colorSlot: 'accent',
          edgeLevel: 'detail',
        })
      }
      return parts
    },
  },
  {
    id: 'sofa_l',
    name: 'L 型转角沙发',
    category: 'living',
    placementType: 'corner',
    defaultDimensions: { width: 260, depth: 165, height: 82 },
    constraints: {
      minWidth: 200,
      maxWidth: 360,
      minDepth: 130,
      maxDepth: 220,
      minHeight: 70,
      maxHeight: 100,
    },
    defaultColors: {
      primary: '#DCE2D7',
      secondary: '#C9D3C2',
      accent: '#B3C2AA',
      frame: '#CBB89D',
    },
    clearance: { front: 50 },
    aiHint: '适合较大客厅靠墙角摆放，贵妃榻一侧尽量不阻挡阳台门。',
    buildParts: ({ width, depth, height }) => {
      const seatD = 88
      const chaiseW = Math.min(92, width * 0.38)
      const armW = 14
      const seatH = 42
      return [
        // Main body
        {
          kind: 'box',
          x: 0,
          y: -depth / 2 + seatD / 2,
          z: 8,
          width,
          depth: seatD,
          height: seatH - 8,
          colorSlot: 'secondary',
          edgeLevel: 'primary',
        },
        // Backrest
        {
          kind: 'box',
          x: 0,
          y: -depth / 2 + 9,
          z: seatH,
          width: width - armW,
          depth: 18,
          height: height - seatH,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        // Left armrest
        {
          kind: 'box',
          x: -width / 2 + armW / 2,
          y: -depth / 2 + seatD / 2,
          z: 8,
          width: armW,
          depth: seatD,
          height: 58,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        // Chaise extension on right side
        {
          kind: 'box',
          x: width / 2 - chaiseW / 2,
          y: seatD / 2,
          z: 8,
          width: chaiseW,
          depth: depth - seatD,
          height: seatH - 8,
          colorSlot: 'accent',
          edgeLevel: 'primary',
        },
        {
          kind: 'box',
          x: width / 2 - armW / 2,
          y: 0,
          z: 8,
          width: armW,
          depth,
          height: 58,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
      ]
    },
  },
  {
    id: 'armchair',
    name: '单人休闲椅',
    category: 'living',
    placementType: 'floor',
    defaultDimensions: { width: 80, depth: 82, height: 78 },
    constraints: {
      minWidth: 62,
      maxWidth: 105,
      minDepth: 65,
      maxDepth: 100,
      minHeight: 68,
      maxHeight: 95,
    },
    defaultColors: { primary: '#E8D7C3', secondary: '#DFC9AE', frame: '#A48C72' },
    clearance: { front: 50 },
    aiHint: '可放在客厅侧角或落地窗边构成阅读角。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 2,
        z: 14,
        width: width - 16,
        depth: depth - 14,
        height: 26,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 8,
        z: 14,
        width: width - 12,
        depth: 16,
        height: height - 14,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -width / 2 + 6,
        y: 0,
        z: 14,
        width: 12,
        depth,
        height: 42,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: width / 2 - 6,
        y: 0,
        z: 14,
        width: 12,
        depth,
        height: 42,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'cylinder',
        x: -width / 2 + 8,
        y: -depth / 2 + 8,
        z: 0,
        width: 5,
        depth: 5,
        height: 14,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'cylinder',
        x: width / 2 - 8,
        y: -depth / 2 + 8,
        z: 0,
        width: 5,
        depth: 5,
        height: 14,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'cylinder',
        x: -width / 2 + 8,
        y: depth / 2 - 8,
        z: 0,
        width: 5,
        depth: 5,
        height: 14,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'cylinder',
        x: width / 2 - 8,
        y: depth / 2 - 8,
        z: 0,
        width: 5,
        depth: 5,
        height: 14,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'coffee_table',
    name: '原木茶几',
    category: 'living',
    placementType: 'floor',
    defaultDimensions: { width: 120, depth: 60, height: 42 },
    constraints: {
      minWidth: 60,
      maxWidth: 160,
      minDepth: 45,
      maxDepth: 95,
      minHeight: 32,
      maxHeight: 55,
    },
    defaultColors: { primary: '#E6D4B8', frame: '#BFA582' },
    clearance: { front: 35, back: 35 },
    aiHint: '常置于沙发正前方 40~45cm 处。',
    buildParts: ({ width, depth, height }) => {
      const topH = 4
      const legInsetX = Math.min(10, width * 0.12)
      const legInsetY = Math.min(8, depth * 0.15)
      return [
        {
          kind: 'box',
          x: 0,
          y: 0,
          z: height - topH,
          width,
          depth,
          height: topH,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        {
          kind: 'box',
          x: 0,
          y: 0,
          z: height * 0.36,
          width: width - legInsetX * 2,
          depth: depth - legInsetY * 2,
          height: 3,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: -width / 2 + legInsetX,
          y: -depth / 2 + legInsetY,
          z: 0,
          width: 5,
          depth: 5,
          height: height - topH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: width / 2 - legInsetX,
          y: -depth / 2 + legInsetY,
          z: 0,
          width: 5,
          depth: 5,
          height: height - topH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: -width / 2 + legInsetX,
          y: depth / 2 - legInsetY,
          z: 0,
          width: 5,
          depth: 5,
          height: height - topH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: width / 2 - legInsetX,
          y: depth / 2 - legInsetY,
          z: 0,
          width: 5,
          depth: 5,
          height: height - topH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
      ]
    },
  },
  {
    id: 'tv_stand',
    name: '电视地柜',
    category: 'living',
    placementType: 'wall_floor',
    defaultDimensions: { width: 180, depth: 42, height: 48 },
    constraints: {
      minWidth: 100,
      maxWidth: 300,
      minDepth: 32,
      maxDepth: 55,
      minHeight: 35,
      maxHeight: 65,
    },
    defaultColors: { primary: '#E9DFCE', secondary: '#DFD2BD', frame: '#B59D7C' },
    clearance: { front: 45 },
    aiHint: '靠在沙发对面实墙，上方可配壁挂电视。',
    buildParts: ({ width, depth, height }) => {
      const legH = 12
      const bodyH = height - legH
      const bays = Math.max(2, Math.round(width / 55))
      const bayW = (width - 6) / bays
      const parts: GeometryPart[] = [
        {
          kind: 'box',
          x: 0,
          y: 0,
          z: legH,
          width,
          depth,
          height: bodyH,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        {
          kind: 'box',
          x: -width / 2 + 8,
          y: -depth / 2 + 6,
          z: 0,
          width: 4,
          depth: 4,
          height: legH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: width / 2 - 8,
          y: -depth / 2 + 6,
          z: 0,
          width: 4,
          depth: 4,
          height: legH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: -width / 2 + 8,
          y: depth / 2 - 6,
          z: 0,
          width: 4,
          depth: 4,
          height: legH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
        {
          kind: 'box',
          x: width / 2 - 8,
          y: depth / 2 - 6,
          z: 0,
          width: 4,
          depth: 4,
          height: legH,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        },
      ]
      for (let i = 0; i < bays; i++) {
        parts.push({
          kind: 'box',
          x: -(width - 6) / 2 + bayW * (i + 0.5),
          y: depth / 2 + 0.8,
          z: legH + 4,
          width: bayW - 3,
          depth: 1.6,
          height: bodyH - 8,
          colorSlot: 'secondary',
          edgeLevel: 'detail',
        })
      }
      return parts
    },
  },
  {
    id: 'tv_wall',
    name: '壁挂电视',
    category: 'living',
    placementType: 'wall_mounted',
    defaultDimensions: { width: 145, depth: 8, height: 84 },
    constraints: {
      minWidth: 90,
      maxWidth: 220,
      minDepth: 5,
      maxDepth: 15,
      minHeight: 55,
      maxHeight: 130,
    },
    defaultElevation: 95,
    defaultColors: { primary: '#494E54', frame: '#2E3236' },
    clearance: { front: 180 },
    aiHint: '壁挂在电视柜正上方离地 90~100cm，与电视柜垂向不冲突。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 2,
        z: height * 0.25,
        width: width * 0.4,
        depth: 4,
        height: height * 0.4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: 1,
        z: 0,
        width,
        depth: Math.max(4, depth - 3),
        height,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ],
  },
  {
    id: 'rug',
    name: '编织地毯',
    category: 'living',
    placementType: 'floor_mat',
    defaultDimensions: { width: 240, depth: 170, height: 1.2 },
    constraints: {
      minWidth: 100,
      maxWidth: 420,
      minDepth: 80,
      maxDepth: 340,
      minHeight: 0.5,
      maxHeight: 3,
    },
    defaultColors: { primary: '#EAE2D3', accent: '#D8CEBC' },
    clearance: {},
    aiHint: '属于地面层，可压在沙发前脚和茶几下方，不计实体碰撞。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth,
        height,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height + 0.12,
        width: width - 16,
        depth: depth - 16,
        height: 0.25,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
    ],
  },

  // --- Dining ---
  {
    id: 'dining_table',
    name: '实木餐桌',
    category: 'dining',
    placementType: 'floor',
    defaultDimensions: { width: 140, depth: 80, height: 75 },
    constraints: {
      minWidth: 80,
      maxWidth: 240,
      minDepth: 70,
      maxDepth: 115,
      minHeight: 70,
      maxHeight: 80,
    },
    defaultColors: { primary: '#E5CFAF', frame: '#B89B73' },
    clearance: { front: 75, back: 75, left: 60, right: 60 },
    aiHint: '四边建议留出 70~80cm 供餐椅拉出与通行。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - 4,
        width,
        depth,
        height: 4,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -width / 2 + 8,
        y: -depth / 2 + 8,
        z: 0,
        width: 6,
        depth: 6,
        height: height - 4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - 8,
        y: -depth / 2 + 8,
        z: 0,
        width: 6,
        depth: 6,
        height: height - 4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: -width / 2 + 8,
        y: depth / 2 - 8,
        z: 0,
        width: 6,
        depth: 6,
        height: height - 4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - 8,
        y: depth / 2 - 8,
        z: 0,
        width: 6,
        depth: 6,
        height: height - 4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'dining_chair',
    name: '木质餐椅',
    category: 'dining',
    placementType: 'floor',
    defaultDimensions: { width: 46, depth: 48, height: 82 },
    constraints: {
      minWidth: 40,
      maxWidth: 58,
      minDepth: 42,
      maxDepth: 58,
      minHeight: 74,
      maxHeight: 94,
    },
    defaultColors: { primary: '#E6D6BE', frame: '#B59C7A' },
    clearance: { back: 30 },
    aiHint: '摆在餐桌旁时正面朝向餐桌中心。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 42,
        width,
        depth,
        height: 4,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 2.5,
        z: 46,
        width,
        depth: 5,
        height: height - 46,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -width / 2 + 4,
        y: -depth / 2 + 4,
        z: 0,
        width: 4,
        depth: 4,
        height: 42,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - 4,
        y: -depth / 2 + 4,
        z: 0,
        width: 4,
        depth: 4,
        height: 42,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: -width / 2 + 4,
        y: depth / 2 - 4,
        z: 0,
        width: 4,
        depth: 4,
        height: 42,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - 4,
        y: depth / 2 - 4,
        z: 0,
        width: 4,
        depth: 4,
        height: 42,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ],
  },

  // --- Bedroom ---
  {
    id: 'bed_double',
    name: '双人床',
    category: 'bedroom',
    placementType: 'wall_floor',
    defaultDimensions: { width: 180, depth: 210, height: 96 },
    constraints: {
      minWidth: 110,
      maxWidth: 230,
      minDepth: 190,
      maxDepth: 230,
      minHeight: 80,
      maxHeight: 120,
    },
    defaultColors: {
      primary: '#F4F1EA',
      secondary: '#D7E0D8',
      accent: '#E5D8C5',
      frame: '#C7B090',
    },
    clearance: { left: 50, right: 50, front: 60 },
    aiHint: '床头靠实墙，尽量避免床头正对房门或紧贴窗户；两侧宜留 50cm 下床通道。',
    buildParts: ({ width, depth, height }) => {
      const headD = 10
      const baseH = 26
      const mattressH = 22
      const pillowCount = width >= 145 ? 2 : 1
      const pillowW = pillowCount === 2 ? (width - 28) / 2 : width - 36
      const parts: GeometryPart[] = [
        // Headboard
        {
          kind: 'box',
          x: 0,
          y: -depth / 2 + headD / 2,
          z: 0,
          width,
          depth: headD,
          height,
          colorSlot: 'frame',
          edgeLevel: 'primary',
        },
        // Frame
        {
          kind: 'box',
          x: 0,
          y: headD / 2,
          z: 8,
          width,
          depth: depth - headD,
          height: baseH - 8,
          colorSlot: 'frame',
          edgeLevel: 'primary',
        },
        // Mattress
        {
          kind: 'box',
          x: 0,
          y: headD / 2,
          z: baseH,
          width: width - 6,
          depth: depth - headD - 6,
          height: mattressH,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        // Duvet quilt over lower 65% (lifted cleanly above mattress to prevent Z-fighting)
        {
          kind: 'box',
          x: 0,
          y: headD / 2 + (depth - headD) * 0.16,
          z: baseH + mattressH + 0.5,
          width: width - 4,
          depth: (depth - headD) * 0.64,
          height: 4.5,
          colorSlot: 'secondary',
          edgeLevel: 'detail',
        },
      ]
      for (let i = 0; i < pillowCount; i++) {
        const px = pillowCount === 2 ? (i === 0 ? -pillowW / 2 - 4 : pillowW / 2 + 4) : 0
        parts.push({
          kind: 'box',
          x: px,
          y: -depth / 2 + headD + 22,
          z: baseH + mattressH + 0.5,
          width: pillowW,
          depth: 36,
          height: 11,
          colorSlot: 'accent',
          edgeLevel: 'detail',
        })
      }
      return parts
    },
  },
  {
    id: 'nightstand',
    name: '床头柜',
    category: 'bedroom',
    placementType: 'wall_floor',
    defaultDimensions: { width: 48, depth: 40, height: 52 },
    constraints: {
      minWidth: 35,
      maxWidth: 68,
      minDepth: 32,
      maxDepth: 50,
      minHeight: 40,
      maxHeight: 65,
    },
    defaultColors: { primary: '#E8D9C3', secondary: '#DFCBB0', frame: '#B99F7E' },
    clearance: { front: 40 },
    aiHint: '紧贴双人床左右两侧靠墙摆放，台面可放台灯。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 10,
        width,
        depth,
        height: height - 10,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: depth / 2 + 0.8,
        z: 14,
        width: width - 8,
        depth: 1.6,
        height: (height - 20) / 2,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: depth / 2 + 0.8,
        z: 16 + (height - 20) / 2,
        width: width - 8,
        depth: 1.6,
        height: (height - 20) / 2,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: -width / 2 + 5,
        y: -depth / 2 + 5,
        z: 0,
        width: 4,
        depth: 4,
        height: 10,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - 5,
        y: -depth / 2 + 5,
        z: 0,
        width: 4,
        depth: 4,
        height: 10,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: -width / 2 + 5,
        y: depth / 2 - 5,
        z: 0,
        width: 4,
        depth: 4,
        height: 10,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - 5,
        y: depth / 2 - 5,
        z: 0,
        width: 4,
        depth: 4,
        height: 10,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'wardrobe',
    name: '定制衣柜',
    category: 'bedroom',
    placementType: 'wall_floor',
    defaultDimensions: { width: 180, depth: 60, height: 220 },
    constraints: {
      minWidth: 80,
      maxWidth: 360,
      minDepth: 50,
      maxDepth: 70,
      minHeight: 180,
      maxHeight: 265,
    },
    defaultColors: { primary: '#EFEAE1', secondary: '#E5DFD3', frame: '#B5A897' },
    clearance: { front: 60 },
    aiHint: '靠实墙摆放，避免遮挡窗户与卧室门开启区，前方留 60cm 开门空间。',
    buildParts: ({ width, depth, height }) => {
      const doors = Math.max(2, Math.round(width / 55))
      const doorW = (width - 4) / doors
      const parts: GeometryPart[] = [
        {
          kind: 'box',
          x: 0,
          y: 0,
          z: 0,
          width,
          depth,
          height,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
      ]
      for (let i = 0; i < doors; i++) {
        const dx = -(width - 4) / 2 + doorW * (i + 0.5)
        parts.push({
          kind: 'box',
          x: dx,
          y: depth / 2 + 0.8,
          z: 8,
          width: doorW - 2,
          depth: 1.6,
          height: height - 12,
          colorSlot: 'secondary',
          edgeLevel: 'detail',
        })
        parts.push({
          kind: 'box',
          x: dx + (i % 2 === 0 ? doorW * 0.32 : -doorW * 0.32),
          y: depth / 2 + 2.2,
          z: height * 0.42,
          width: 2,
          depth: 1.4,
          height: 28,
          colorSlot: 'frame',
          edgeLevel: 'detail',
        })
      }
      return parts
    },
  },

  // --- Study ---
  {
    id: 'desk',
    name: '极简书桌',
    category: 'study',
    placementType: 'wall_floor',
    defaultDimensions: { width: 140, depth: 65, height: 75 },
    constraints: {
      minWidth: 90,
      maxWidth: 220,
      minDepth: 50,
      maxDepth: 85,
      minHeight: 70,
      maxHeight: 80,
    },
    defaultColors: { primary: '#E8D8BE', frame: '#A99274' },
    clearance: { front: 75 },
    aiHint: '可靠窗或靠侧墙摆放，台面支持附着显示器与台灯，前方预留 75cm 座椅区。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - 4,
        width,
        depth,
        height: 4,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: -width / 2 + 5,
        y: -depth / 2 + 5,
        z: 0,
        width: 5,
        depth: 5,
        height: height - 4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - 5,
        y: -depth / 2 + 5,
        z: 0,
        width: 5,
        depth: 5,
        height: height - 4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: -width / 2 + 5,
        y: depth / 2 - 5,
        z: 0,
        width: 5,
        depth: 5,
        height: height - 4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: width / 2 - 5,
        y: depth / 2 - 5,
        z: 0,
        width: 5,
        depth: 5,
        height: height - 4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'office_chair',
    name: '人体工学椅',
    category: 'study',
    placementType: 'floor',
    defaultDimensions: { width: 60, depth: 60, height: 96 },
    constraints: {
      minWidth: 50,
      maxWidth: 72,
      minDepth: 50,
      maxDepth: 72,
      minHeight: 82,
      maxHeight: 115,
    },
    defaultColors: { primary: '#D4DCE0', frame: '#636B70' },
    clearance: { back: 35 },
    aiHint: '置于书桌正前方，正面朝向书桌。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 0,
        width: width * 0.8,
        depth: depth * 0.8,
        height: 6,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 6,
        width: 7,
        depth: 7,
        height: 36,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: 2,
        z: 42,
        width: width - 10,
        depth: depth - 12,
        height: 6,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 8,
        z: 48,
        width: width - 14,
        depth: 6,
        height: height - 48,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ],
  },
  {
    id: 'bookshelf',
    name: '开放书架',
    category: 'study',
    placementType: 'wall_floor',
    defaultDimensions: { width: 100, depth: 34, height: 195 },
    constraints: {
      minWidth: 50,
      maxWidth: 240,
      minDepth: 26,
      maxDepth: 45,
      minHeight: 90,
      maxHeight: 240,
    },
    defaultColors: { primary: '#E9DEC9', secondary: '#DFD2B9', frame: '#B79E7B' },
    clearance: { front: 50 },
    aiHint: '靠墙立放，适合书房或客厅侧墙。',
    buildParts: ({ width, depth, height }) => {
      const shelves = Math.max(3, Math.round(height / 38))
      const parts: GeometryPart[] = [
        {
          kind: 'box',
          x: -width / 2 + 1.5,
          y: 0,
          z: 0,
          width: 3,
          depth,
          height,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        {
          kind: 'box',
          x: width / 2 - 1.5,
          y: 0,
          z: 0,
          width: 3,
          depth,
          height,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        {
          kind: 'box',
          x: 0,
          y: -depth / 2 + 1,
          z: 0,
          width: width - 6,
          depth: 2,
          height,
          colorSlot: 'secondary',
          edgeLevel: 'detail',
        },
      ]
      for (let i = 0; i <= shelves; i++) {
        const z = (i / shelves) * (height - 3)
        parts.push({
          kind: 'box',
          x: 0,
          y: 0,
          z,
          width: width - 6,
          depth,
          height: 3,
          colorSlot: 'primary',
          edgeLevel: i === 0 || i === shelves ? 'primary' : 'detail',
        })
      }
      return parts
    },
  },

  // --- Kitchen & Bath ---
  {
    id: 'kitchen_base',
    name: '橱柜地柜',
    category: 'kitchen_bath',
    placementType: 'wall_floor',
    defaultDimensions: { width: 180, depth: 60, height: 85 },
    constraints: {
      minWidth: 60,
      maxWidth: 360,
      minDepth: 55,
      maxDepth: 70,
      minHeight: 80,
      maxHeight: 92,
    },
    defaultColors: { primary: '#EEECE7', secondary: '#E0DDD5', frame: '#A49F96' },
    clearance: { front: 80 },
    aiHint: '贴厨房实墙摆放，正上方可加挂橱柜吊柜。',
    buildParts: ({ width, depth, height }) => {
      const doors = Math.max(2, Math.round(width / 55))
      const doorW = (width - 4) / doors
      const parts: GeometryPart[] = [
        {
          kind: 'box',
          x: 0,
          y: 0,
          z: 0,
          width,
          depth,
          height: height - 4,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
        {
          kind: 'box',
          x: 0,
          y: 0,
          z: height - 4,
          width,
          depth: depth + 2,
          height: 4,
          colorSlot: 'frame',
          edgeLevel: 'primary',
        },
      ]
      for (let i = 0; i < doors; i++) {
        parts.push({
          kind: 'box',
          x: -(width - 4) / 2 + doorW * (i + 0.5),
          y: depth / 2 + 0.8,
          z: 10,
          width: doorW - 2,
          depth: 1.6,
          height: height - 18,
          colorSlot: 'secondary',
          edgeLevel: 'detail',
        })
      }
      return parts
    },
  },
  {
    id: 'kitchen_upper',
    name: '橱柜吊柜',
    category: 'kitchen_bath',
    placementType: 'wall_mounted',
    defaultDimensions: { width: 160, depth: 35, height: 72 },
    constraints: {
      minWidth: 60,
      maxWidth: 340,
      minDepth: 30,
      maxDepth: 42,
      minHeight: 55,
      maxHeight: 95,
    },
    defaultElevation: 150,
    defaultColors: { primary: '#F1EFE9', secondary: '#E5E1D8' },
    clearance: {},
    aiHint: '悬挂于橱柜地柜正上方，默认离地 150cm，与地柜合法垂直叠放。',
    buildParts: ({ width, depth, height }) => {
      const doors = Math.max(2, Math.round(width / 50))
      const doorW = (width - 4) / doors
      const parts: GeometryPart[] = [
        {
          kind: 'box',
          x: 0,
          y: 0,
          z: 0,
          width,
          depth,
          height,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
      ]
      for (let i = 0; i < doors; i++) {
        parts.push({
          kind: 'box',
          x: -(width - 4) / 2 + doorW * (i + 0.5),
          y: depth / 2 + 0.8,
          z: 3,
          width: doorW - 2,
          depth: 1.6,
          height: height - 6,
          colorSlot: 'secondary',
          edgeLevel: 'detail',
        })
      }
      return parts
    },
  },
  {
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
    defaultColors: { primary: '#E7ECEE', secondary: '#D7E0E3', frame: '#8E999E' },
    clearance: { front: 70 },
    aiHint: '靠墙放置，前方留足开门与取物空间。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: -2,
        z: 0,
        width,
        depth: depth - 4,
        height,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: depth / 2 - 1.2,
        z: height * 0.42,
        width: width - 2,
        depth: 3.2,
        height: height * 0.56,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: depth / 2 - 1.2,
        z: 4,
        width: width - 2,
        depth: 3.2,
        height: height * 0.36,
        colorSlot: 'secondary',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'toilet',
    name: '坐便器',
    category: 'kitchen_bath',
    placementType: 'wall_floor',
    defaultDimensions: { width: 40, depth: 68, height: 76 },
    constraints: {
      minWidth: 36,
      maxWidth: 46,
      minDepth: 62,
      maxDepth: 74,
      minHeight: 70,
      maxHeight: 84,
    },
    defaultColors: { primary: '#F5F7F8', secondary: '#E8EDF0' },
    clearance: { front: 60, left: 20, right: 20 },
    aiHint: '靠卫生间墙面，前方至少保留 60cm 净空。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: -depth / 2 + 10,
        z: 36,
        width,
        depth: 20,
        height: height - 36,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'cylinder',
        x: 0,
        y: 8,
        z: 0,
        width: width - 4,
        depth: depth - 24,
        height: 40,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
    ],
  },
  {
    id: 'vanity',
    name: '浴室洗手台',
    category: 'kitchen_bath',
    placementType: 'wall_floor',
    defaultDimensions: { width: 80, depth: 48, height: 82 },
    constraints: {
      minWidth: 50,
      maxWidth: 160,
      minDepth: 40,
      maxDepth: 58,
      minHeight: 78,
      maxHeight: 88,
    },
    defaultColors: { primary: '#EFECE6', secondary: '#E5EFF2', frame: '#B5A898' },
    clearance: { front: 65 },
    aiHint: '靠卫生间侧墙，前方留出洗漱站立净空。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 16,
        width,
        depth,
        height: height - 20,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: height - 4,
        width,
        depth: depth + 2,
        height: 4,
        colorSlot: 'secondary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: 2,
        z: height + 0.3,
        width: Math.min(52, width - 16),
        depth: depth - 14,
        height: 1.8,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ],
  },

  // --- Decor & Surface Items ---
  {
    id: 'plant_pot',
    name: '落地龟背竹',
    category: 'decor',
    placementType: 'floor',
    defaultDimensions: { width: 42, depth: 42, height: 118 },
    constraints: {
      minWidth: 24,
      maxWidth: 70,
      minDepth: 24,
      maxDepth: 70,
      minHeight: 45,
      maxHeight: 180,
    },
    defaultColors: { primary: '#B8CEB4', accent: '#9AB896', frame: '#DFCDB8' },
    clearance: {},
    aiHint: '适合点缀窗边、沙发旁或墙角空隙，活跃白描画面。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 0,
        width: width * 0.65,
        depth: depth * 0.65,
        height: height * 0.34,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height * 0.34,
        width: width * 0.92,
        depth: depth * 0.92,
        height: height * 0.42,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height * 0.62,
        width: width * 0.68,
        depth: depth * 0.68,
        height: height * 0.38,
        colorSlot: 'accent',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'lamp_table',
    name: '圆罩台灯',
    category: 'decor',
    placementType: 'surface',
    defaultDimensions: { width: 26, depth: 26, height: 42 },
    constraints: {
      minWidth: 16,
      maxWidth: 40,
      minDepth: 16,
      maxDepth: 40,
      minHeight: 28,
      maxHeight: 62,
    },
    defaultColors: { primary: '#F5E7C6', frame: '#8A7E6E' },
    clearance: {},
    aiHint: '属于台面承托物品，可放在书桌、床头柜或边几上方（on_top_of）。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 0,
        width: width * 0.52,
        depth: depth * 0.52,
        height: 4,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: 4,
        width: 3,
        depth: 3,
        height: height * 0.52,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'cylinder',
        x: 0,
        y: 0,
        z: height * 0.52,
        width,
        depth,
        height: height * 0.48,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
    ],
  },
  {
    id: 'monitor_setup',
    name: '桌面显示器',
    category: 'decor',
    placementType: 'surface',
    defaultDimensions: { width: 64, depth: 22, height: 42 },
    constraints: {
      minWidth: 48,
      maxWidth: 100,
      minDepth: 16,
      maxDepth: 30,
      minHeight: 34,
      maxHeight: 55,
    },
    defaultColors: { primary: '#495057', frame: '#ADB5BD' },
    clearance: {},
    aiHint: '属于台面承托物品，放置于书桌台面（on_top_of）。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: -2,
        z: 0,
        width: 22,
        depth: 16,
        height: 2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: -4,
        z: 2,
        width: 5,
        depth: 4,
        height: height * 0.32,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
      {
        kind: 'box',
        x: 0,
        y: -2,
        z: height * 0.24,
        width,
        depth: 4,
        height: height * 0.76,
        colorSlot: 'primary',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: depth / 2 - 4,
        z: 0,
        width: Math.min(40, width * 0.65),
        depth: 12,
        height: 2,
        colorSlot: 'frame',
        edgeLevel: 'detail',
      },
    ],
  },
  {
    id: 'wall_art',
    name: '装饰挂画',
    category: 'decor',
    placementType: 'wall_mounted',
    defaultDimensions: { width: 90, depth: 4, height: 65 },
    constraints: {
      minWidth: 40,
      maxWidth: 180,
      minDepth: 2,
      maxDepth: 8,
      minHeight: 40,
      maxHeight: 130,
    },
    defaultElevation: 135,
    defaultColors: { primary: '#E9DFCE', accent: '#C6D4C2', frame: '#6A6258' },
    clearance: {},
    aiHint: '悬挂于沙发或床头上方离地约 135cm 处。',
    buildParts: ({ width, depth, height }) => [
      {
        kind: 'box',
        x: 0,
        y: 0,
        z: 0,
        width,
        depth,
        height,
        colorSlot: 'frame',
        edgeLevel: 'primary',
      },
      {
        kind: 'box',
        x: 0,
        y: depth * 0.35,
        z: 4,
        width: width - 8,
        depth: 1.5,
        height: height - 8,
        colorSlot: 'primary',
        edgeLevel: 'detail',
      },
    ],
  },
]

const CATALOG_MAP = new Map<string, CatalogItemDef>(CATALOG_ITEMS.map((item) => [item.id, item]))

export function getCatalogItem(id: string): CatalogItemDef | undefined {
  return CATALOG_MAP.get(id)
}

export function listCatalogItems(filter?: {
  category?: CatalogCategory
  maxWidth?: number
  maxDepth?: number
}): CatalogItemDef[] {
  return CATALOG_ITEMS.filter((item) => {
    if (filter?.category && item.category !== filter.category) return false
    if (filter?.maxWidth !== undefined && item.constraints.minWidth > filter.maxWidth) return false
    if (filter?.maxDepth !== undefined && item.constraints.minDepth > filter.maxDepth) return false
    return true
  })
}

export interface PartialDimensionsInput {
  width?: number | undefined
  depth?: number | undefined
  height?: number | undefined
}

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
