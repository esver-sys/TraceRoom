import { listCatalogItems } from '@traceroom/catalog'
import type {
  AddOpeningInput,
  BomSummary,
  CreateRectRoomInput,
  DetachWallEndInput,
  ModifyItemInput,
  ModifyOpeningInput,
  ModifyWallGroupInput,
  ModifyWallInput,
  MoveSelectionInput,
  Opening,
  PlaceAgainstWallInput,
  PlaceAtPositionInput,
  PlaceRelativeToInput,
  SceneDigest,
  SceneDocument,
  SceneItem,
  ThemeId,
  Unit,
  UpdateRoomStyleInput,
  ValidationIssue,
  WallKind,
} from '@traceroom/schema'
import { validateLayout } from '../audit/validator.js'
import { exportBomToCsv, exportBomToMarkdown } from '../output/bom-export.js'
import { buildBomSummary } from '../output/bom-summary.js'
import { buildSceneDigest } from '../output/scene-digest.js'
import { type SvgExportOptions, exportSceneToSvg } from '../output/svg.js'
import type { CommandResult } from './command.js'
import * as floorplan from './commands/floorplan.js'
import * as items from './commands/items.js'
import * as openings from './commands/openings.js'
import { previewSelectionMove } from './commands/selection.js'
import * as scene from './document.js'
import {
  type BatchDiff,
  EngineHistory,
  type HistoryTimelineEntry,
  computeItemDiff,
} from './history.js'

export { createEmptyDocument } from './document.js'
export { computeItemDiff } from './history.js'
export type { BatchDiff, HistoryEntry, HistoryTimelineEntry } from './history.js'
export type EngineListener = (doc: SceneDocument, revision: number, lastLabel?: string) => void

export class TraceRoomEngine {
  private doc: SceneDocument
  private revision = 1
  private readonly history = new EngineHistory()
  private readonly listeners = new Set<EngineListener>()
  private batchDepth = 0

  constructor(initialDoc?: SceneDocument) {
    this.doc = initialDoc ? scene.prepareDocument(initialDoc) : scene.createEmptyDocument()
  }

