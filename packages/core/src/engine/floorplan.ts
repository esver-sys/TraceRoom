import {
  type CreateRectRoomInput,
  CreateRectRoomInputSchema,
  type ModifyWallGroupInput,
  ModifyWallGroupInputSchema,
  type ModifyWallInput,
  ModifyWallInputSchema,
  type SceneDocument,
} from '@traceroom/schema'
import { dist, quantize } from '../math.js'
import { findRoomContainingPoint } from '../topology.js'
import { previewWallEdit, previewWallGroupEdit, reconcileWallChange } from '../walls.js'
import { type CommandResult, nextShortId } from './command.js'

export function createRectRoom(
  doc: SceneDocument,
  rawInput: CreateRectRoomInput,
): CommandResult<{ roomId: string }> {
  const input = CreateRectRoomInputSchema.parse(rawInput)
  const next = structuredClone(doc)
  if (input.clearExisting) {
    next.floorplan.corners = []
    next.floorplan.walls = []
    next.floorplan.rooms = []
    next.openings = []
    next.items = []
  }

  const pts = [
    { x: quantize(input.x, 0.1), y: quantize(input.y, 0.1) },
    { x: quantize(input.x + input.widthCm, 0.1), y: quantize(input.y, 0.1) },
    { x: quantize(input.x + input.widthCm, 0.1), y: quantize(input.y + input.depthCm, 0.1) },
    { x: quantize(input.x, 0.1), y: quantize(input.y + input.depthCm, 0.1) },
  ]

  const cornerIds: string[] = []
  for (const p of pts) {
    const existing = next.floorplan.corners.find((c) => dist(c, p) < 2)
    if (existing) {
      cornerIds.push(existing.id)
    } else {
      const id = nextShortId(
        'c',
        next.floorplan.corners.map((c) => c.id),
      )
      next.floorplan.corners.push({ id, x: p.x, y: p.y })
      cornerIds.push(id)
    }
  }

  for (let i = 0; i < 4; i++) {
    const a = cornerIds[i]
    const b = cornerIds[(i + 1) % 4]
    if (!a || !b) continue
    const exists = next.floorplan.walls.some(
      (w) => (w.startId === a && w.endId === b) || (w.startId === b && w.endId === a),
    )
    if (!exists) {
      const id = nextShortId(
        'w',
        next.floorplan.walls.map((w) => w.id),
      )
      next.floorplan.walls.push({
        id,
        startId: a,
        endId: b,
        thickness: 18,
        height: next.meta.defaultWallHeight,
        isStructural: true,
        frontSurface: { color: '#F5F2EB' },
        backSurface: { color: '#ECE8DF' },
      })
    }
  }

  const reconciled = reconcileWallChange(next)
  const center = { x: input.x + input.widthCm / 2, y: input.y + input.depthCm / 2 }
  const targetRoom = findRoomContainingPoint(reconciled, center)
  if (targetRoom) {
    targetRoom.name = input.name
    targetRoom.role = input.role
    if (input.floorColor) targetRoom.floorColor = input.floorColor
    if (input.floorPattern) targetRoom.floorPattern = input.floorPattern
  }

  return {
    next: reconciled,
    label: `创建房间「${input.name}」`,
    value: { roomId: targetRoom?.id ?? reconciled.floorplan.rooms[0]?.id ?? 'r1' },
  }
}

export function addWall(
  doc: SceneDocument,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options?: { thickness?: number | undefined; isStructural?: boolean | undefined },
): CommandResult<{ wallId: string }> {
  const p1 = { x: quantize(x1, 0.5), y: quantize(y1, 0.5) }
  const p2 = { x: quantize(x2, 0.5), y: quantize(y2, 0.5) }
  if (dist(p1, p2) < 10) {
    throw new Error('墙体长度至少需要 10cm')
  }
  const next = structuredClone(doc)
  const findOrCreateCorner = (p: { x: number; y: number }): string => {
    const snap = next.floorplan.corners.find((c) => dist(c, p) < 12)
    if (snap) return snap.id
    const id = nextShortId(
      'c',
      next.floorplan.corners.map((c) => c.id),
    )
    next.floorplan.corners.push({ id, x: p.x, y: p.y })
    return id
  }
  const startId = findOrCreateCorner(p1)
  const endId = findOrCreateCorner(p2)
  if (startId === endId) {
    throw new Error('墙体起止点重合')
  }
  const wallId = nextShortId(
    'w',
    next.floorplan.walls.map((w) => w.id),
  )
  next.floorplan.walls.push({
    id: wallId,
    startId,
    endId,
    thickness: options?.thickness ?? 14,
    height: next.meta.defaultWallHeight,
    isStructural: options?.isStructural ?? false,
    frontSurface: { color: '#F5F2EB' },
    backSurface: { color: '#ECE8DF' },
  })
  const reconciled = reconcileWallChange(next)
  return { next: reconciled, label: '绘制墙体', value: { wallId } }
}

export function modifyWall(doc: SceneDocument, rawInput: ModifyWallInput): CommandResult<void> {
  const input = ModifyWallInputSchema.parse(rawInput)
  const next = previewWallEdit(doc, input)
  if (next === doc) return { value: undefined }
  return { next, label: '编辑墙体', value: undefined }
}

export function modifyWalls(
  doc: SceneDocument,
  rawInput: ModifyWallGroupInput,
): CommandResult<void> {
  const input = ModifyWallGroupInputSchema.parse(rawInput)
  const next = previewWallGroupEdit(doc, input)
  if (next === doc) return { value: undefined }
  return {
    next,
    label: input.wallIds.length > 1 ? `批量编辑 ${input.wallIds.length} 段墙体` : '编辑墙体',
    value: undefined,
  }
}

export function removeWall(doc: SceneDocument, wallId: string): CommandResult<boolean> {
  const next = structuredClone(doc)
  const idx = next.floorplan.walls.findIndex((w) => w.id === wallId)
  if (idx === -1) return { value: false }
  next.floorplan.walls.splice(idx, 1)
  next.openings = next.openings.filter((o) => o.wallId !== wallId)
  // Retain furniture at its last position when its support disappears.
  for (const item of next.items) {
    const host = item.host
    if (
      (host.type === 'wall' && host.wallId === wallId) ||
      (host.type === 'corner' && host.primaryWallId === wallId)
    )
      item.host = { type: 'none' }
  }
  // Remove orphaned corners
  const usedCorners = new Set<string>()
  for (const w of next.floorplan.walls) {
    usedCorners.add(w.startId)
    usedCorners.add(w.endId)
  }
  next.floorplan.corners = next.floorplan.corners.filter((c) => usedCorners.has(c.id))
  const reconciled = reconcileWallChange(next)
  return { next: reconciled, label: '删除墙体', value: true }
}
