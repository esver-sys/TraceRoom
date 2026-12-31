import {
  SCHEMA_VERSION,
  type SceneDocument,
  SceneDocumentSchema,
  type ThemeId,
  type Unit,
  UnitSchema,
  type UpdateRoomStyleInput,
  UpdateRoomStyleInputSchema,
} from '@traceroom/schema'
import { getRoomWalls, getWallRoomSide } from '../floorplan/topology/queries.js'
import { detectRoomsAndReconcile } from '../floorplan/topology/reconcile.js'
import { quantize } from '../geometry/math.js'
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
      sketchyMode: false,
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
  let changed = false
  if (input.name !== undefined) {
    const trimmed = input.name.trim()
    if (trimmed && trimmed !== room.name) {
      room.name = trimmed
      changed = true
    }
  }
  if (input.role !== undefined && input.role !== room.role) {
    room.role = input.role
    changed = true
  }
  if (input.floorColor !== undefined && input.floorColor !== room.floorColor) {
    room.floorColor = input.floorColor
    changed = true
  }
  if (input.floorPattern !== undefined && input.floorPattern !== room.floorPattern) {
    room.floorPattern = input.floorPattern
    changed = true
  }
  if (input.wallColor !== undefined) {
    const roomWalls = getRoomWalls(next, room)
    for (const w of roomWalls) {
      const sideInfo = getWallRoomSide(next, w.id, room.id)
      if (!sideInfo) continue
      if (sideInfo.side === 'front') {
        if (w.frontSurface.color !== input.wallColor) {
          w.frontSurface.color = input.wallColor
          changed = true
        }
      } else if (w.backSurface.color !== input.wallColor) {
        w.backSurface.color = input.wallColor
        changed = true
      }
    }
  }
  if (!changed) return { value: true }
  return { next, label: `更新房间「${room.name}」样式`, value: true }
}

export function setTheme(doc: SceneDocument, theme: ThemeId): CommandResult<void> {
  if (doc.meta.theme === theme) return { value: undefined }
  const next = structuredClone(doc)
  next.meta.theme = theme
  return { next, label: `切换主题为 ${theme}`, value: undefined }
}

export function setUnit(doc: SceneDocument, rawUnit: Unit): CommandResult<void> {
  const unit = UnitSchema.parse(rawUnit)
  if (doc.meta.unit === unit) return { value: undefined }
  const next = structuredClone(doc)
  next.meta.unit = unit
  return { next, label: `切换单位制为 ${unit}`, value: undefined }
}

export function setSketchyMode(doc: SceneDocument, enabled: boolean): CommandResult<void> {
  if (doc.meta.sketchyMode === enabled) return { value: undefined }
  const next = structuredClone(doc)
  next.meta.sketchyMode = enabled
  return {
    next,
    label: enabled ? '开启手绘笔触模式' : '关闭手绘笔触模式',
    value: undefined,
  }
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
  if (!trimmed || trimmed === doc.meta.title) return { value: undefined }
  const next = structuredClone(doc)
  next.meta.title = trimmed
  return { next, label: '重命名方案', value: undefined }
}
