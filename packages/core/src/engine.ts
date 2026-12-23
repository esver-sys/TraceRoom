import { clampDimensions, getCatalogItem, listCatalogItems } from '@traceroom/catalog'
import {
  type AddOpeningInput,
  AddOpeningInputSchema,
  type BomSummary,
  type ColorSlots,
  type CreateRectRoomInput,
  CreateRectRoomInputSchema,
  type ModifyItemInput,
  ModifyItemInputSchema,
  type Opening,
  type PlaceAgainstWallInput,
  PlaceAgainstWallInputSchema,
  type PlaceAtPositionInput,
  PlaceAtPositionInputSchema,
  type PlaceRelativeToInput,
  PlaceRelativeToInputSchema,
  SCHEMA_VERSION,
  type SceneDigest,
  type SceneDocument,
  SceneDocumentSchema,
  type SceneItem,
  type ThemeId,
  type UpdateRoomStyleInput,
  UpdateRoomStyleInputSchema,
  type ValidationIssue,
} from '@traceroom/schema'
import { buildBomSummary, buildSceneDigest } from './digest.js'
import {
  dist,
  frontVectorToRotationDeg,
  localToWorld2D,
  normalizeAngleDeg,
  quantize,
} from './math.js'
import { exportSceneToSvg } from './svg.js'
import {
  detectRoomsAndReconcile,
  findRoomContainingPoint,
  getRoomWalls,
  getWallGeometry,
  getWallRoomSide,
} from './topology.js'
import { validateLayout } from './validator.js'

export interface HistoryEntry {
  label: string
  before: SceneDocument
  after: SceneDocument
  timestamp: number
}

export interface BatchDiff {
  label: string
  addedItemIds: string[]
  modifiedItemIds: string[]
  removedItemIds: string[]
}

export type EngineListener = (doc: SceneDocument, revision: number, lastLabel?: string) => void

function mergeColors(
  base: ColorSlots,
  patch?: {
    primary?: string | undefined
    secondary?: string | undefined
    accent?: string | undefined
    frame?: string | undefined
  },
): ColorSlots {
  if (!patch) return { ...base }
  const next: ColorSlots = {
    ...base,
    primary: patch.primary ?? base.primary,
  }
  if (patch.secondary !== undefined) next.secondary = patch.secondary
  if (patch.accent !== undefined) next.accent = patch.accent
  if (patch.frame !== undefined) next.frame = patch.frame
  return next
}

function cloneDoc(doc: SceneDocument): SceneDocument {
  return structuredClone(doc)
}

function nextShortId(prefix: string, existingIds: readonly string[]): string {
  const used = new Set(existingIds)
  let n = 1
  while (used.has(`${prefix}${n}`)) n++
  return `${prefix}${n}`
}

export class TraceRoomEngine {
  private doc: SceneDocument
  private revision = 1
  private undoStack: HistoryEntry[] = []
  private redoStack: HistoryEntry[] = []
  private listeners = new Set<EngineListener>()
  private batchDepth = 0
  private batchBefore: SceneDocument | null = null
  private batchLabel = ''

  constructor(initialDoc?: SceneDocument) {
    this.doc = initialDoc
      ? detectRoomsAndReconcile(SceneDocumentSchema.parse(initialDoc))
      : createEmptyDocument()
  }

  public getDocument(): SceneDocument {
    return cloneDoc(this.doc)
  }

  public getRevision(): number {
    return this.revision
  }

  public subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(label?: string): void {
    const snap = this.getDocument()
    for (const listener of this.listeners) {
      listener(snap, this.revision, label)
    }
  }

  private commit(nextDoc: SceneDocument, label: string): void {
    const before = this.doc
    this.doc = nextDoc
    this.revision++

    if (this.batchDepth === 0) {
      this.undoStack.push({
        label,
        before: cloneDoc(before),
        after: cloneDoc(nextDoc),
        timestamp: Date.now(),
      })
      if (this.undoStack.length > 100) this.undoStack.shift()
      this.redoStack = []
      this.emit(label)
    }
  }

