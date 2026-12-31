import {
  type MoveSelectionInput,
  MoveSelectionInputSchema,
  type SceneDocument,
} from '@traceroom/schema'
import { resolveOpening } from '../../floorplan/openings.js'
import { getWallGeometry } from '../../floorplan/topology/queries.js'
import { previewWallGroupEditResult } from '../../floorplan/walls.js'
import { EPSILON, quantize } from '../../geometry/math.js'
import { editItemDraft } from './items.js'

export function previewSelectionMove(doc: SceneDocument, raw: MoveSelectionInput) {
  const { selectedWallIds, selectedItemIds, selectedOpeningIds, translation } =
    MoveSelectionInputSchema.parse(raw)
  const walls = new Set(selectedWallIds)
  const items = new Set(selectedItemIds)
  const openings = new Set(selectedOpeningIds)
  const moving = doc.items.filter((i) => items.has(i.id))
  const sliding = doc.openings.filter((op) => openings.has(op.id))
  if (moving.length !== items.size || sliding.length !== openings.size)
    throw new Error('部分所选对象已不存在')
  const locked = moving.find((i) => i.locked)
  if (locked) throw new Error(`「${locked.name}」已锁定，请先解锁或移出选择`)
  let delta = { x: quantize(translation.x), y: quantize(translation.y) }
  // An opening travels with its selected wall. Otherwise the whole
  // selection must slide along the same axis to preserve relative positions.
  const free = sliding.filter((op) => !walls.has(op.wallId))
  const first = free[0]
  if (first) {
    const geom = getWallGeometry(doc, first.wallId)
    if (!geom) throw new Error('门窗所在墙体不存在')
    const t = geom.tangent
    const along = quantize(t.x * delta.x + t.y * delta.y, 0.5)
    delta = { x: quantize(t.x * along), y: quantize(t.y * along) }
  }
  if (!delta.x && !delta.y) return { next: doc, delta, wallIds: [...selectedWallIds] }
  const wallEdit = walls.size
    ? previewWallGroupEditResult(doc, { wallIds: selectedWallIds, translation: delta })
    : null
  const next = wallEdit ? wallEdit.doc : structuredClone(doc)
  // Validate only after moving every opening, otherwise a long drag could
  // spuriously collide with another selected opening's previous position.
  const changed = free.map((op) => {
    const before = getWallGeometry(doc, op.wallId)
    const after = getWallGeometry(next, op.wallId)
    const draft = next.openings.find((o) => o.id === op.id)
    if (!before || !after || !draft || draft.wallId !== op.wallId)
      throw new Error('无法保持门窗归属')
    const x = before.start.x + before.tangent.x * op.offsetCm + delta.x - after.start.x
    const y = before.start.y + before.tangent.y * op.offsetCm + delta.y - after.start.y
    if (Math.abs(x * after.frontNormal.x + y * after.frontNormal.y) > 0.1 + EPSILON)
      throw new Error('门窗只能沿墙移动，请同时选中所在墙体')
    draft.offsetCm = quantize(x * after.tangent.x + y * after.tangent.y, 0.5)
    return draft
  })
  for (const op of changed) {
    const { error } = resolveOpening(next, op, false)
    if (error) throw new Error(error)
  }
  for (const item of moving) {
    const { host, transform } = item
    if (host.type === 'item' && items.has(host.itemId)) continue
    if (host.type === 'wall' && walls.has(host.wallId)) continue
    editItemDraft(next, { itemId: item.id, x: transform.x + delta.x, y: transform.y + delta.y })
  }
  return { next, delta, wallIds: wallEdit?.wallIds ?? [] }
}
