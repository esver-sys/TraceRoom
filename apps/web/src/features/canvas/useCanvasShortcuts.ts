import { type TraceRoomViewport, isItemPlacementTool, isWallDrawTool } from '@traceroom/renderer'
import { useEffect } from 'react'
import { useStudioStore } from '../../store/use-studio-store.js'

export function useCanvasShortcuts(viewportRef: React.RefObject<TraceRoomViewport | null>) {
  const { redo, setSelectedItemId, setTool, setViewMode, undo } = useStudioStore()
  // Global studio keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog:modal')) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        const curId = useStudioStore.getState().selectedItemId
        if (curId) {
          e.preventDefault()
          if (!e.repeat) useStudioStore.getState().duplicateSelectedItem()
        }
        return
      }
      if (e.key === 'Enter' && isWallDrawTool(useStudioStore.getState().tool)) {
        e.preventDefault()
        viewportRef.current?.finishWallDrawing()
        return
      }
      if (e.key === 'Escape') {
        const cancelledItem = viewportRef.current?.cancelItemInteraction() ?? false
        const cancelledOpening = viewportRef.current?.cancelOpeningInteraction() ?? false
        const cancelledWall = viewportRef.current?.cancelWallInteraction()
        viewportRef.current?.clearMeasurement()
        viewportRef.current?.clearUnderlayCalibration()
        const hadActiveTool = useStudioStore.getState().tool !== 'select'
        setTool('select')
        if (!cancelledItem && !cancelledOpening && !cancelledWall && !hadActiveTool)
          setSelectedItemId(null)
        return
      }
      if (e.key === '[') {
        useStudioStore.getState().toggleLeftSidebar()
        return
      }
      if (e.key === ']') {
        useStudioStore.getState().toggleRightSidebar()
        return
      }
      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const curTool = useStudioStore.getState().tool
        setTool(curTool === 'measure' ? 'select' : 'measure')
        return
      }
      if (e.key === '2') {
        setViewMode('2d')
        return
      }
      if (e.key === '3') {
        setViewMode('3d')
        return
      }
      if (e.key.toLowerCase() === 'r' && isItemPlacementTool(useStudioStore.getState().tool)) {
        viewportRef.current?.rotatePlacementPreview(90)
        return
      }
      const s = useStudioStore.getState()
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        (s.selectedItemIds.length || s.selectedWallIds.length || s.selectedOpeningIds.length)
      ) {
        e.preventDefault()
        if (!e.repeat) s.removeSelection()
        return
      }
      const curId = s.selectedItemId
      if (!curId) return
      if (e.key.toLowerCase() === 'r') {
        const curItem = useStudioStore.getState().doc.items.find((i) => i.id === curId)
        if (curItem && !curItem.locked) {
          useStudioStore.getState().editItem({
            itemId: curId,
            rotationDeg: (curItem.transform.rotationDeg + 90) % 360,
          })
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [redo, setSelectedItemId, setTool, setViewMode, undo, viewportRef])
}
