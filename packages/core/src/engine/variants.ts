import {
  type CreateVariantInput,
  CreateVariantInputSchema,
  type MergeVariantRoomInput,
  MergeVariantRoomInputSchema,
  type SceneDocument,
  type SceneItem,
  type SceneVariant,
  type SceneVariantRoomStyle,
  type SwitchVariantInput,
  SwitchVariantInputSchema,
  type ThemeId,
} from '@traceroom/schema'
import { exportSceneToSvg } from '../svg.js'
import { findRoomContainingPoint, isWallDivider } from '../topology.js'
import { validateLayout } from '../validator.js'
import { type CommandResult, nextShortId } from './command.js'

const DEFAULT_VARIANT_ID = 'v1'
const DEFAULT_VARIANT_NAME = '主方案'

export interface VariantSummary {
  id: string
  name: string
  theme: ThemeId
  isActive: boolean
  itemCount: number
  errorCount: number
  warningCount: number
  updatedAt: number
}

export interface VariantRoomComparison {
  roomId: string
  roomName: string
  leftItemCount: number
  rightItemCount: number
  onlyInLeft: string[]
  onlyInRight: string[]
  styleDiffers: boolean
  hasDifferences: boolean
}

export interface VariantComparisonSide {
  id: string
  name: string
  theme: ThemeId
  itemCount: number
  errorCount: number
  warningCount: number
  svg: string
}

export interface VariantComparison {
  left: VariantComparisonSide
  right: VariantComparisonSide
  themeDiffers: boolean
  rooms: VariantRoomComparison[]
}

function captureRoomStyles(doc: SceneDocument): SceneVariantRoomStyle[] {
  return doc.floorplan.rooms.map((r) => ({
    roomId: r.id,
    name: r.name,
    role: r.role,
    floorColor: r.floorColor,
    floorPattern: r.floorPattern,
  }))
}

function makeSnapshotFromLive(
  doc: SceneDocument,
  id: string,
  name: string,
  createdAt?: number,
): SceneVariant {
  const now = Date.now()
  return {
    id,
    name,
    theme: doc.meta.theme,
    roomStyles: captureRoomStyles(doc),
    items: structuredClone(doc.items),
    createdAt: createdAt ?? now,
    updatedAt: now,
  }
}

function ensureVariants(doc: SceneDocument): { variants: SceneVariant[]; activeId: string } {
  if (doc.variants && doc.variants.length > 0) {
    const activeId =
      doc.activeVariantId && doc.variants.some((v) => v.id === doc.activeVariantId)
        ? doc.activeVariantId
        : (doc.variants[0]?.id ?? DEFAULT_VARIANT_ID)
    const variants = doc.variants.map((v) =>
      v.id === activeId ? makeSnapshotFromLive(doc, v.id, v.name, v.createdAt) : structuredClone(v),
    )
    return { variants, activeId }
  }
  const primary = makeSnapshotFromLive(doc, DEFAULT_VARIANT_ID, DEFAULT_VARIANT_NAME)
  return { variants: [primary], activeId: primary.id }
}

function reconcileVariantItemsForFloorplan(
  doc: SceneDocument,
  rawItems: readonly SceneItem[],
): SceneItem[] {
  const wallIds = new Set(doc.floorplan.walls.filter((w) => !isWallDivider(w)).map((w) => w.id))
  const roomIds = new Set(doc.floorplan.rooms.map((r) => r.id))
  const cloned = structuredClone(rawItems) as SceneItem[]
  const presentIds = new Set(cloned.map((i) => i.id))

  // Remove orphaned surface children whose parent item no longer exists in this variant.
  const validItems = cloned.filter(
    (item) => !(item.host.type === 'item' && !presentIds.has(item.host.itemId)),
  )

  for (const item of validItems) {
    if (item.host.type === 'wall' && !wallIds.has(item.host.wallId)) {
      item.host = { type: 'none' }
    } else if (item.host.type === 'corner' && !wallIds.has(item.host.primaryWallId)) {
      item.host = { type: 'none' }
    }
    if (!item.roomId || !roomIds.has(item.roomId)) {
      item.roomId = findRoomContainingPoint(doc, item.transform)?.id
    }
  }
  return validItems
}