  /**
   * Executes multiple commands as a single atomic Undo/Redo transaction and returns item diff.
   */
  public runBatch(label: string, fn: (engine: TraceRoomEngine) => void): BatchDiff {
    const isOuter = this.batchDepth === 0
    const snapshotBefore = cloneDoc(this.doc)
    if (isOuter) {
      this.batchBefore = snapshotBefore
      this.batchLabel = label
    }
    this.batchDepth++
    try {
      fn(this)
    } catch (err) {
      if (isOuter && this.batchBefore) {
        this.doc = this.batchBefore
      }
      throw err
    } finally {
      this.batchDepth--
    }

    const diff = computeItemDiff(snapshotBefore, this.doc, label)
    if (isOuter && this.batchBefore) {
      this.undoStack.push({
        label: this.batchLabel,
        before: this.batchBefore,
        after: cloneDoc(this.doc),
        timestamp: Date.now(),
      })
      if (this.undoStack.length > 100) this.undoStack.shift()
      this.redoStack = []
      this.batchBefore = null
      this.emit(label)
    }
    return diff
  }

  public loadDocument(raw: unknown, label = '加载方案'): SceneDocument {
    const parsed = detectRoomsAndReconcile(SceneDocumentSchema.parse(raw))
    this.commit(parsed, label)
    return this.getDocument()
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0
  }

  public getHistoryMeta(): {
    undoLabel?: string | undefined
    redoLabel?: string | undefined
    count: number
  } {
    const lastUndo = this.undoStack[this.undoStack.length - 1]
    const lastRedo = this.redoStack[this.redoStack.length - 1]
    return {
      undoLabel: lastUndo?.label,
      redoLabel: lastRedo?.label,
      count: this.undoStack.length,
    }
  }

  public undo(): boolean {
    const entry = this.undoStack.pop()
    if (!entry) return false
    this.redoStack.push(entry)
    this.doc = cloneDoc(entry.before)
    this.revision++
    this.emit(`撤销：${entry.label}`)
    return true
  }

  public redo(): boolean {
    const entry = this.redoStack.pop()
    if (!entry) return false
    this.undoStack.push(entry)
    this.doc = cloneDoc(entry.after)
    this.revision++
    this.emit(`重做：${entry.label}`)
    return true
  }

  // --- Floorplan operations ---

  public createRectRoom(rawInput: CreateRectRoomInput): { roomId: string } {
    const input = CreateRectRoomInputSchema.parse(rawInput)
    const next = cloneDoc(this.doc)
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

    const reconciled = detectRoomsAndReconcile(next)
    const center = { x: input.x + input.widthCm / 2, y: input.y + input.depthCm / 2 }
    const targetRoom = findRoomContainingPoint(reconciled, center)
    if (targetRoom) {
      targetRoom.name = input.name
      targetRoom.role = input.role
      if (input.floorColor) targetRoom.floorColor = input.floorColor
      if (input.floorPattern) targetRoom.floorPattern = input.floorPattern
    }

    this.commit(reconciled, `创建房间「${input.name}」`)
    return { roomId: targetRoom?.id ?? reconciled.floorplan.rooms[0]?.id ?? 'r1' }
  }

  public addWall(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    options?: { thickness?: number; isStructural?: boolean },
  ): { wallId: string } {
    const p1 = { x: quantize(x1, 0.5), y: quantize(y1, 0.5) }
    const p2 = { x: quantize(x2, 0.5), y: quantize(y2, 0.5) }
    if (dist(p1, p2) < 10) {
      throw new Error('墙体长度至少需要 10cm')
    }
    const next = cloneDoc(this.doc)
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
    const reconciled = detectRoomsAndReconcile(next)
    this.commit(reconciled, '绘制墙体')
    return { wallId }
  }

  public removeWall(wallId: string): boolean {
    const next = cloneDoc(this.doc)
    const idx = next.floorplan.walls.findIndex((w) => w.id === wallId)
    if (idx === -1) return false
    next.floorplan.walls.splice(idx, 1)
    next.openings = next.openings.filter((o) => o.wallId !== wallId)
    // Remove orphaned corners
    const usedCorners = new Set<string>()
    for (const w of next.floorplan.walls) {
      usedCorners.add(w.startId)
      usedCorners.add(w.endId)
    }
    next.floorplan.corners = next.floorplan.corners.filter((c) => usedCorners.has(c.id))
    const reconciled = detectRoomsAndReconcile(next)
    this.commit(reconciled, '删除墙体')
    return true
  }

