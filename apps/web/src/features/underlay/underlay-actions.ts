import { formatLength } from '@traceroom/core'
import type { FloorplanUnderlay } from '@traceroom/renderer'
import { i18n } from '../../i18n/index.js'
import type { StudioContext, StudioState } from '../../store/studio-state.js'
import { applyUnderlayScaleCalibration } from './underlay-image.js'

export function createUnderlayActions({ set, get }: StudioContext) {
  const persistUnderlayQuietly = (projectId: string, underlay: FloorplanUnderlay | null) => {
    if (typeof indexedDB === 'undefined') return
    void import('../projects/storage.js')
      .then(async ({ saveUnderlayToDb, deleteUnderlayFromDb }) => {
        if (underlay) await saveUnderlayToDb(projectId, underlay)
        else await deleteUnderlayFromDb(projectId)
      })
      .catch(() => {
        // ignore IndexedDB errors in restricted environments
      })
  }

  return {
    setUnderlay: (underlay) => {
      const projectId = get().doc.meta.id
      persistUnderlayQuietly(projectId, underlay)
      set((s) => ({
        underlay,
        underlayCalibration: null,
        viewMode: underlay ? '2d' : s.viewMode,
        tool:
          !underlay && (s.tool === 'calibrate_underlay' || s.tool === 'move_underlay')
            ? 'select'
            : s.tool,
      }))
    },
    updateUnderlay: (patch) => {
      const current = get().underlay
      if (!current) return
      const next: FloorplanUnderlay = { ...current, ...patch }
      persistUnderlayQuietly(get().doc.meta.id, next)
      set((s) => ({
        underlay: next,
        tool:
          s.tool === 'move_underlay' && (next.locked || !next.visible)
            ? 'select'
            : s.tool === 'calibrate_underlay' && !next.visible
              ? 'select'
              : s.tool,
      }))
    },
    applyUnderlayCalibration: (realDistanceCm) => {
      const { underlay, underlayCalibration } = get()
      if (!underlay || !underlayCalibration || !underlayCalibration.locked) {
        get().showToast(i18n.t('useStudioStore.points'))
        return false
      }
      try {
        const calibrated = applyUnderlayScaleCalibration(
          underlay,
          underlayCalibration,
          realDistanceCm,
        )
        persistUnderlayQuietly(get().doc.meta.id, calibrated)
        set({
          underlay: calibrated,
          underlayCalibration: null,
          tool: 'select',
        })
        get().showToast(
          i18n.t('useStudioStore.calibrated', {
            size: formatLength(realDistanceCm, get().doc.meta.unit),
          }),
        )
        return true
      } catch (err) {
        get().showToast(
          err instanceof Error ? err.message : i18n.t('useStudioStore.calibrationFailed'),
        )
        return false
      }
    },
    clearUnderlay: () => {
      persistUnderlayQuietly(get().doc.meta.id, null)
      set((s) => ({
        underlay: null,
        underlayCalibration: null,
        tool: s.tool === 'calibrate_underlay' || s.tool === 'move_underlay' ? 'select' : s.tool,
      }))
      get().showToast(i18n.t('useStudioStore.cleared'))
    },
    loadUnderlayForProject: async (projectId) => {
      if (typeof indexedDB === 'undefined') return
      try {
        const { loadUnderlayFromDb } = await import('../projects/storage.js')
        const loaded = await loadUnderlayFromDb(projectId)
        if (get().doc.meta.id === projectId) {
          set({ underlay: loaded, underlayCalibration: null })
        }
      } catch {
        // ignore read failures
      }
    },
  } satisfies Partial<StudioState>
}
