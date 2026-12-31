import { STARTER_TEMPLATES, createStarterTemplateDoc } from '@traceroom/core'
import { parseSceneDocument } from '@traceroom/schema'
import { i18n } from '../../i18n/index.js'
import { projectTitle } from '../../i18n/scene.js'
import { selection } from '../../store/selection.js'
import type { StudioContext, StudioState } from '../../store/studio-state.js'
import type { createAutosave } from './autosave.js'
import {
  loadLastActiveProjectId,
  makeUniqueProjectId,
  saveLastActiveProjectId,
} from './project-metadata.js'

export function createProjectActions(
  { set, get, engine }: StudioContext,
  {
    flushPendingSnapshotBeforeSwitch,
    persistSnapshotToProjects,
    cancelPendingAutosave,
  }: ReturnType<typeof createAutosave>,
  stopRemote: StudioState['stopRemote'],
) {
  let suppressAutosave = false
  const actions = {
    hydrateLocalProjects: async () => {
      if (typeof indexedDB === 'undefined') return
      try {
        const {
          consumeLegacyAutosaveDraft,
          listSavedProjects,
          loadSavedProjectFromDb,
          saveProjectToDb,
        } = await import('./storage.js')

        let restoreId = loadLastActiveProjectId()
        const legacyDraft = await consumeLegacyAutosaveDraft()
        if (legacyDraft) {
          const migrated = parseSceneDocument(legacyDraft.document)
          await saveProjectToDb(migrated)
          restoreId = migrated.meta.id
          saveLastActiveProjectId(restoreId)
        }

        const list = await listSavedProjects()
        set({ savedProjects: list })

        if (restoreId) {
          const record = await loadSavedProjectFromDb(restoreId)
          if (record) {
            suppressAutosave = true
            try {
              engine.loadDocument(
                record.document,
                i18n.t('useStudioStore.restore', { title: record.title }),
              )
            } finally {
              suppressAutosave = false
            }
            set({
              ...selection(),
              highlightedAddedIds: [],
              hasUnsavedChanges: false,
              lastSavedAt: record.updatedAt,
              autosavedAt: null,
              underlay: null,
              underlayCalibration: null,
            })
            await get().loadUnderlayForProject(record.id)
            return
          }
          saveLastActiveProjectId(null)
        }

        await get().loadUnderlayForProject(get().doc.meta.id)
      } catch {
        // ignore startup hydration errors in restricted environments
      }
    },

    loadTemplate: (kind) => {
      flushPendingSnapshotBeforeSwitch()
      void stopRemote()
      const meta = STARTER_TEMPLATES.find((t) => t.id === kind)
      const label = meta
        ? i18n.t('useStudioStore.load', { name: i18n.t(`template.${meta.id}.name`) })
        : i18n.t('useStudioStore.template')
      const nextDoc = createStarterTemplateDoc(kind)
      suppressAutosave = true
      try {
        engine.loadDocument(nextDoc, label)
      } finally {
        suppressAutosave = false
      }
      saveLastActiveProjectId(null)
      set({
        ...selection(),
        highlightedAddedIds: [],
        hasUnsavedChanges: false,
        lastSavedAt: null,
        autosavedAt: null,
        underlay: null,
        underlayCalibration: null,
      })
      get().showToast(
        meta
          ? i18n.t('useStudioStore.loaded', { name: i18n.t(`template.${meta.id}.name`) })
          : i18n.t('useStudioStore.templateLoaded'),
      )
    },

    importProjectDocument: async (raw, fileName) => {
      const parsed = parseSceneDocument(raw)
      flushPendingSnapshotBeforeSwitch()
      void stopRemote()

      const fallbackTitle =
        fileName.replace(/(\.traceroom)?\.json$/i, '').trim() ||
        i18n.t('useStudioStore.importTitle')
      const freshDoc = structuredClone(parsed)
      freshDoc.meta.id = makeUniqueProjectId()
      freshDoc.meta.title = freshDoc.meta.title.trim() || fallbackTitle

      suppressAutosave = true
      try {
        engine.loadDocument(
          freshDoc,
          i18n.t('useStudioStore.import', { title: freshDoc.meta.title }),
        )
      } finally {
        suppressAutosave = false
      }

      const loadedDoc = engine.getDocument()
      set({
        ...selection(),
        highlightedAddedIds: [],
        hasUnsavedChanges: false,
        autosavedAt: null,
        underlay: null,
        underlayCalibration: null,
      })

      if (typeof indexedDB !== 'undefined') {
        const { saveProjectToDb, listSavedProjects } = await import('./storage.js')
        const saved = await saveProjectToDb(loadedDoc)
        saveLastActiveProjectId(saved.id)
        const list = await listSavedProjects()
        set({
          savedProjects: list,
          lastSavedAt: saved.updatedAt,
          hasUnsavedChanges: false,
        })
      }
      get().showToast(i18n.t('useStudioStore.imported', { title: loadedDoc.meta.title }))
    },

    saveCurrentProject: async (thumbnail) => {
      cancelPendingAutosave()
      const doc = engine.getDocument()
      const saved = await persistSnapshotToProjects(
        doc,
        engine.getRevision(),
        get().underlay,
        false,
        thumbnail,
      )
      if (saved) {
        get().showToast(i18n.t('useStudioStore.saved', { title: projectTitle(doc.meta.title) }))
      }
    },

    saveProjectAsCopy: async (newTitle, thumbnail) => {
      cancelPendingAutosave()
      const doc = engine.getDocument()
      const targetTitle =
        newTitle?.trim() || i18n.t('projectsPanel.copyTitle', { title: doc.meta.title })
      const { saveProjectAsNewToDb, listSavedProjects } = await import('./storage.js')
      const saved = await saveProjectAsNewToDb(doc, targetTitle, thumbnail)
      saveLastActiveProjectId(saved.id)
      void stopRemote()
      suppressAutosave = true
      try {
        engine.loadDocument(saved.document, i18n.t('useStudioStore.saveAs', { title: saved.title }))
      } finally {
        suppressAutosave = false
      }
      const list = await listSavedProjects()
      set({
        savedProjects: list,
        hasUnsavedChanges: false,
        lastSavedAt: saved.updatedAt,
        autosavedAt: null,
      })
      get().showToast(i18n.t('useStudioStore.savedAs', { title: saved.title }))
    },

    refreshProjects: async () => {
      const { listSavedProjects } = await import('./storage.js')
      const list = await listSavedProjects()
      set({ savedProjects: list })
    },

    openSavedProject: (record) => {
      flushPendingSnapshotBeforeSwitch()
      void stopRemote()
      suppressAutosave = true
      try {
        engine.loadDocument(record.document, i18n.t('useStudioStore.open', { title: record.title }))
      } finally {
        suppressAutosave = false
      }
      saveLastActiveProjectId(record.id)
      set({
        ...selection(),
        highlightedAddedIds: [],
        hasUnsavedChanges: false,
        lastSavedAt: record.updatedAt,
        autosavedAt: null,
        underlay: null,
        underlayCalibration: null,
      })
      void get().loadUnderlayForProject(record.id)
      get().showToast(i18n.t('useStudioStore.opened', { title: record.title }))
    },

    renameSavedProject: async (id, newTitle) => {
      const trimmed = newTitle.trim()
      if (!trimmed) return
      const { renameSavedProjectInDb, listSavedProjects } = await import('./storage.js')
      const updated = await renameSavedProjectInDb(id, trimmed)
      if (!updated) return
      if (get().doc.meta.id === id && get().doc.meta.title !== trimmed) {
        suppressAutosave = true
        try {
          engine.setTitle(trimmed)
        } finally {
          suppressAutosave = false
        }
      }
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast(i18n.t('useStudioStore.renamed', { trimmed }))
    },

    duplicateSavedProject: async (id) => {
      const { duplicateSavedProjectInDb, listSavedProjects } = await import('./storage.js')
      const copy = await duplicateSavedProjectInDb(id)
      if (!copy) return
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast(i18n.t('useStudioStore.copied', { title: copy.title }))
    },

    removeSavedProject: async (id) => {
      const { deleteSavedProject, listSavedProjects } = await import('./storage.js')
      await deleteSavedProject(id)
      if (get().doc.meta.id === id) {
        saveLastActiveProjectId(null)
      }
      const list = await listSavedProjects()
      set({ savedProjects: list })
      get().showToast(i18n.t('useStudioStore.removed'))
    },
  } satisfies Partial<StudioState>
  return { actions, isRestoring: () => suppressAutosave }
}
