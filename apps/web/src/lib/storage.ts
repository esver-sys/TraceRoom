import type { SceneDocument } from '@traceroom/schema'
import Dexie, { type Table } from 'dexie'

export interface SavedProjectRecord {
  id: string
  title: string
  updatedAt: number
  thumbnailDataUrl?: string
  document: SceneDocument
}

class TraceRoomDatabase extends Dexie {
  projects!: Table<SavedProjectRecord, string>

  constructor() {
    super('traceroom_db_v1')
    this.version(1).stores({
      projects: 'id, title, updatedAt',
    })
  }
}

export const db = new TraceRoomDatabase()

export async function saveProjectToDb(
  doc: SceneDocument,
  thumbnailDataUrl?: string,
): Promise<SavedProjectRecord> {
  const record: SavedProjectRecord = {
    id: doc.meta.id,
    title: doc.meta.title,
    updatedAt: Date.now(),
    ...(thumbnailDataUrl ? { thumbnailDataUrl } : {}),
    document: doc,
  }
  await db.projects.put(record)
  return record
}

export async function listSavedProjects(): Promise<SavedProjectRecord[]> {
  return db.projects.orderBy('updatedAt').reverse().toArray()
}

export async function deleteSavedProject(id: string): Promise<void> {
  await db.projects.delete(id)
}
