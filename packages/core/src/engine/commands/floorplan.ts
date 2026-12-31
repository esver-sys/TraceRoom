import {
  type CreateRectRoomInput,
  CreateRectRoomInputSchema,
  type DetachWallEndInput,
  DetachWallEndInputSchema,
  type ModifyWallGroupInput,
  ModifyWallGroupInputSchema,
  type ModifyWallInput,
  ModifyWallInputSchema,
  type SceneDocument,
  type WallKind,
} from '@traceroom/schema'
import { findRoomContainingPoint, getWallGeometry } from '../../floorplan/topology/queries.js'
import {
  previewWallEdit,
  previewWallGroupEdit,
  reconcileWallChange,
} from '../../floorplan/walls.js'
import { dist, quantize } from '../../geometry/math.js'
import { type CommandResult, nextShortId } from '../command.js'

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
        kind: 'wall',
        thickness: 18,
        height: next.meta.defaultWallHeight,
        isStructural: true,
        frontSurface: { color: '#F5F2EB' },
        backSurface: { color: '#ECE8DF' },
      })
    }
  }

  const reconciled = reconcileWallChange(next, input.clearExisting ? undefined : doc)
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
  options?: {
    kind?: WallKind | undefined
    thickness?: number | undefined
    isStructural?: boolean | undefined
    precise?: boolean
  },
): CommandResult<{ wallId: string }> {
  const kind: WallKind = options?.kind ?? 'wall'
  // Fixed-length previews already resolve the endpoint. Re-snapping it
  // to a nearby corner could silently change the requested length.
  const step = options?.precise ? 0.1 : 0.5
  const p1 = { x: quantize(x1, step), y: quantize(y1, step) }
  const p2 = { x: quantize(x2, step), y: quantize(y2, step) }
  if (dist(p1, p2) < 10) {
    throw new Error(kind === 'divider' ? '虚拟分区线长度至少需要 10cm' : '墙体长度至少需要 10cm')
  }
  const next = structuredClone(doc)
  const findOrCreateCorner = (p: { x: number; y: number }): string => {
    const snap = next.floorplan.corners.find((c) => dist(c, p) < (options?.precise ? 2 : 12))
    if (snap) {
      if (options?.precise && dist(snap, p) > 0)
        throw new Error('定长端点距已有墙角不足 2 cm，请调整长度或方向')
      return snap.id
    }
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
    kind,
    thickness: kind === 'divider' ? 4 : (options?.thickness ?? 14),
    height: next.meta.defaultWallHeight,
    isStructural: kind === 'divider' ? false : (options?.isStructural ?? false),
    frontSurface: { color: '#F5F2EB' },
    backSurface: { color: '#ECE8DF' },
  })
  const reconciled = reconcileWallChange(next, doc)
  // A fully covered stroke reuses the existing segment at its start.
  const result =
    reconciled.floorplan.walls.find((w) => w.id === wallId) ??
    reconciled.floorplan.walls.find((w) => {
      const g = getWallGeometry(reconciled, w.id)
      if (!g || !(g.start.id === startId || g.end.id === startId)) return false
      const sign = g.start.id === startId ? 1 : -1
      return sign * ((p2.x - p1.x) * g.tangent.x + (p2.y - p1.y) * g.tangent.y) > dist(p1, p2) - 0.1
    })
  if (!result) throw new Error('未找到分段后的墙体')
  return {
    next: reconciled,
    label: kind === 'divider' ? '绘制虚拟分区线' : '绘制墙体',
    value: { wallId: result.id },
  }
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

export function detachWallEnd(doc: SceneDocument, raw: DetachWallEndInput): CommandResult<void> {
  const { wallId, cornerId } = DetachWallEndInputSchema.parse(raw)
  const next = structuredClone(doc)
  const { walls, corners } = next.floorplan
  const wall = walls.find((w) => w.id === wallId)
  const corner = corners.find((c) => c.id === cornerId)
  if (!wall || !corner || (wall.startId !== cornerId && wall.endId !== cornerId))
    throw new Error('端点不属于所选墙体')
  if (!walls.some((w) => w !== wall && (w.startId === cornerId || w.endId === cornerId)))
    throw new Error('该端点没有连接其他墙体')
  // Connectivity is by ID. Keep both positions and the split host segments
  // intact so detaching never shortens a wall or moves an opening.
  const id = nextShortId(
    'c',
    corners.map((c) => c.id),
  )
  corners.push({ ...corner, id })
  const start = wall.startId === cornerId
  if (start) wall.startId = id
  else wall.endId = id
  for (const item of next.items) {
    const { host } = item
    if (host.type === 'corner' && host.cornerId === cornerId && host.primaryWallId === wallId)
      item.host = { type: 'none' }
  }
  return {
    next: reconcileWallChange(next, doc),
    value: undefined,
    label: `断开墙体 ${start ? 'A' : 'B'} 端`,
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
  const reconciled = reconcileWallChange(next, doc)
  return { next: reconciled, label: '删除墙体', value: true }
}