function applyVariantToDocument(doc: SceneDocument, variant: SceneVariant): SceneDocument {
  const next = structuredClone(doc)
  next.meta.theme = variant.theme
  const styleByRoom = new Map(variant.roomStyles.map((s) => [s.roomId, s]))
  for (const room of next.floorplan.rooms) {
    const style = styleByRoom.get(room.id)
    if (!style) continue
    room.name = style.name
    room.role = style.role
    room.floorColor = style.floorColor
    room.floorPattern = style.floorPattern
  }
  next.items = reconcileVariantItemsForFloorplan(next, variant.items)
  return next
}

/**
 * Keeps the active variant record synchronized with the live document whenever variants exist.
 * Leaves documents without explicit variants untouched so existing snapshots stay byte-identical.
 */
export function syncActiveVariant(doc: SceneDocument): void {
  if (!doc.variants || doc.variants.length === 0) return
  const activeId =
    doc.activeVariantId && doc.variants.some((v) => v.id === doc.activeVariantId)
      ? doc.activeVariantId
      : (doc.variants[0]?.id ?? DEFAULT_VARIANT_ID)
  doc.activeVariantId = activeId
  const idx = doc.variants.findIndex((v) => v.id === activeId)
  if (idx < 0) return
  const prev = doc.variants[idx]
  if (!prev) return
  doc.variants[idx] = makeSnapshotFromLive(doc, prev.id, prev.name, prev.createdAt)
}

export function buildVariantDocument(doc: SceneDocument, variantId: string): SceneDocument | null {
  const { variants, activeId } = ensureVariants(doc)
  const target = variants.find((v) => v.id === variantId)
  if (!target) return null
  if (target.id === activeId) return structuredClone(doc)
  const built = applyVariantToDocument(doc, target)
  built.activeVariantId = target.id
  built.variants = variants
  return built
}

export function listVariants(doc: SceneDocument): VariantSummary[] {
  const { variants, activeId } = ensureVariants(doc)
  return variants.map((v) => {
    const vDoc = v.id === activeId ? doc : applyVariantToDocument(doc, v)
    const issues = validateLayout(vDoc)
    return {
      id: v.id,
      name: v.name,
      theme: v.theme,
      isActive: v.id === activeId,
      itemCount: vDoc.items.length,
      errorCount: issues.filter((i) => i.severity === 'error').length,
      warningCount: issues.filter((i) => i.severity === 'warning').length,
      updatedAt: v.updatedAt,
    }
  })
}

export function createVariant(
  doc: SceneDocument,
  rawInput: CreateVariantInput,
): CommandResult<SceneVariant> {
  const input = CreateVariantInputSchema.parse(rawInput)
  const name = input.name.trim()
  if (!name) throw new Error('方案分支名称不能为空')

  const { variants, activeId } = ensureVariants(doc)
  const baseId = input.baseVariantId ?? activeId
  const base = variants.find((v) => v.id === baseId)
  if (!base) throw new Error(`未找到基准分支 ${baseId}`)

  const id = nextShortId(
    'v',
    variants.map((v) => v.id),
  )
  const now = Date.now()
  const created: SceneVariant = {
    id,
    name,
    theme: base.theme,
    roomStyles: structuredClone(base.roomStyles),
    items: input.clearItems ? [] : structuredClone(base.items),
    createdAt: now,
    updatedAt: now,
  }
  const nextVariants = [...variants, created]
  const next = applyVariantToDocument(doc, created)
  next.activeVariantId = created.id
  next.variants = nextVariants
  return {
    next,
    label: `新建方案分支「${name}」`,
    value: structuredClone(created),
  }
}

export function switchVariant(
  doc: SceneDocument,
  rawInput: SwitchVariantInput,
): CommandResult<SceneVariant> {
  const input = SwitchVariantInputSchema.parse(rawInput)
  const { variants, activeId } = ensureVariants(doc)
  const target = variants.find((v) => v.id === input.variantId)
  if (!target) throw new Error(`未找到方案分支 ${input.variantId}`)
  if (target.id === activeId) {
    return { value: structuredClone(target) }
  }
  const next = applyVariantToDocument(doc, target)
  next.activeVariantId = target.id
  next.variants = variants
  syncActiveVariant(next)
  return {
    next,
    label: `切换至方案分支「${target.name}」`,
    value: structuredClone(target),
  }
}

