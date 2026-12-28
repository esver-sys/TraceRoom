import { RotateCcw, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { BlueprintPrintSheet } from './components/BlueprintPrintSheet.js'
import { CanvasStage, type CanvasStageHandle } from './components/CanvasStage.js'
import { LeftSidebar } from './components/LeftSidebar.js'
import { RightPanel } from './components/RightPanel.js'
import { TopToolbar } from './components/TopToolbar.js'
import { useStudioStore } from './store/use-studio-store.js'

export function App() {
  const stageRef = useRef<CanvasStageHandle>(null)
  const toast = useStudioStore((s) => s.toast)
  const hasUnsavedChanges = useStudioStore((s) => s.hasUnsavedChanges)
  const recoverableDraft = useStudioStore((s) => s.recoverableDraft)
  const checkRecoverableDraft = useStudioStore((s) => s.checkRecoverableDraft)
  const loadUnderlayForProject = useStudioStore((s) => s.loadUnderlayForProject)
  const restoreRecoverableDraft = useStudioStore((s) => s.restoreRecoverableDraft)
  const dismissRecoverableDraft = useStudioStore((s) => s.dismissRecoverableDraft)
  const saveCurrentProject = useStudioStore((s) => s.saveCurrentProject)

  useEffect(() => {
    void checkRecoverableDraft()
    void loadUnderlayForProject(useStudioStore.getState().doc.meta.id)
  }, [checkRecoverableDraft, loadUnderlayForProject])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!e.repeat) {
          void saveCurrentProject(stageRef.current?.capturePng() ?? undefined)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [saveCurrentProject])

  useEffect(() => {
    if (!hasUnsavedChanges) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [hasUnsavedChanges])

  return (
    <>
      <div className="print:hidden h-screen w-screen flex flex-col overflow-hidden bg-[#F6F2EA]">
        <TopToolbar
          onRotate={(dir) => stageRef.current?.rotateQuarter(dir)}
          onCapturePng={() => stageRef.current?.capturePng() ?? null}
        />
        {recoverableDraft && (
          <section
            aria-label="自动保存草稿恢复"
            className="shrink-0 border-b border-[#E9D3A3] bg-[#FDF9EC] px-4 py-1.5 flex items-center justify-between gap-3 text-xs text-[#7C5310]"
          >
            <span>
              检测到上次未保存的自动暂存草稿「{recoverableDraft.title}」（
              {new Date(recoverableDraft.updatedAt).toLocaleString()}）
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void restoreRecoverableDraft()}
                className="flex items-center gap-1 rounded border border-[#3D7A68] bg-[#3D7A68] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#326757]"
              >
                <RotateCcw className="h-3 w-3" />
                恢复草稿
              </button>
              <button
                type="button"
                onClick={() => void dismissRecoverableDraft()}
                aria-label="忽略草稿"
                className="flex items-center gap-0.5 rounded border border-[#DEC798] bg-white px-2 py-0.5 text-[11px] text-[#6D5220] hover:bg-[#F7EED7]"
              >
                <X className="h-3 w-3" />
                忽略
              </button>
            </div>
          </section>
        )}
        <main className="flex-1 flex min-h-0 overflow-hidden">
          <LeftSidebar onCapturePng={() => stageRef.current?.capturePng() ?? null} />
          <CanvasStage ref={stageRef} />
          <RightPanel
            onRotatePlacement={() => stageRef.current?.rotatePlacementPreview(90)}
            onClearMeasurement={() => stageRef.current?.clearMeasurement()}
          />
        </main>

        {toast && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-full border border-[#2E2B26]/15 bg-[#2E2B26]/92 px-4 py-1.5 text-xs text-[#FAF7F0] shadow-md">
            {toast}
          </div>
        )}
      </div>

      <BlueprintPrintSheet />
    </>
  )
}
