import type { CatalogCategory } from '@traceroom/catalog'
import { isWallDrawTool } from '@traceroom/renderer'
import {
  Armchair,
  ClipboardList,
  FolderOpen,
  Home,
  MousePointer2,
  PanelLeftClose,
  PenLine,
  Ruler,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AuditPanel } from '../features/audit/AuditPanel.js'
import { CatalogPanel } from '../features/catalog/CatalogPanel.js'
import { BomSummary } from '../features/export/BomSummary.js'
import { ProjectsPanel } from '../features/projects/ProjectsPanel.js'
import { RoomsPanel } from '../features/rooms/RoomsPanel.js'
import { useStudioStore } from '../store/use-studio-store.js'

interface LeftSidebarProps {
  onCapturePng: () => string | null
}

export function LeftSidebar({ onCapturePng }: LeftSidebarProps) {
  const { t } = useTranslation()
  const {
    tool,
    leftTab,
    leftSidebarCollapsed,
    setTool,
    setLeftTab,
    toggleLeftSidebar,
    refreshProjects,
    showToast,
  } = useStudioStore()
  const [category, setCategory] = useState<'all' | CatalogCategory>('all')
  const [query, setQuery] = useState('')
  useEffect(() => {
    if (leftTab === 'projects') {
      void refreshProjects().catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : t('leftSidebar.loadFailed'))
      })
    }
  }, [refreshProjects, leftTab, showToast, t])

  return (
    <aside
      aria-label={t('leftSidebar.sidebar')}
      className={`${leftSidebarCollapsed ? 'hidden' : 'flex'} w-72 shrink-0 border-r border-[#DED7C8] bg-[#FBF9F4] flex-col overflow-hidden select-none`}
    >
      {/* Interaction Tool Bar */}
      <div className="p-2 border-b border-[#E6DFD1] flex items-center gap-1">
        <button
          type="button"
          onClick={() => setTool('select')}
          title={t('leftSidebar.selectKey')}
          className={`flex-1 flex items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-xs font-medium whitespace-nowrap transition ${
            tool === 'select'
              ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251]'
              : 'border-[#D8D0C0] bg-white text-[#524C44] hover:bg-[#F4EFE6]'
          }`}
        >
          <MousePointer2 className="h-3.5 w-3.5 shrink-0" />
          {t('leftSidebar.select')}
        </button>
        <button
          type="button"
          onClick={() => {
            setTool('draw_wall')
            showToast(t('leftSidebar.drawHint'))
          }}
          className={`flex-1 flex items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-xs font-medium whitespace-nowrap transition ${
            isWallDrawTool(tool)
              ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251]'
              : 'border-[#D8D0C0] bg-white text-[#524C44] hover:bg-[#F4EFE6]'
          }`}
        >
          <PenLine className="h-3.5 w-3.5 shrink-0" />
          {t('leftSidebar.draw')}
        </button>
        <button
          type="button"
          onClick={() => setTool(tool === 'measure' ? 'select' : 'measure')}
          title={t('leftSidebar.measureKey')}
          aria-pressed={tool === 'measure'}
          className={`flex items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-xs font-medium whitespace-nowrap transition ${
            tool === 'measure'
              ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251]'
              : 'border-[#D8D0C0] bg-white text-[#524C44] hover:bg-[#F4EFE6]'
          }`}
        >
          <Ruler className="h-3.5 w-3.5 shrink-0" />
          {t('leftSidebar.measure')}
        </button>
        <button
          type="button"
          onClick={toggleLeftSidebar}
          title={t('leftSidebar.collapseKey')}
          aria-label={t('leftSidebar.collapse')}
          className="shrink-0 rounded-md border border-[#D8D0C0] bg-white p-1.5 text-[#6D665C] hover:bg-[#F4EFE6] hover:text-[#2A2723]"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Tab Strip */}
      <div className="grid grid-cols-4 border-b border-[#E6DFD1] bg-[#F4EFE6] text-[11px] font-medium">
        {[
          { id: 'catalog' as const, label: t('leftSidebar.catalog'), icon: Armchair },
          { id: 'rooms' as const, label: t('leftSidebar.rooms'), icon: Home },
          { id: 'audit' as const, label: t('leftSidebar.audit'), icon: ClipboardList },
          { id: 'projects' as const, label: t('leftSidebar.projects'), icon: FolderOpen },
        ].map((tab) => {
          const Icon = tab.icon
          const active = leftTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setLeftTab(tab.id)}
              className={`flex flex-col items-center gap-0.5 py-2 border-b-2 transition ${
                active
                  ? 'border-[#3D7A68] bg-[#FBF9F4] text-[#2A2723]'
                  : 'border-transparent text-[#787066] hover:text-[#2A2723]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {leftTab === 'catalog' && (
          <CatalogPanel
            category={category}
            setCategory={setCategory}
            query={query}
            setQuery={setQuery}
          />
        )}

        {leftTab === 'rooms' && <RoomsPanel />}

        {leftTab === 'audit' && (
          <div className="space-y-4">
            <AuditPanel />
            <BomSummary />{' '}
          </div>
        )}

        {leftTab === 'projects' && <ProjectsPanel onCapturePng={onCapturePng} />}
      </div>
    </aside>
  )
}
