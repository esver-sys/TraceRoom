import {
  SCHEMA_VERSION,
  type SceneDocument,
  SceneDocumentSchema,
  type ThemeId,
  type UpdateRoomStyleInput,
  UpdateRoomStyleInputSchema,
} from '@traceroom/schema'
import { quantize } from '../math.js'
import { detectRoomsAndReconcile, getRoomWalls, getWallRoomSide } from '../topology.js'
import type { CommandResult } from './command.js'

export function createEmptyDocument(title = '未命名方案'): SceneDocument {
  return SceneDocumentSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    meta: {
      id: `proj_${Date.now()}`,
      title,
      theme: 'paper_oak',
      unit: 'cm',
      defaultWallHeight: 280,
      sunTime: 10.5,
      showSunPatch: true,
    },
    floorplan: { corners: [], walls: [], rooms: [] },
    openings: [],
    items: [],
  })
}

export function prepareDocument(raw: unknown): SceneDocument {
  return detectRoomsAndReconcile(SceneDocumentSchema.parse(raw))
}

export function updateRoomStyle(
  doc: SceneDocument,
  rawInput: UpdateRoomStyleInput,
): CommandResult<boolean> {
  const input = UpdateRoomStyleInputSchema.parse(rawInput)
  const next = structuredClone(doc)
  const room = next.floorplan.rooms.find((r) => r.id === input.roomId)
  if (!room) return { value: false }
  if (input.name !== undefined) room.name = input.name
  if (input.role !== undefined) room.role = input.role
  if (input.floorColor !== undefined) room.floorColor = input.floorColor
  if (input.floorPattern !== undefined) room.floorPattern = input.floorPattern
  if (input.wallColor !== undefined) {
    const roomWalls = getRoomWalls(next, room)
    for (const w of roomWalls) {
      const sideInfo = getWallRoomSide(next, w.id, room.id)
      if (!sideInfo) continue
      if (sideInfo.side === 'front') {
        w.frontSurface.color = input.wallColor
      } else {
        w.backSurface.color = input.wallColor
      }
    }
  }
  return { next, label: `更新房间「${room.name}」样式`, value: true }
}

export function setTheme(doc: SceneDocument, theme: ThemeId): CommandResult<void> {
  if (doc.meta.theme === theme) return { value: undefined }
  const next = structuredClone(doc)
  next.meta.theme = theme
  return { next, label: `切换主题为 ${theme}`, value: undefined }
}

export function withSunSettings(
  doc: SceneDocument,
  sunTime: number,
  showSunPatch: boolean,
): SceneDocument {
  const next = structuredClone(doc)
  next.meta.sunTime = Math.max(6, Math.min(19, quantize(sunTime, 0.25)))
  next.meta.showSunPatch = showSunPatch
  return next
}

export function setTitle(doc: SceneDocument, title: string): CommandResult<void> {
  const trimmed = title.trim()
  if (!trimmed) return { value: undefined }
  const next = structuredClone(doc)
  next.meta.title = trimmed
  return { next, label: '重命名方案', value: undefined }
}