export function renameVariant(
  doc: SceneDocument,
  variantId: string,
  name: string,
): CommandResult<SceneVariant> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('方案分支名称不能为空')
  const { variants, activeId } = ensureVariants(doc)
  const target = variants.find((v) => v.id === variantId)
  if (!target) throw new Error(`未找到方案分支 ${variantId}`)
  if (target.name === trimmed && doc.variants && doc.variants.length > 0) {
    return { value: structuredClone(target) }
  }
  const next = structuredClone(doc)
  next.activeVariantId = activeId
  next.variants = variants.map((v) =>
    v.id === variantId ? { ...v, name: trimmed, updatedAt: Date.now() } : v,
  )
  const updated = next.variants.find((v) => v.id === variantId)
  if (!updated) throw new Error(`未找到方案分支 ${variantId}`)
  return {
    next,
    label: `重命名方案分支为「${trimmed}」`,
    value: structuredClone(updated),
  }
}

export function deleteVariant(doc: SceneDocument, variantId: string): CommandResult<boolean> {
  const { variants, activeId } = ensureVariants(doc)
  if (variants.length <= 1) {
    throw new Error('至少需要保留一个方案分支')
  }
  const target = variants.find((v) => v.id === variantId)
  if (!target) return { value: false }
  const remaining = variants.filter((v) => v.id !== variantId)
  const nextActive =
    variantId === activeId
      ? (remaining[0] ?? variants[0])
      : remaining.find((v) => v.id === activeId)
  if (!nextActive) return { value: false }

  const next =
    variantId === activeId ? applyVariantToDocument(doc, nextActive) : structuredClone(doc)
  next.activeVariantId = nextActive.id
  next.variants = remaining
  syncActiveVariant(next)
  return {
    next,
    label: `删除方案分支「${target.name}」`,
    value: true,
  }
}

function collectRoomItemIds(items: readonly SceneItem[], roomId: string): Set<string> {
  const direct = new Set(items.filter((i) => i.roomId === roomId).map((i) => i.id))
  let expanded = true
  while (expanded) {
    expanded = false
    for (const item of items) {
      if (!direct.has(item.id) && item.host.type === 'item' && direct.has(item.host.itemId)) {
        direct.add(item.id)
        expanded = true
      }
    }
  }
  return direct
}

export function mergeVariantRoom(
  doc: SceneDocument,
  rawInput: MergeVariantRoomInput,
): CommandResult<{ mergedItemCount: number; roomName: string }> {
  const input = MergeVariantRoomInputSchema.parse(rawInput)
  const { variants, activeId } = ensureVariants(doc)
  const source = variants.find((v) => v.id === input.sourceVariantId)
  if (!source) throw new Error(`未找到来源方案分支 ${input.sourceVariantId}`)
  if (source.id === activeId) throw new Error('不能将当前分支合并到自身')

  const room = doc.floorplan.rooms.find((r) => r.id === input.roomId)
  if (!room) throw new Error(`未找到房间 ${input.roomId}`)

  const next = structuredClone(doc)
  next.activeVariantId = activeId
  next.variants = variants

  // 1. Remove current branch items belonging to target room (including their surface children)
  const currentRoomItemIds = collectRoomItemIds(next.items, room.id)
  const keptItems = next.items.filter((i) => !currentRoomItemIds.has(i.id))

  // 2. Collect reconciled items from source branch for target room and remap colliding short IDs
  const sourceItemsAll = reconcileVariantItemsForFloorplan(next, source.items)
  const sourceRoomItemIds = collectRoomItemIds(sourceItemsAll, room.id)
  const incomingRaw = sourceItemsAll.filter((i) => sourceRoomItemIds.has(i.id))

  const usedIds = keptItems.map((i) => i.id)
  const usedSet = new Set(usedIds)
  const idMap = new Map<string, string>()

  for (const item of incomingRaw) {
    if (usedSet.has(item.id)) {
      const freshId = nextShortId('it', usedIds)
      usedIds.push(freshId)
      usedSet.add(freshId)
      idMap.set(item.id, freshId)
    } else {
      usedIds.push(item.id)
      usedSet.add(item.id)
      idMap.set(item.id, item.id)
    }
  }

  const incoming: SceneItem[] = incomingRaw.map((item) => {
    const mappedId = idMap.get(item.id) ?? item.id
    const mappedHost: SceneItem['host'] =
      item.host.type === 'item'
        ? { ...item.host, itemId: idMap.get(item.host.itemId) ?? item.host.itemId }
        : item.host
    return {
      ...item,
      id: mappedId,
      roomId: room.id,
      host: mappedHost,
    }
  })

  next.items = [...keptItems, ...incoming]

  // 3. Optionally merge room style (name, role, floor color & pattern)
  if (input.includeRoomStyle) {
    const sourceStyle = source.roomStyles.find((s) => s.roomId === room.id)
    const targetRoom = next.floorplan.rooms.find((r) => r.id === room.id)
    if (sourceStyle && targetRoom) {
      targetRoom.name = sourceStyle.name
      targetRoom.role = sourceStyle.role
      targetRoom.floorColor = sourceStyle.floorColor
      targetRoom.floorPattern = sourceStyle.floorPattern
    }
  }

  syncActiveVariant(next)
  const finalRoomName = next.floorplan.rooms.find((r) => r.id === room.id)?.name ?? room.name
  return {
    next,
    label: `合并「${source.name}」的「${finalRoomName}」布局`,
    value: { mergedItemCount: incoming.length, roomName: finalRoomName },
  }
}