  public addOpening(rawInput: AddOpeningInput): Opening {
    const input = AddOpeningInputSchema.parse(rawInput)
    const geom = getWallGeometry(this.doc, input.wallId)
    if (!geom) throw new Error(`未找到墙体 ${input.wallId}`)
    const def = getCatalogItem(input.catalogId)
    if (!def) throw new Error(`未找到门窗原型 ${input.catalogId}`)

    const width = input.width ?? def.defaultDimensions.width
    const height = input.height ?? def.defaultDimensions.height
    const sillHeight =
      input.sillHeight ?? (def.placementType === 'in_wall_floor' ? 0 : (def.defaultElevation ?? 90))
    const minOffset = geom.wall.thickness / 2 + width / 2
    const maxOffset = geom.length - geom.wall.thickness / 2 - width / 2
    if (maxOffset < minOffset) {
      throw new Error(`墙体 ${input.wallId} 净长不足以容纳宽 ${width}cm 的 ${def.name}`)
    }
    const clampedOffset = quantize(Math.max(minOffset, Math.min(maxOffset, input.offsetCm)), 0.5)

    const next = cloneDoc(this.doc)
    const opening: Opening = {
      id: nextShortId(
        'op',
        next.openings.map((o) => o.id),
      ),
      catalogId: input.catalogId,
      placementType: def.placementType === 'in_wall_floor' ? 'in_wall_floor' : 'in_wall',
      wallId: input.wallId,
      offsetCm: clampedOffset,
      width,
      height,
      sillHeight,
      swing:
        input.catalogId === 'door_single'
          ? (input.swing ?? { side: 'front', hinge: 'start' })
          : undefined,
    }
    next.openings.push(opening)
    this.commit(next, `添加${def.name}`)
    return opening
  }

  public removeOpening(openingId: string): boolean {
    const next = cloneDoc(this.doc)
    const before = next.openings.length
    next.openings = next.openings.filter((o) => o.id !== openingId)
    if (next.openings.length === before) return false
    this.commit(next, '移除门窗')
    return true
  }

  public updateRoomStyle(rawInput: UpdateRoomStyleInput): boolean {
    const input = UpdateRoomStyleInputSchema.parse(rawInput)
    const next = cloneDoc(this.doc)
    const room = next.floorplan.rooms.find((r) => r.id === input.roomId)
    if (!room) return false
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
    this.commit(next, `更新房间「${room.name}」样式`)
    return true
  }

  public setTheme(theme: ThemeId): void {
    if (this.doc.meta.theme === theme) return
    const next = cloneDoc(this.doc)
    next.meta.theme = theme
    this.commit(next, `切换主题为 ${theme}`)
  }

  public setSunSettings(sunTime: number, showSunPatch: boolean): void {
    const next = cloneDoc(this.doc)
    next.meta.sunTime = Math.max(6, Math.min(19, quantize(sunTime, 0.25)))
    next.meta.showSunPatch = showSunPatch
    this.doc = next
    this.revision++
    this.emit('调整日光投影')
  }

  public setTitle(title: string): void {
    const trimmed = title.trim()
    if (!trimmed) return
    const next = cloneDoc(this.doc)
    next.meta.title = trimmed
    this.commit(next, '重命名方案')
  }

  // --- Semantic Item Placement ---

  public placeAgainstWall(rawInput: PlaceAgainstWallInput): SceneItem {
    const input = PlaceAgainstWallInputSchema.parse(rawInput)
    const def = getCatalogItem(input.catalogId)
    if (!def) throw new Error(`未找到家具原型 ${input.catalogId}`)
    const sideInfo = getWallRoomSide(this.doc, input.wallId, input.roomId)
    if (!sideInfo) throw new Error(`未找到房间 ${input.roomId} 的墙体 ${input.wallId}`)

    const dims = clampDimensions(def, input.dimensions)
    const { geom, inwardNormal, side } = sideInfo
    const wallMargin = geom.wall.thickness / 2 + 2

    let alongCm: number
    if (input.align === 'start') {
      alongCm = wallMargin + dims.width / 2 + input.offsetCm
    } else if (input.align === 'end') {
      alongCm = geom.length - wallMargin - dims.width / 2 - input.offsetCm
    } else {
      alongCm = geom.length / 2 + input.offsetCm
    }

    const pushOut = geom.wall.thickness / 2 + dims.depth / 2 + 0.5
    const x = quantize(geom.start.x + geom.tangent.x * alongCm + inwardNormal.x * pushOut, 0.1)
    const y = quantize(geom.start.y + geom.tangent.y * alongCm + inwardNormal.y * pushOut, 0.1)
    const z = def.placementType === 'wall_mounted' ? (def.defaultElevation ?? 120) : 0
    const rotationDeg = frontVectorToRotationDeg(inwardNormal.x, inwardNormal.y)

    const next = cloneDoc(this.doc)
    const item: SceneItem = {
      id: nextShortId(
        'it',
        next.items.map((i) => i.id),
      ),
      catalogId: def.id,
      name: input.name ?? def.name,
      placementType: def.placementType,
      roomId: input.roomId,
      host: { type: 'wall', wallId: input.wallId, side },
      transform: { x, y, z, rotationDeg },
      dimensions: dims,
      colors: mergeColors(def.defaultColors, input.colors),
      locked: false,
    }
    next.items.push(item)
    this.commit(next, `靠墙摆放「${item.name}」`)
    return item
  }

