import { buildBomSummary } from '@traceroom/core'
import type { SceneDocument } from '@traceroom/schema'
import Dexie, { type Table } from 'dexie'

export interface SavedProjectRecord {
  id: string
  title: string
  updatedAt: number
  thumbnailDataUrl?: string
  areaSqm?: number
  roomCount?: number
  itemCount?: number
  variantCount?: number
  document: SceneDocument
}

export interface AutosaveDraftRecord {
  key: 'current'
  projectId: string
  title: string
  updatedAt: number
  document: SceneDocument
}

const AUTOSAVE_FLAG_KEY = 'traceroom:has_autosave_v1'

class TraceRoomDatabase extends Dexie {
  projects!: Table<SavedProjectRecord, string>
  autosave!: Table<AutosaveDraftRecord, string>

  constructor() {
    super('traceroom_db_v1')
    this.version(1).stores({
      projects: 'id, title, updatedAt',
    })
    this.version(2).stores({
      projects: 'id, title, updatedAt',
      autosave: 'key, updatedAt',
    })
  }
}

export const db = new TraceRoomDatabase()

function makeUniqueProjectId(): string {
  const rand = Math.random().toString(36).slice(2, 6)
  return `proj_${Date.now()}_${rand}`
}

function buildRecord(doc: SceneDocument, thumbnailDataUrl?: string): SavedProjectRecord {
  const bom = buildBomSummary(doc)
  return {
    id: doc.meta.id,
    title: doc.meta.title,
    updatedAt: Date.now(),
    ...(thumbnailDataUrl ? { thumbnailDataUrl } : {}),
    areaSqm: bom.totalFloorAreaSqm,
    roomCount: doc.floorplan.rooms.length,
    itemCount: doc.items.length,
    variantCount: doc.variants?.length ?? 1,
    document: structuredClone(doc),
  }
}

export function setAutosaveFlag(present: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (present) localStorage.setItem(AUTOSAVE_FLAG_KEY, '1')
    else localStorage.removeItem(AUTOSAVE_FLAG_KEY)
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export function hasAutosaveFlag(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(AUTOSAVE_FLAG_KEY) === '1'
  } catch {
    return false
  }
}

export async function saveProjectToDb(
  doc: SceneDocument,
  thumbnailDataUrl?: string,
): Promise<SavedProjectRecord> {
  const record = buildRecord(doc, thumbnailDataUrl)
  await db.projects.put(record)
  return record
}

export async function saveProjectAsNewToDb(
  doc: SceneDocument,
  newTitle: string,
  thumbnailDataUrl?: string,
): Promise<SavedProjectRecord> {
  const trimmed = newTitle.trim() || `${doc.meta.title} 副本`
  const cloned = structuredClone(doc)
  cloned.meta.id = makeUniqueProjectId()
  cloned.meta.title = trimmed
  const record = buildRecord(cloned, thumbnailDataUrl)
  await db.projects.put(record)
  return record
}

export async function renameSavedProjectInDb(
  id: string,
  newTitle: string,
): Promise<SavedProjectRecord | null> {
  const existing = await db.projects.get(id)
  if (!existing) return null
  const trimmed = newTitle.trim()
  if (!trimmed) return existing
  const nextDoc = structuredClone(existing.document)
  nextDoc.meta.title = trimmed
  const updated: SavedProjectRecord = {
    ...existing,
    title: trimmed,
    updatedAt: Date.now(),
    document: nextDoc,
  }
  await db.projects.put(updated)
  return updated
}

export async function duplicateSavedProjectInDb(id: string): Promise<SavedProjectRecord | null> {
  const existing = await db.projects.get(id)
  if (!existing) return null
  const nextDoc = structuredClone(existing.document)
  nextDoc.meta.id = makeUniqueProjectId()
  nextDoc.meta.title = `${existing.title} 副本`
  const copy = buildRecord(nextDoc, existing.thumbnailDataUrl)
  await db.projects.put(copy)
  return copy
}

export async function listSavedProjects(): Promise<SavedProjectRecord[]> {
  return db.projects.orderBy('updatedAt').reverse().toArray()
}

export async function deleteSavedProject(id: string): Promise<void> {
  await db.projects.delete(id)
}

export async function saveAutosaveDraft(doc: SceneDocument): Promise<AutosaveDraftRecord> {
  const record: AutosaveDraftRecord = {
    key: 'current',
    projectId: doc.meta.id,
    title: doc.meta.title,
    updatedAt: Date.now(),
    document: structuredClone(doc),
  }
  await db.autosave.put(record)
  setAutosaveFlag(true)
  return record
}

export async function loadAutosaveDraft(): Promise<AutosaveDraftRecord | null> {
  const record = await db.autosave.get('current')
  return record ?? null
}

export async function clearAutosaveDraft(): Promise<void> {
  await db.autosave.delete('current')
  setAutosaveFlag(false)
}
