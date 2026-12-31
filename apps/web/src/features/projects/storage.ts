import { buildBomSummary } from '@traceroom/core'
import type { FloorplanUnderlay } from '@traceroom/renderer'
import type { SceneDocument } from '@traceroom/schema'
import Dexie, { type Table } from 'dexie'
import { i18n } from '../../i18n/index.js'
import { makeUniqueProjectId } from './project-metadata.js'

export interface SavedProjectRecord {
  id: string
  title: string
  updatedAt: number
  thumbnailDataUrl?: string
  areaSqm?: number
  roomCount?: number
  itemCount?: number
  document: SceneDocument
}

export interface AutosaveDraftRecord {
  key: 'current'
  projectId: string
  title: string
  updatedAt: number
  document: SceneDocument
}

export interface UnderlayRecord {
  projectId: string
  updatedAt: number
  underlay: FloorplanUnderlay
}

const AUTOSAVE_FLAG_KEY = 'traceroom:has_autosave_v1'

class TraceRoomDatabase extends Dexie {
  projects!: Table<SavedProjectRecord, string>
  autosave!: Table<AutosaveDraftRecord, string>
  underlays!: Table<UnderlayRecord, string>

  constructor() {
    super('traceroom_db_v1')
    this.version(1).stores({
      projects: 'id, title, updatedAt',
    })
    this.version(2).stores({
      projects: 'id, title, updatedAt',
      autosave: 'key, updatedAt',
    })
    this.version(3).stores({
      projects: 'id, title, updatedAt',
      autosave: 'key, updatedAt',
      underlays: 'projectId, updatedAt',
    })
  }
}

export const db = new TraceRoomDatabase()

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
    document: structuredClone(doc),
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

export async function loadSavedProjectFromDb(id: string): Promise<SavedProjectRecord | null> {
  const record = await db.projects.get(id)
  return record ?? null
}

export async function saveProjectAsNewToDb(
  doc: SceneDocument,
  newTitle: string,
  thumbnailDataUrl?: string,
): Promise<SavedProjectRecord> {
  const trimmed = newTitle.trim() || i18n.t('projectsPanel.copyTitle', { title: doc.meta.title })
  const sourceId = doc.meta.id
  const cloned = structuredClone(doc)
  cloned.meta.id = makeUniqueProjectId()
  cloned.meta.title = trimmed
  const record = buildRecord(cloned, thumbnailDataUrl)
  await db.projects.put(record)
  const sourceUnderlay = await db.underlays.get(sourceId)
  if (sourceUnderlay) {
    await db.underlays.put({
      projectId: record.id,
      updatedAt: Date.now(),
      underlay: structuredClone(sourceUnderlay.underlay),
    })
  }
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
  nextDoc.meta.title = i18n.t('projectsPanel.copyTitle', { title: existing.title })
  const copy = buildRecord(nextDoc, existing.thumbnailDataUrl)
  await db.projects.put(copy)
  const sourceUnderlay = await db.underlays.get(id)
  if (sourceUnderlay) {
    await db.underlays.put({
      projectId: copy.id,
      updatedAt: Date.now(),
      underlay: structuredClone(sourceUnderlay.underlay),
    })
  }
  return copy
}

export async function listSavedProjects(): Promise<SavedProjectRecord[]> {
  return db.projects.orderBy('updatedAt').reverse().toArray()
}

export async function deleteSavedProject(id: string): Promise<void> {
  await db.projects.delete(id)
  await db.underlays.delete(id)
}

export async function saveUnderlayToDb(
  projectId: string,
  underlay: FloorplanUnderlay,
): Promise<UnderlayRecord> {
  const record: UnderlayRecord = {
    projectId,
    updatedAt: Date.now(),
    underlay: structuredClone(underlay),
  }
  await db.underlays.put(record)
  return record
}

export async function loadUnderlayFromDb(projectId: string): Promise<FloorplanUnderlay | null> {
  const record = await db.underlays.get(projectId)
  return record ? structuredClone(record.underlay) : null
}

export async function deleteUnderlayFromDb(projectId: string): Promise<void> {
  await db.underlays.delete(projectId)
}

export async function consumeLegacyAutosaveDraft(): Promise<AutosaveDraftRecord | null> {
  try {
    const hasFlag =
      typeof localStorage !== 'undefined' && localStorage.getItem(AUTOSAVE_FLAG_KEY) === '1'
    if (!hasFlag) return null
    const draft = await db.autosave.get('current')
    await db.autosave.delete('current')
    localStorage.removeItem(AUTOSAVE_FLAG_KEY)
    return draft ?? null
  } catch {
    return null
  }
}