function summarizeSide(doc: SceneDocument, variant: SceneVariant): VariantComparisonSide {
  const issues = validateLayout(doc)
  return {
    id: variant.id,
    name: variant.name,
    theme: doc.meta.theme,
    itemCount: doc.items.length,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
    svg: exportSceneToSvg(doc, { preset: 'compact' }),
  }
}

function countByLabel(items: readonly SceneItem[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const item of items) {
    counts.set(item.name, (counts.get(item.name) ?? 0) + 1)
  }
  return counts
}

function formatNameDeltas(a: Map<string, number>, b: Map<string, number>): string[] {
  const out: string[] = []
  for (const [name, count] of a) {
    const diff = count - (b.get(name) ?? 0)
    if (diff > 0) out.push(diff > 1 ? `${name} ×${diff}` : name)
  }
  return out
}

export function compareVariants(
  doc: SceneDocument,
  leftVariantId: string,
  rightVariantId: string,
): VariantComparison {
  const { variants } = ensureVariants(doc)
  const leftVar = variants.find((v) => v.id === leftVariantId)
  const rightVar = variants.find((v) => v.id === rightVariantId)
  if (!leftVar || !rightVar) {
    throw new Error('未找到需要对比的方案分支')
  }
  const leftDoc = buildVariantDocument(doc, leftVar.id)
  const rightDoc = buildVariantDocument(doc, rightVar.id)
  if (!leftDoc || !rightDoc) {
    throw new Error('无法构建方案分支预览')
  }

  const rooms: VariantRoomComparison[] = doc.floorplan.rooms.map((room) => {
    const leftItems = leftDoc.items.filter((i) => i.roomId === room.id)
    const rightItems = rightDoc.items.filter((i) => i.roomId === room.id)
    const leftCounts = countByLabel(leftItems)
    const rightCounts = countByLabel(rightItems)
    const onlyInLeft = formatNameDeltas(leftCounts, rightCounts)
    const onlyInRight = formatNameDeltas(rightCounts, leftCounts)

    const leftRoom = leftDoc.floorplan.rooms.find((r) => r.id === room.id)
    const rightRoom = rightDoc.floorplan.rooms.find((r) => r.id === room.id)
    const styleDiffers = Boolean(
      leftRoom &&
        rightRoom &&
        (leftRoom.name !== rightRoom.name ||
          leftRoom.role !== rightRoom.role ||
          leftRoom.floorColor !== rightRoom.floorColor ||
          leftRoom.floorPattern !== rightRoom.floorPattern),
    )

    const normalizeItems = (list: readonly SceneItem[]) =>
      list
        .map((i) => ({
          catalogId: i.catalogId,
          name: i.name,
          transform: i.transform,
          dimensions: i.dimensions,
          colors: i.colors,
        }))
        .sort((x, y) =>
          `${x.catalogId}:${x.transform.x}:${x.transform.y}`.localeCompare(
            `${y.catalogId}:${y.transform.x}:${y.transform.y}`,
          ),
        )

    const itemsDiffer =
      onlyInLeft.length > 0 ||
      onlyInRight.length > 0 ||
      JSON.stringify(normalizeItems(leftItems)) !== JSON.stringify(normalizeItems(rightItems))

    return {
      roomId: room.id,
      roomName: leftRoom?.name ?? room.name,
      leftItemCount: leftItems.length,
      rightItemCount: rightItems.length,
      onlyInLeft,
      onlyInRight,
      styleDiffers,
      hasDifferences: itemsDiffer || styleDiffers,
    }
  })

  return {
    left: summarizeSide(leftDoc, leftVar),
    right: summarizeSide(rightDoc, rightVar),
    themeDiffers: leftDoc.meta.theme !== rightDoc.meta.theme,
    rooms,
  }
}
