import type {
  Corner,
  ModifyWallGroupInput,
  ModifyWallInput,
  SceneDocument,
} from '@traceroom/schema'
import {
  EPSILON,
  type Vec2,
  dist,
  normalizeAngleDeg,
  polygonSignedArea,
  quantize,
  radToDeg,
} from '../geometry/math.js'
import { syncSurfaceChildren } from '../placement/surface.js'
import { resolveOpening } from './openings.js'
import {
  type WallGeometry,
  findRoomContainingPoint,
  getCornerMap,
  getRoomPolygon,
  getWallGeometry,
  sideOf,
} from './topology/queries.js'
import { reconcileFloorplan } from './topology/reconcile.js'
import { getCollinearChainGeometry } from './wall-chains.js'
import { computeWallJoints } from './wall-joints.js'

export interface WallEditPreview {
  doc: SceneDocument
  wallIds: string[]
}

function wallSegmentKey(a: Vec2, b: Vec2): string {
  const k1 = `${quantize(a.x, 0.1)},${quantize(a.y, 0.1)}`
  const k2 = `${quantize(b.x, 0.1)},${quantize(b.y, 0.1)}`
  return k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`
}

function hasUncutWallCrossing(doc: SceneDocument): boolean {
  const cornerMap = getCornerMap(doc)
  const segments = doc.floorplan.walls.flatMap((w) => {
    const a = cornerMap.get(w.startId)
    const b = cornerMap.get(w.endId)
    return a && b ? [{ a, b, dx: b.x - a.x, dy: b.y - a.y }] : []
  })
  for (const [i, s] of segments.entries()) {
    for (let j = 0; j < i; j++) {
      const r = segments[j]
      if (!r || s.a === r.a || s.b === r.b || s.a === r.b || s.b === r.a) continue
      const det = s.dx * r.dy - s.dy * r.dx
      if (Math.abs(det) < EPSILON) continue
      const dx = r.a.x - s.a.x
      const dy = r.a.y - s.a.y
      const t = (dx * r.dy - dy * r.dx) / det
      const u = (dx * s.dy - dy * s.dx) / det
      if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) return true
    }
  }
  return false
}

function mapWallIds(
  wallIds: readonly string[],
  wallMap: ReadonlyMap<string, string[]>,
  doc: SceneDocument,
): string[] {
  const valid = new Set(doc.floorplan.walls.map((w) => w.id))
  const mapped: string[] = []
  const seen = new Set<string>()
  for (const id of wallIds) {
    for (const nextId of wallMap.get(id) ?? [id]) {
      if (valid.has(nextId) && !seen.has(nextId)) {
        seen.add(nextId)
        mapped.push(nextId)
      }
    }
  }
  return mapped
}

// Called on a private draft only. A new junction can consume space on an
// unchanged neighbouring wall too, so check splits, crossings and final trims before committing.
function reconcileWallChangeWithMap(
  draft: SceneDocument,
  previous?: SceneDocument,
): { doc: SceneDocument; wallMap: Map<string, string[]> } {
  const priorShortSegments = new Set<string>()
  if (previous) {
    for (const w of previous.floorplan.walls) {
      const g = getWallGeometry(previous, w.id)
      if (g && g.length < 10 - EPSILON) priorShortSegments.add(wallSegmentKey(g.start, g.end))
    }
  }
  const { doc: result, wallMap } = reconcileFloorplan(draft)
  if (hasUncutWallCrossing(result)) throw new Error('交点距已有墙角过近，请调整位置')
  for (const w of result.floorplan.walls) {
    const g = getWallGeometry(result, w.id)
    if (!g) throw new Error('墙体端点不能重合')
    if (g.length < 10 - EPSILON && !priorShortSegments.has(wallSegmentKey(g.start, g.end))) {
      throw new Error('分段后墙体长度至少需要 10 cm')
    }
  }
  const { wallTrims } = computeWallJoints(result)
  for (const op of result.openings) {
    const { error } = resolveOpening(result, op, false, wallTrims)
    if (error) throw new Error(`门窗 ${op.id} 无法保留，${error}`)
  }
  for (const item of result.items) {
    const room = findRoomContainingPoint(result, item.transform)
    if (room || !result.floorplan.rooms.some((r) => r.id === item.roomId)) item.roomId = room?.id
  }
  return { doc: result, wallMap }
}

export function reconcileWallChange(draft: SceneDocument, previous?: SceneDocument): SceneDocument {
  return reconcileWallChangeWithMap(draft, previous).doc
}

// A T may already have split the host into two walls. When a free end
// returns exactly to that vertex, reuse its ID instead of splitting again.
function joinMovedEnds(doc: SceneDocument, moved: Corner[]) {
  const plan = doc.floorplan
  for (const c of moved) {
    const hit = plan.corners.find((other) => other.id !== c.id && dist(c, other) < 2)
    if (!hit) continue
    const attached = plan.walls.filter((w) => w.startId === c.id || w.endId === c.id)
    const wall = attached[0]
    if (
      !wall ||
      attached.length !== 1 ||
      dist(c, hit) > EPSILON ||
      moved.includes(hit) ||
      wall.startId === hit.id ||
      wall.endId === hit.id
    )
      throw new Error('角点不能重合')
    if (wall.startId === c.id) wall.startId = hit.id
    else wall.endId = hit.id
    plan.corners = plan.corners.filter((other) => other !== c)
  }
}

function moveAttachments(doc: SceneDocument, before: WallGeometry, after: WallGeometry): void {
  // Keep distances measured from the fixed end. Parallel translation moves both ends equally.
  const delta = dist(before.end, after.end) < EPSILON ? after.length - before.length : 0
  for (const op of doc.openings) {
    if (op.wallId === before.wall.id) op.offsetCm = quantize(op.offsetCm + delta, 0.5)
  }
  const rotation = radToDeg(
    Math.atan2(after.tangent.y, after.tangent.x) - Math.atan2(before.tangent.y, before.tangent.x),
  )
  for (const item of doc.items) {
    const { host, transform } = item
    if (host.type !== 'wall' || host.wallId !== before.wall.id) continue
    const along =
      (transform.x - before.start.x) * before.tangent.x +
      (transform.y - before.start.y) * before.tangent.y +
      delta
    const normal =
      sideOf(before, transform) +
      ((after.wall.thickness - before.wall.thickness) / 2) * (host.side === 'front' ? 1 : -1)
    transform.x = quantize(after.start.x + along * after.tangent.x + normal * after.frontNormal.x)
    transform.y = quantize(after.start.y + along * after.tangent.y + normal * after.frontNormal.y)
    const previousAngle = transform.rotationDeg
    transform.rotationDeg = normalizeAngleDeg(previousAngle + rotation)
    syncSurfaceChildren(doc, item, transform.rotationDeg - previousAngle)
  }
}

// Detach hosted items when a solid wall becomes a virtual divider so converting
// it back to a wall cannot revive an old attachment.
function detachDividerHosts(doc: SceneDocument, wallId: string): void {
  for (const item of doc.items) {
    const { host } = item
    if (
      (host.type === 'wall' && host.wallId === wallId) ||
      (host.type === 'corner' && host.primaryWallId === wallId)
    )
      item.host = { type: 'none' }
  }
}

// Shared by the transient 2D/3D preview and the engine. Never mutate the published document.
export function previewWallEditResult(
  doc: SceneDocument,
  input: ModifyWallInput,
  selectedWallIds: readonly string[] = [input.wallId],
): WallEditPreview {
  const trackedIds = selectedWallIds.length > 0 ? [...selectedWallIds] : [input.wallId]
  const original = getWallGeometry(doc, input.wallId)
  if (!original) throw new Error(`未找到墙体 ${input.wallId}`)
  const next = structuredClone(doc)
  const geom = getWallGeometry(next, input.wallId)
  if (!geom) throw new Error('墙体缺少端点')
  const { start, end, wall, frontNormal, tangent } = geom
  if (input.corner) {
    const target = [start, end].find((c) => c.id === input.corner?.id)
    if (!target) throw new Error('角点不属于该墙体')
    target.x = quantize(input.corner.x)
    target.y = quantize(input.corner.y)
  } else if (input.shiftCm !== undefined) {
    for (const c of [start, end]) {
      c.x = quantize(c.x + input.shiftCm * frontNormal.x)
      c.y = quantize(c.y + input.shiftCm * frontNormal.y)
    }
  } else if (input.lengthCm !== undefined) {
    end.x = quantize(start.x + tangent.x * input.lengthCm)
    end.y = quantize(start.y + tangent.y * input.lengthCm)
  }

  if (input.kind !== undefined && input.kind !== wall.kind) {
    if (input.kind === 'divider') {
      if (next.openings.some((op) => op.wallId === wall.id)) {
        throw new Error('墙体上存在门窗，请先删除门窗后再转为虚拟分区线')
      }
      wall.kind = 'divider'
      wall.isStructural = false
      if (input.thickness === undefined) wall.thickness = 4
      detachDividerHosts(next, wall.id)
    } else {
      wall.kind = 'wall'
      if (input.thickness === undefined && wall.thickness < 8) wall.thickness = 14
    }
  }
  if (input.thickness !== undefined) wall.thickness = input.thickness
  if (input.height !== undefined) wall.height = input.height
  if (input.isStructural !== undefined) {
    wall.isStructural = wall.kind === 'divider' ? false : input.isStructural
  }
  if (input.frontColor !== undefined) wall.frontSurface.color = input.frontColor
  if (input.backColor !== undefined) wall.backSurface.color = input.backColor
  const moved = [start, end].filter(
    (c) => dist(c, c.id === start.id ? original.start : original.end) > EPSILON,
  )
  if (
    moved.length === 0 &&
    wall.kind === original.wall.kind &&
    wall.thickness === original.wall.thickness &&
    wall.height === original.wall.height
  ) {
    if (
      wall.isStructural === original.wall.isStructural &&
      wall.frontSurface.color === original.wall.frontSurface.color &&
      wall.backSurface.color === original.wall.backSurface.color
    )
      return { doc, wallIds: trackedIds }
    return { doc: next, wallIds: trackedIds }
  }

  joinMovedEnds(next, moved)
  const walls = next.floorplan.walls.map((w) => {
    const g = getWallGeometry(next, w.id)
    if (!g) throw new Error('墙体端点不能重合')
    return g
  })
  for (const g of walls) {
    if (g.wall !== wall && !moved.includes(g.start) && !moved.includes(g.end)) continue
    if (g.length < 10 - EPSILON) throw new Error('墙体长度至少需要 10 cm')
    const prior = getWallGeometry(doc, g.wall.id)
    if (prior && (moved.length || prior.wall.thickness !== g.wall.thickness)) {
      moveAttachments(next, prior, g)
    }
  }
  // A large pointer jump must not turn a room inside out or collapse it below the face threshold.
  for (const room of next.floorplan.rooms) {
    if (polygonSignedArea(getRoomPolygon(next, room)) <= 5000)
      throw new Error('移动后房间过小或翻转')
  }
  const reconciled = reconcileWallChangeWithMap(next, doc)
  return {
    doc: reconciled.doc,
    wallIds: mapWallIds(trackedIds, reconciled.wallMap, reconciled.doc),
  }
}

export function previewWallEdit(doc: SceneDocument, input: ModifyWallInput): SceneDocument {
  return previewWallEditResult(doc, input).doc
}

/**
 * Atomically previews edits across multiple selected walls (collinear translation/total length,
 * or shared height/thickness/structural/surface finishes), returning both the reconciled preview
 * document and the ordered wall IDs corresponding to the edited selection after any split/merge.
 */
export function previewWallGroupEditResult(
  doc: SceneDocument,
  input: ModifyWallGroupInput,
  selectedWallIds: readonly string[] = input.wallIds,
): WallEditPreview {
  const uniqueIds = Array.from(new Set(input.wallIds))
  const trackedIds = Array.from(new Set(selectedWallIds.length > 0 ? selectedWallIds : uniqueIds))
  if (uniqueIds.length === 0) throw new Error('请至少选择一段墙体')
  const firstId = uniqueIds[0]
  if (uniqueIds.length === 1 && firstId && !input.translation) {
    return previewWallEditResult(
      doc,
      {
        wallId: firstId,
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.lengthCm !== undefined ? { lengthCm: input.lengthCm } : {}),
        ...(input.shiftCm !== undefined ? { shiftCm: input.shiftCm } : {}),
        ...(input.thickness !== undefined ? { thickness: input.thickness } : {}),
        ...(input.height !== undefined ? { height: input.height } : {}),
        ...(input.isStructural !== undefined ? { isStructural: input.isStructural } : {}),
        ...(input.frontColor !== undefined ? { frontColor: input.frontColor } : {}),
        ...(input.backColor !== undefined ? { backColor: input.backColor } : {}),
      },
      trackedIds,
    )
  }

  const chain = getCollinearChainGeometry(doc, uniqueIds)
  if ((input.shiftCm !== undefined || input.lengthCm !== undefined) && !chain) {
    throw new Error('只有共线墙体支持整体平移或调总长')
  }

  const next = structuredClone(doc)
  const targetSet = new Set(uniqueIds)
  const targetWalls = next.floorplan.walls.filter((w) => targetSet.has(w.id))
  if (targetWalls.length !== uniqueIds.length) throw new Error('部分选中墙体不存在')

  const cornerMap = new Map(next.floorplan.corners.map((c) => [c.id, c]))
  const origCornerMap = new Map(doc.floorplan.corners.map((c) => [c.id, c]))
  const refNormal = chain?.frontNormal ?? getWallGeometry(doc, uniqueIds[0] ?? '')?.frontNormal

  const translation =
    input.translation ??
    (input.shiftCm !== undefined && chain
      ? { x: input.shiftCm * chain.frontNormal.x, y: input.shiftCm * chain.frontNormal.y }
      : undefined)
  if (translation) {
    const cornerIds = new Set<string>()
    for (const w of targetWalls) {
      cornerIds.add(w.startId)
      cornerIds.add(w.endId)
    }
    for (const cid of cornerIds) {
      const c = cornerMap.get(cid)
      if (!c) continue
      c.x = quantize(c.x + translation.x)
      c.y = quantize(c.y + translation.y)
    }
  } else if (input.lengthCm !== undefined && chain) {
    const endCorner = cornerMap.get(chain.end.id)
    if (!endCorner) throw new Error('墙体缺少端点')
    endCorner.x = quantize(chain.start.x + chain.tangent.x * input.lengthCm)
    endCorner.y = quantize(chain.start.y + chain.tangent.y * input.lengthCm)
  }

  let geometryChanged = false
  let styleChanged = false

  for (const w of targetWalls) {
    const orig = doc.floorplan.walls.find((ow) => ow.id === w.id)
    const origGeom = getWallGeometry(doc, w.id)
    const reversed =
      refNormal && origGeom
        ? origGeom.frontNormal.x * refNormal.x + origGeom.frontNormal.y * refNormal.y < 0
        : false
    if (input.kind !== undefined && w.kind !== input.kind) {
      if (input.kind === 'divider') {
        if (next.openings.some((op) => op.wallId === w.id)) {
          throw new Error('墙体上存在门窗，请先删除门窗后再转为虚拟分区线')
        }
        w.kind = 'divider'
        w.isStructural = false
        if (input.thickness === undefined) w.thickness = 4
        detachDividerHosts(next, w.id)
      } else {
        w.kind = 'wall'
        if (input.thickness === undefined && w.thickness < 8) w.thickness = 14
      }
      geometryChanged = true
    }
    if (input.thickness !== undefined && w.thickness !== input.thickness) {
      w.thickness = input.thickness
      geometryChanged = true
    }
    if (input.height !== undefined && w.height !== input.height) {
      w.height = input.height
      geometryChanged = true
    }
    if (input.isStructural !== undefined) {
      const nextStructural = w.kind === 'divider' ? false : input.isStructural
      if (w.isStructural !== nextStructural) {
        w.isStructural = nextStructural
        styleChanged = true
      }
    }
    if (input.frontColor !== undefined) {
      const side = reversed ? w.backSurface : w.frontSurface
      if (side.color !== input.frontColor) {
        side.color = input.frontColor
        styleChanged = true
      }
    }
    if (input.backColor !== undefined) {
      const side = reversed ? w.frontSurface : w.backSurface
      if (side.color !== input.backColor) {
        side.color = input.backColor
        styleChanged = true
      }
    }
    if (orig && (orig.thickness !== w.thickness || orig.height !== w.height)) {
      geometryChanged = true
    }
  }

  const moved = next.floorplan.corners.filter((c) => {
    const oc = origCornerMap.get(c.id)
    return oc ? dist(c, oc) > EPSILON : false
  })

  if (moved.length === 0 && !geometryChanged) {
    return { doc: styleChanged ? next : doc, wallIds: trackedIds }
  }

  joinMovedEnds(next, moved)

  const movedIds = new Set(moved.map((c) => c.id))
  const walls = next.floorplan.walls.map((w) => {
    const g = getWallGeometry(next, w.id)
    if (!g) throw new Error('墙体端点不能重合')
    return g
  })

  for (const g of walls) {
    if (!targetSet.has(g.wall.id) && !movedIds.has(g.start.id) && !movedIds.has(g.end.id)) continue
    if (g.length < 10 - EPSILON) throw new Error('墙体长度至少需要 10 cm')
    const prior = getWallGeometry(doc, g.wall.id)
    if (
      prior &&
      (movedIds.has(g.start.id) ||
        movedIds.has(g.end.id) ||
        prior.wall.thickness !== g.wall.thickness)
    ) {
      moveAttachments(next, prior, g)
    }
  }

  for (const room of next.floorplan.rooms) {
    if (polygonSignedArea(getRoomPolygon(next, room)) <= 5000)
      throw new Error('移动后房间过小或翻转')
  }
  const reconciled = reconcileWallChangeWithMap(next, doc)
  return {
    doc: reconciled.doc,
    wallIds: mapWallIds(trackedIds, reconciled.wallMap, reconciled.doc),
  }
}

export function previewWallGroupEdit(
  doc: SceneDocument,
  input: ModifyWallGroupInput,
): SceneDocument {
  return previewWallGroupEditResult(doc, input).doc
}