  public placeRelativeTo(rawInput: PlaceRelativeToInput): SceneItem {
    const input = PlaceRelativeToInputSchema.parse(rawInput)
    const def = getCatalogItem(input.catalogId)
    if (!def) throw new Error(`未找到家具原型 ${input.catalogId}`)
    const target = this.doc.items.find((i) => i.id === input.targetItemId)
    if (!target) throw new Error(`未找到参照物品 ${input.targetItemId}`)

    const dims = clampDimensions(def, input.dimensions)
    const targetCenter = { x: target.transform.x, y: target.transform.y }
    let localX = 0
    let localY = 0
    let z = def.defaultElevation ?? 0
    let rotationDeg = target.transform.rotationDeg
    let host: SceneItem['host'] = { type: 'none' }

    const alignOffsetX =
      input.align === 'start'
        ? -(target.dimensions.width - dims.width) / 2
        : input.align === 'end'
          ? (target.dimensions.width - dims.width) / 2
          : 0

    switch (input.relation) {
      case 'in_front_of':
        localX = alignOffsetX
        localY = target.dimensions.depth / 2 + input.gapCm + dims.depth / 2
        z = 0
        break
      case 'facing':
        localX = alignOffsetX
        localY = target.dimensions.depth / 2 + input.gapCm + dims.depth / 2
        rotationDeg = normalizeAngleDeg(target.transform.rotationDeg + 180)
        z = 0
        break
      case 'behind':
        localX = alignOffsetX
        localY = -(target.dimensions.depth / 2 + input.gapCm + dims.depth / 2)
        z = 0
        break
      case 'left_of':
        localX = -(target.dimensions.width / 2 + input.gapCm + dims.width / 2)
        localY = -(target.dimensions.depth - dims.depth) / 2
        z = 0
        break
      case 'right_of':
        localX = target.dimensions.width / 2 + input.gapCm + dims.width / 2
        localY = -(target.dimensions.depth - dims.depth) / 2
        z = 0
        break
      case 'on_top_of':
        localX = alignOffsetX
        localY = 0
        z = quantize(target.transform.z + target.dimensions.height, 0.1)
        host = { type: 'item', itemId: target.id, localX, localY }
        break
    }

    const pos = localToWorld2D(targetCenter, target.transform.rotationDeg, localX, localY)
    const room = findRoomContainingPoint(this.doc, pos)

    const next = cloneDoc(this.doc)
    const item: SceneItem = {
      id: nextShortId(
        'it',
        next.items.map((i) => i.id),
      ),
      catalogId: def.id,
      name: input.name ?? def.name,
      placementType: input.relation === 'on_top_of' ? 'surface' : def.placementType,
      roomId: room?.id ?? target.roomId,
      host,
      transform: {
        x: quantize(pos.x, 0.1),
        y: quantize(pos.y, 0.1),
        z,
        rotationDeg: normalizeAngleDeg(rotationDeg),
      },
      dimensions: dims,
      colors: mergeColors(def.defaultColors, input.colors),
      locked: false,
    }
    next.items.push(item)
    this.commit(next, `摆放「${item.name}」`)
    return item
  }

  public placeAtPosition(rawInput: PlaceAtPositionInput): SceneItem {
    const input = PlaceAtPositionInputSchema.parse(rawInput)
    const def = getCatalogItem(input.catalogId)
    if (!def) throw new Error(`未找到家具原型 ${input.catalogId}`)
    const dims = clampDimensions(def, input.dimensions)
    const pos = { x: quantize(input.x, 0.1), y: quantize(input.y, 0.1) }
    const room = input.roomId
      ? this.doc.floorplan.rooms.find((r) => r.id === input.roomId)
      : findRoomContainingPoint(this.doc, pos)

    const next = cloneDoc(this.doc)
    const item: SceneItem = {
      id: nextShortId(
        'it',
        next.items.map((i) => i.id),
      ),
      catalogId: def.id,
      name: input.name ?? def.name,
      placementType: def.placementType,
      roomId: room?.id,
      host: { type: 'none' },
      transform: {
        x: pos.x,
        y: pos.y,
        z: input.z ?? def.defaultElevation ?? 0,
        rotationDeg: normalizeAngleDeg(input.rotationDeg),
      },
      dimensions: dims,
      colors: mergeColors(def.defaultColors, input.colors),
      locked: false,
    }
    next.items.push(item)
    this.commit(next, `放置「${item.name}」`)
    return item
  }

