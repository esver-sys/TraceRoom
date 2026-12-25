import { useRef } from 'react'
import { CanvasStage, type CanvasStageHandle } from './components/CanvasStage.js'
import { LeftSidebar } from './components/LeftSidebar.js'
import { RightPanel } from './components/RightPanel.js'
import { TopToolbar } from './components/TopToolbar.js'
import { useStudioStore } from './store/use-studio-store.js'

export function App() {
  const stageRef = useRef<CanvasStageHandle>(null)
  const toast = useStudioStore((s) => s.toast)

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F6F2EA]">
      <TopToolbar
        onRotate={(dir) => stageRef.current?.rotateQuarter(dir)}
        onCapturePng={() => stageRef.current?.capturePng() ?? null}
      />
      <main className="flex-1 flex min-h-0 overflow-hidden">
        <LeftSidebar />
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
  )
}
