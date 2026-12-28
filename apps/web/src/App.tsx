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
  const registerThumbnailCapturer = useStudioStore((s) => s.registerThumbnailCapturer)
  const hydrateLocalProjects = useStudioStore((s) => s.hydrateLocalProjects)
  const flushAutoSave = useStudioStore((s) => s.flushAutoSave)
  const saveCurrentProject = useStudioStore((s) => s.saveCurrentProject)

  useEffect(() => {
    registerThumbnailCapturer(() => stageRef.current?.capturePng() ?? null)
    void hydrateLocalProjects()
    return () => {
      registerThumbnailCapturer(null)
    }
  }, [hydrateLocalProjects, registerThumbnailCapturer])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushAutoSave()
      }
    }
    const onPageHide = () => {
      void flushAutoSave()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [flushAutoSave])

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
