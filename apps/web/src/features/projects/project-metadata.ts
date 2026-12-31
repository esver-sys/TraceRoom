const AUTO_SAVE_PREF_KEY = 'traceroom:auto_save_v1'
const LAST_PROJECT_ID_KEY = 'traceroom:last_project_id_v1'

export function makeUniqueProjectId(): string {
  const rand = Math.random().toString(36).slice(2, 6)
  return `proj_${Date.now()}_${rand}`
}

export function loadAutoSaveEnabled(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true
    return localStorage.getItem(AUTO_SAVE_PREF_KEY) !== '0'
  } catch {
    return true
  }
}

export function saveAutoSaveEnabled(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(AUTO_SAVE_PREF_KEY, enabled ? '1' : '0')
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export function loadLastActiveProjectId(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const id = localStorage.getItem(LAST_PROJECT_ID_KEY)
    return id?.trim() ? id : null
  } catch {
    return null
  }
}

export function saveLastActiveProjectId(id: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (id) localStorage.setItem(LAST_PROJECT_ID_KEY, id)
    else localStorage.removeItem(LAST_PROJECT_ID_KEY)
  } catch {
    // ignore storage quota / privacy mode errors
  }
}