  public modifyItem(rawInput: ModifyItemInput): SceneItem {
    const input = ModifyItemInputSchema.parse(rawInput)
    const next = cloneDoc(this.doc)
    const item = next.items.find((i) => i.id === input.itemId)
    if (!item) throw new Error(`未找到物品 ${input.itemId}`)
    if (item.locked && input.locked !== false) {
      throw new Error(`物品「${item.name}」已锁定`)
    }

    const def = getCatalogItem(item.catalogId)
    if (input.x !== undefined) item.transform.x = quantize(input.x, 0.1)
    if (input.y !== undefined) item.transform.y = quantize(input.y, 0.1)
    if (input.z !== undefined) item.transform.z = quantize(input.z, 0.1)
    if (input.rotationDeg !== undefined) {
      item.transform.rotationDeg = normalizeAngleDeg(input.rotationDeg)
    }
    if (input.dimensions && def) {
      item.dimensions = clampDimensions(def, {
        width: input.dimensions.width ?? item.dimensions.width,
        depth: input.dimensions.depth ?? item.dimensions.depth,
        height: input.dimensions.height ?? item.dimensions.height,
      })
    } else if (input.dimensions) {
      item.dimensions = {
        width: input.dimensions.width ?? item.dimensions.width,
        depth: input.dimensions.depth ?? item.dimensions.depth,
        height: input.dimensions.height ?? item.dimensions.height,
      }
    }
    if (input.colors) {
      item.colors = mergeColors(item.colors, input.colors)
    }
    if (input.name !== undefined) item.name = input.name
    if (input.locked !== undefined) item.locked = input.locked

    // Update room membership if moved
    if (input.x !== undefined || input.y !== undefined) {
      const r = findRoomContainingPoint(next, { x: item.transform.x, y: item.transform.y })
      if (r) item.roomId = r.id
    }

    // Propagate transform & top elevation to any attached surface child items
    for (const child of next.items) {
      if (child.host.type === 'item' && child.host.itemId === item.id) {
        const childPos = localToWorld2D(
          { x: item.transform.x, y: item.transform.y },
          item.transform.rotationDeg,
          child.host.localX,
          child.host.localY,
        )
        child.transform.x = quantize(childPos.x, 0.1)
        child.transform.y = quantize(childPos.y, 0.1)
        child.transform.z = quantize(item.transform.z + item.dimensions.height, 0.1)
        child.transform.rotationDeg = item.transform.rotationDeg
        child.roomId = item.roomId
      }
    }

    this.commit(next, `调整「${item.name}」`)
    return item
  }

  public removeItem(itemId: string): boolean {
    const next = cloneDoc(this.doc)
    const target = next.items.find((i) => i.id === itemId)
    if (!target) return false
    // Also remove surface children hosted directly on this item
    next.items = next.items.filter(
      (i) => i.id !== itemId && !(i.host.type === 'item' && i.host.itemId === itemId),
    )
    this.commit(next, `删除「${target.name}」`)
    return true
  }

  // --- Read / Inspection / Export ---

  public validate(roomId?: string): ValidationIssue[] {
    return validateLayout(this.doc, roomId)
  }

  public getDigest(roomId?: string): SceneDigest {
    return buildSceneDigest(this.doc, roomId)
  }

  public getBom(): BomSummary {
    return buildBomSummary(this.doc)
  }

  public toSvg(): string {
    return exportSceneToSvg(this.doc)
  }

  public listCatalog(filter?: Parameters<typeof listCatalogItems>[0]) {
    return listCatalogItems(filter)
  }
}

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

function computeItemDiff(before: SceneDocument, after: SceneDocument, label: string): BatchDiff {
  const beforeMap = new Map(before.items.map((i) => [i.id, JSON.stringify(i)]))
  const afterMap = new Map(after.items.map((i) => [i.id, JSON.stringify(i)]))
  const addedItemIds: string[] = []
  const modifiedItemIds: string[] = []
  const removedItemIds: string[] = []

  for (const [id, json] of afterMap) {
    const prev = beforeMap.get(id)
    if (!prev) addedItemIds.push(id)
    else if (prev !== json) modifiedItemIds.push(id)
  }
  for (const id of beforeMap.keys()) {
    if (!afterMap.has(id)) removedItemIds.push(id)
  }

  return { label, addedItemIds, modifiedItemIds, removedItemIds }
}