  public getDocument(): SceneDocument {
    return structuredClone(this.doc)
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

  private apply<T>(result: CommandResult<T>): T {
    if (!result.next) return result.value
    const before = this.doc
    this.doc = result.next
    this.revision++
    if (this.batchDepth === 0) {
      this.history.record(result.label, structuredClone(before), this.doc)
      this.emit(result.label)
    }
    return result.value
  }

  /**
   * Executes multiple commands as a single atomic Undo/Redo transaction and returns item diff.
   */
  public runBatch(label: string, fn: (engine: TraceRoomEngine) => void): BatchDiff {
    // Nested batches report their own diff. Only the outer batch owns rollback and history.
    const isOuter = this.batchDepth === 0
    const snapshotBefore = structuredClone(this.doc)
    this.batchDepth++
    try {
      fn(this)
    } catch (err) {
      // Revisions already assigned to individual commands remain monotonic.
      if (isOuter) this.doc = snapshotBefore
      throw err
    } finally {
      this.batchDepth--
    }

    const diff = computeItemDiff(snapshotBefore, this.doc, label)
    if (isOuter) {
      this.history.record(label, snapshotBefore, this.doc)
      this.emit(label)
    }
    return diff
  }

  public loadDocument(raw: unknown, label = '加载方案'): SceneDocument {
    this.apply({ next: scene.prepareDocument(raw), label, value: undefined })
    return this.getDocument()
  }

  public canUndo(): boolean {
    return this.history.canUndo()
  }

  public canRedo(): boolean {
    return this.history.canRedo()
  }

  public getHistoryMeta(): {
    undoLabel?: string | undefined
    redoLabel?: string | undefined
    count: number
  } {
    return this.history.getHistoryMeta()
  }

  public getHistoryTimeline(): HistoryTimelineEntry[] {
    return this.history.getTimeline()
  }

  public jumpHistory(delta: number): number {
    let steps = 0
    if (delta < 0) {
      for (let i = 0; i < -delta; i++) {
        if (!this.undo()) break
        steps++
      }
    } else if (delta > 0) {
      for (let i = 0; i < delta; i++) {
        if (!this.redo()) break
        steps++
      }
    }
    return steps
  }

  public undo(): boolean {
    const entry = this.history.undo()
    if (!entry) return false
    this.doc = structuredClone(entry.before)
    this.revision++
    this.emit(`撤销：${entry.label}`)
    return true
  }

  public redo(): boolean {
    const entry = this.history.redo()
    if (!entry) return false
    this.doc = structuredClone(entry.after)
    this.revision++
    this.emit(`重做：${entry.label}`)
    return true
  }

  public createRectRoom(rawInput: CreateRectRoomInput): { roomId: string } {
    return this.apply(floorplan.createRectRoom(this.doc, rawInput))
  }

  public addWall(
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
  ): { wallId: string } {
    return this.apply(floorplan.addWall(this.doc, x1, y1, x2, y2, options))
  }

  public modifyWall(rawInput: ModifyWallInput): void {
    this.apply(floorplan.modifyWall(this.doc, rawInput))
  }

  public modifyWalls(rawInput: ModifyWallGroupInput): void {
    this.apply(floorplan.modifyWalls(this.doc, rawInput))
  }

  public moveSelection(input: MoveSelectionInput): void {
    const { next } = previewSelectionMove(this.doc, input)
    if (next !== this.doc) this.apply({ next, label: '移动所选对象', value: undefined })
  }

  public detachWallEnd(input: DetachWallEndInput): void {
    this.apply(floorplan.detachWallEnd(this.doc, input))
  }

  public removeWall(wallId: string): boolean {
    return this.apply(floorplan.removeWall(this.doc, wallId))
  }

  public addOpening(rawInput: AddOpeningInput): Opening {
    return this.apply(openings.addOpening(this.doc, rawInput))
  }

  public modifyOpening(rawInput: ModifyOpeningInput): Opening {
    return this.apply(openings.modifyOpening(this.doc, rawInput))
  }

  public removeOpening(openingId: string): boolean {
    return this.apply(openings.removeOpening(this.doc, openingId))
  }

  public updateRoomStyle(rawInput: UpdateRoomStyleInput): boolean {
    return this.apply(scene.updateRoomStyle(this.doc, rawInput))
  }

  public setTheme(theme: ThemeId): void {
    this.apply(scene.setTheme(this.doc, theme))
  }

  public setUnit(unit: Unit): void {
    this.apply(scene.setUnit(this.doc, unit))
  }

  public setSketchyMode(enabled: boolean): void {
    this.apply(scene.setSketchyMode(this.doc, enabled))
  }

  public setSunSettings(sunTime: number, showSunPatch: boolean): void {
    // Daylight changes are published immediately, even in a batch, without a separate undo step.
    this.doc = scene.withSunSettings(this.doc, sunTime, showSunPatch)
    this.revision++
    this.emit('调整日光投影')
  }

  public setTitle(title: string): void {
    this.apply(scene.setTitle(this.doc, title))
  }

  public placeAgainstWall(rawInput: PlaceAgainstWallInput): SceneItem {
    return this.apply(items.placeAgainstWall(this.doc, rawInput))
  }

  public placeRelativeTo(rawInput: PlaceRelativeToInput): SceneItem {
    return this.apply(items.placeRelativeTo(this.doc, rawInput))
  }

  public placeAtPosition(rawInput: PlaceAtPositionInput): SceneItem {
    return this.apply(items.placeAtPosition(this.doc, rawInput))
  }

  public modifyItem(rawInput: ModifyItemInput): SceneItem {
    return this.apply(items.modifyItem(this.doc, rawInput))
  }

  public removeItem(itemId: string): boolean {
    return this.apply(items.removeItem(this.doc, itemId))
  }

  public validate(roomId?: string): ValidationIssue[] {
    return validateLayout(this.doc, roomId)
  }

  public getDigest(roomId?: string): SceneDigest {
    return buildSceneDigest(this.doc, roomId)
  }

  public getBom(): BomSummary {
    return buildBomSummary(this.doc)
  }

  public toBomCsv(unit?: Unit): string {
    return exportBomToCsv(this.doc, unit ? { unit } : undefined)
  }

  public toBomMarkdown(unit?: Unit): string {
    return exportBomToMarkdown(this.doc, unit ? { unit } : undefined)
  }

  public toSvg(options?: number | SvgExportOptions): string {
    return exportSceneToSvg(this.doc, options)
  }

  public listCatalog(filter?: Parameters<typeof listCatalogItems>[0]) {
    return listCatalogItems(filter)
  }
}
