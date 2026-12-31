import type { FloorplanUnderlay } from '@traceroom/renderer'
import type { SceneDocument } from '@traceroom/schema'
import { i18n } from '../../i18n/index.js'
import type { StudioContext, StudioState } from '../../store/studio-state.js'
import { saveAutoSaveEnabled, saveLastActiveProjectId } from './project-metadata.js'

export function createAutosave({ set, get, engine }: StudioContext) {
  const AUTOSAVE_DEBOUNCE_MS = 800
  let autosaveTimer: ReturnType<typeof setTimeout> | null = null
  let thumbnailCapturer: (() => string | null) | null = null
  function cancelPendingAutosave() {
    if (autosaveTimer !== null) {
      globalThis.clearTimeout(autosaveTimer)
      autosaveTimer = null
    }
  }

  const persistSnapshotToProjects = async (
    docSnapshot: SceneDocument,
    snapshotRevision: number,
    underlaySnapshot: FloorplanUnderlay | null,
    isAuto: boolean,
    explicitThumb?: string,
  ) => {
    if (typeof indexedDB === 'undefined') return null
    if (isAuto) set({ isAutoSaving: true })
    try {
      const thumb = explicitThumb ?? thumbnailCapturer?.() ?? undefined
      const { saveProjectToDb, saveUnderlayToDb, listSavedProjects } = await import('./storage.js')
      const saved = await saveProjectToDb(docSnapshot, thumb)
      if (underlaySnapshot) {
        await saveUnderlayToDb(docSnapshot.meta.id, underlaySnapshot)
      }
      const list = await listSavedProjects()
      const stillCurrent =
        engine.getDocument().meta.id === docSnapshot.meta.id &&
        engine.getRevision() === snapshotRevision
      if (stillCurrent) {
        saveLastActiveProjectId(docSnapshot.meta.id)
      }
      set((s) => ({
        savedProjects: list,
        isAutoSaving: false,
        ...(stillCurrent
          ? {
              hasUnsavedChanges: false,
              lastSavedAt: saved.updatedAt,
              autosavedAt: isAuto ? saved.updatedAt : null,
            }
          : {
              hasUnsavedChanges: s.hasUnsavedChanges,
            }),
      }))
      return saved
    } catch {
      if (isAuto) set({ isAutoSaving: false })
      return null
    }
  }

  const flushPendingSnapshotBeforeSwitch = () => {
    cancelPendingAutosave()
    const s = get()
    if (!s.autoSaveEnabled || !s.hasUnsavedChanges || typeof indexedDB === 'undefined') return
    const pendingDoc = engine.getDocument()
    const pendingRev = engine.getRevision()
    const pendingUnderlay = s.underlay
    const thumb = thumbnailCapturer?.() ?? undefined
    void import('./storage.js')
      .then(async ({ saveProjectToDb, saveUnderlayToDb, listSavedProjects }) => {
        await saveProjectToDb(pendingDoc, thumb)
        if (pendingUnderlay) {
          await saveUnderlayToDb(pendingDoc.meta.id, pendingUnderlay)
        }
        const list = await listSavedProjects()
        if (
          engine.getRevision() !== pendingRev ||
          engine.getDocument().meta.id !== pendingDoc.meta.id
        ) {
          set({ savedProjects: list })
        }
      })
      .catch(() => {
        // ignore background flush errors
      })
  }

  const scheduleAutosave = () => {
    if (!get().autoSaveEnabled || typeof indexedDB === 'undefined') return
    cancelPendingAutosave()
    autosaveTimer = globalThis.setTimeout(() => {
      autosaveTimer = null
      if (!get().autoSaveEnabled || !get().hasUnsavedChanges) return
      const latestDoc = engine.getDocument()
      const latestRev = engine.getRevision()
      const latestUnderlay = get().underlay
      void persistSnapshotToProjects(latestDoc, latestRev, latestUnderlay, true)
    }, AUTOSAVE_DEBOUNCE_MS)
  }

  const actions = {
    setAutoSaveEnabled: (enabled) => {
      saveAutoSaveEnabled(enabled)
      if (!enabled) {
        cancelPendingAutosave()
        set({ autoSaveEnabled: false, isAutoSaving: false })
        get().showToast(i18n.t('useStudioStore.paused'))
        return
      }
      set({ autoSaveEnabled: true })
      if (get().hasUnsavedChanges) {
        void get().flushAutoSave()
      }
      get().showToast(i18n.t('useStudioStore.enabled'))
    },

    registerThumbnailCapturer: (capturer) => {
      thumbnailCapturer = capturer
    },

    flushAutoSave: async () => {
      cancelPendingAutosave()
      const s = get()
      if (!s.autoSaveEnabled || !s.hasUnsavedChanges || typeof indexedDB === 'undefined') return
      await persistSnapshotToProjects(engine.getDocument(), engine.getRevision(), s.underlay, true)
    },
  } satisfies Partial<StudioState>
  return {
    actions,
    scheduleAutosave,
    flushPendingSnapshotBeforeSwitch,
    persistSnapshotToProjects,
    cancelPendingAutosave,
  }
}
