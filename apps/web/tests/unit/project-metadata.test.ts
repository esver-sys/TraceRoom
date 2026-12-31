import { afterEach, expect, it, vi } from 'vitest'
import {
  loadAutoSaveEnabled,
  loadLastActiveProjectId,
  makeUniqueProjectId,
  saveAutoSaveEnabled,
  saveLastActiveProjectId,
} from '../../src/features/projects/project-metadata.js'

vi.mock('dexie', () => {
  throw new Error('Reading preferences must not initialize IndexedDB')
})
afterEach(() => {
  vi.unstubAllGlobals()
})

it('keeps existing storage keys and restores the previous project without loading Dexie', () => {
  const values = new Map([
    ['traceroom:auto_save_v1', '0'],
    ['traceroom:last_project_id_v1', 'saved'],
  ])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
  expect(loadAutoSaveEnabled()).toBe(false)
  expect(loadLastActiveProjectId()).toBe('saved')
  saveAutoSaveEnabled(true)
  const id = makeUniqueProjectId()
  expect(id).toMatch(/^proj_[0-9]+_[a-z0-9]+$/)
  saveLastActiveProjectId(id)
  expect(values.get('traceroom:auto_save_v1')).toBe('1')
  expect(values.get('traceroom:last_project_id_v1')).toBe(id)
  saveLastActiveProjectId(null)
  expect(values.has('traceroom:last_project_id_v1')).toBe(false)
})
