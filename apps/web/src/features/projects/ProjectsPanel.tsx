import { STARTER_TEMPLATES } from '@traceroom/core'
import { Check, Copy, CopyPlus, Pencil, Save, Search, Trash2, Upload, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { projectTitle } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'

interface ProjectsPanelProps {
  onCapturePng: () => string | null
}

export function ProjectsPanel({ onCapturePng }: ProjectsPanelProps) {
  const { t, i18n } = useTranslation()
  const {
    doc,
    savedProjects,
    autoSaveEnabled,
    isAutoSaving,
    hasUnsavedChanges,
    autosavedAt,
    lastSavedAt,
    setAutoSaveEnabled,
    loadTemplate,
    importProjectDocument,
    saveCurrentProject,
    saveProjectAsCopy,
    openSavedProject,
    renameSavedProject,
    duplicateSavedProject,
    removeSavedProject,
    showToast,
  } = useStudioStore()

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [projectQuery, setProjectQuery] = useState('')
  const [savingAs, setSavingAs] = useState(false)
  const [saveAsName, setSaveAsName] = useState('')

  const [renamingProjId, setRenamingProjId] = useState<string | null>(null)
  const [renamingProjName, setRenamingProjName] = useState('')
  const [confirmDeleteProjId, setConfirmDeleteProjId] = useState<string | null>(null)

  const filteredProjects = useMemo(() => {
    const q = projectQuery.trim().toLocaleLowerCase(i18n.language)
    if (!q) return savedProjects
    return savedProjects.filter(
      (p) =>
        p.title.toLocaleLowerCase(i18n.language).includes(q) ||
        projectTitle(p.title).toLocaleLowerCase(i18n.language).includes(q),
    )
  }, [savedProjects, projectQuery, i18n.language])

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      await importProjectDocument(parsed, file.name)
    } catch (err) {
      showToast(
        t('projectsPanel.importFailed', {
          error: err instanceof Error ? err.message : t('projectsPanel.invalid'),
        }),
      )
    } finally {
      e.target.value = ''
    }
  }

  const handleSaveAsSubmit = async () => {
    const name =
      saveAsName.trim() || t('projectsPanel.copyTitle', { title: projectTitle(doc.meta.title) })
    await saveProjectAsCopy(name, onCapturePng() ?? undefined)
    setSavingAs(false)
    setSaveAsName('')
  }

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })

  const saveStatusText = isAutoSaving
    ? t('projectsPanel.saving')
    : hasUnsavedChanges
      ? autoSaveEnabled
        ? t('projectsPanel.pending')
        : t('projectsPanel.unsaved')
      : autosavedAt
        ? t('projectsPanel.autosaved', { time: formatTime(autosavedAt) })
        : lastSavedAt
          ? t('projectsPanel.saved', { time: formatTime(lastSavedAt) })
          : autoSaveEnabled
            ? t('projectsPanel.enabled')
            : t('projectsPanel.synced')

  return (
    <div className="space-y-4">
      {/* Section 1: Save, Auto-Save & Save-As */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-[#2E2B26]">{t('projectsPanel.currentProject')}</span>
          <span
            className={hasUnsavedChanges && !isAutoSaving ? 'text-[#9A6B16]' : 'text-[#2F6F5B]'}
          >
            {saveStatusText}
          </span>
        </div>

        <label className="flex items-center justify-between gap-2 rounded-md bg-[#F7F4ED] px-2 py-1.5 text-[11px] text-[#4C4740] cursor-pointer">
          <div>
            <div className="font-medium text-[#2A2723]">{t('projectsPanel.auto')}</div>
            <div className="text-[10px] text-[#7D756A]">{t('projectsPanel.hint')}</div>
          </div>
          <input
            type="checkbox"
            aria-label={t('projectsPanel.enable')}
            checked={autoSaveEnabled}
            onChange={(e) => setAutoSaveEnabled(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#3D7A68] cursor-pointer shrink-0"
          />
        </label>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void saveCurrentProject(onCapturePng() ?? undefined)}
            className="flex items-center justify-center gap-1 rounded-md border border-[#3D7A68] bg-[#3D7A68] px-2 py-1.5 text-[11px] font-medium text-white hover:bg-[#326757]"
          >
            <Save className="h-3 w-3" />
            {t('projectsPanel.save')}
          </button>
          <button
            type="button"
            onClick={() => {
              setSaveAsName(t('projectsPanel.copyTitle', { title: projectTitle(doc.meta.title) }))
              setSavingAs((v) => !v)
            }}
            className="flex items-center justify-center gap-1 rounded-md border border-[#D8D0C0] bg-[#FAF8F3] px-2 py-1.5 text-[11px] font-medium text-[#4C4740] hover:bg-[#EFEAE0]"
          >
            <CopyPlus className="h-3 w-3" />
            {t('projectsPanel.copy')}
          </button>
        </div>

        {savingAs && (
          <div className="pt-1 flex items-center gap-1">
            <input
              type="text"
              aria-label={t('projectsPanel.name')}
              value={saveAsName}
              onChange={(e) => setSaveAsName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSaveAsSubmit()
                else if (e.key === 'Escape') setSavingAs(false)
              }}
              placeholder={t('projectsPanel.placeholder')}
              className="flex-1 min-w-0 rounded border border-[#3D7A68] bg-white px-2 py-1 text-xs focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSaveAsSubmit()}
              aria-label={t('projectsPanel.confirm')}
              className="rounded bg-[#3D7A68] p-1 text-white hover:bg-[#326757]"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSavingAs(false)}
              aria-label={t('projectsPanel.cancelCopy')}
              className="rounded border border-[#D8D0C0] p-1 text-[#6D665C] hover:bg-[#F4EFE6]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Section 2: Starter Templates & JSON Import */}
      <div className="space-y-2 border-t border-[#E6DFD1] pt-3">
        <div className="text-[11px] font-medium text-[#7B746A]">
          {t('projectsPanel.templates', { total: STARTER_TEMPLATES.length })}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {STARTER_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => loadTemplate(tpl.id)}
              className="rounded-lg border border-[#DDD5C5] bg-white p-2 text-left text-xs hover:border-[#3D7A68]"
            >
              <div className="font-medium text-[#2A2723] truncate">
                {t(`template.${tpl.id}.name`)}
              </div>
              <div className="text-[10px] text-[#867E72] mt-0.5 truncate">
                {t(`template.${tpl.id}.subtitle`)}
              </div>
            </button>
          ))}
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleImportJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-1.5 rounded-md border border-dashed border-[#BEB5A4] bg-white/70 py-2 text-xs text-[#544E46] hover:border-[#3D7A68] hover:text-[#2B6251]"
          >
            <Upload className="h-3.5 w-3.5" />
            {t('projectsPanel.import')}
          </button>
        </div>
      </div>

      {/* Section 3: Local IndexedDB Saved Projects */}
      <div className="space-y-2 border-t border-[#E6DFD1] pt-3">
        <div className="text-[11px] font-medium text-[#7B746A]">
          {t('projectsPanel.local', { total: savedProjects.length })}
        </div>

        {savedProjects.length > 0 && (
          <div className="relative">
            <Search className="h-3 w-3 text-[#8A8276] absolute left-2 top-2" />
            <input
              type="text"
              value={projectQuery}
              onChange={(e) => setProjectQuery(e.target.value)}
              placeholder={t('projectsPanel.search')}
              className="w-full rounded border border-[#DDD5C5] bg-white pl-7 pr-2 py-1 text-[11px] focus:border-[#3D7A68] focus:outline-none"
            />
          </div>
        )}

        {savedProjects.length === 0 ? (
          <p className="text-xs text-[#91897D]">{t('projectsPanel.empty')}</p>
        ) : filteredProjects.length === 0 ? (
          <p className="text-xs text-[#91897D]">{t('projectsPanel.noResults', { projectQuery })}</p>
        ) : (
          filteredProjects.map((proj) => {
            const isCurrent = proj.id === doc.meta.id
            const isRenaming = renamingProjId === proj.id
            const isConfirmingDelete = confirmDeleteProjId === proj.id
            const roomCount = proj.roomCount ?? proj.document.floorplan.rooms.length
            const itemCount = proj.itemCount ?? proj.document.items.length

            return (
              <div
                key={proj.id}
                className={`rounded-lg border bg-white overflow-hidden ${
                  isCurrent ? 'border-[#3D7A68]' : 'border-[#E2DACB]'
                }`}
              >
                {proj.thumbnailDataUrl && (
                  <button
                    type="button"
                    onClick={() => openSavedProject(proj)}
                    className="block w-full border-b border-[#EFEAE0]"
                  >
                    <img
                      src={proj.thumbnailDataUrl}
                      alt={projectTitle(proj.title)}
                      className="h-24 w-full object-cover"
                    />
                  </button>
                )}
                <div className="p-2 space-y-1.5">
                  {isRenaming ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        aria-label={t('projectsPanel.renameLabel')}
                        value={renamingProjName}
                        onChange={(e) => setRenamingProjName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            void renameSavedProject(proj.id, renamingProjName)
                            setRenamingProjId(null)
                          } else if (e.key === 'Escape') {
                            setRenamingProjId(null)
                          }
                        }}
                        className="flex-1 min-w-0 rounded border border-[#3D7A68] px-1.5 py-0.5 text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={t('projectsPanel.confirmRename')}
                        onClick={() => {
                          void renameSavedProject(proj.id, renamingProjName)
                          setRenamingProjId(null)
                        }}
                        className="rounded bg-[#3D7A68] p-1 text-white"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => openSavedProject(proj)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-[#2A2723] truncate">
                            {projectTitle(proj.title)}
                          </span>
                          {isCurrent && (
                            <span className="shrink-0 rounded bg-[#EDF6F2] px-1 text-[9px] font-medium text-[#2B6251]">
                              {t('projectsPanel.current')}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#7D756A] mt-0.5">
                          {proj.areaSqm !== undefined ? `${proj.areaSqm}㎡ · ` : ''}
                          {roomCount} {t('projectsPanel.rooms')} {itemCount}{' '}
                          {t('projectsPanel.items')}
                        </div>
                        <div className="text-[10px] text-[#9A9286]">
                          {new Date(proj.updatedAt).toLocaleString(i18n.language)}
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void duplicateSavedProject(proj.id)}
                          className="p-1 text-[#999084] hover:text-[#2B6251]"
                          title={t('projectsPanel.duplicate')}
                          aria-label={t('projectsPanel.duplicateNamed', {
                            title: projectTitle(proj.title),
                          })}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingProjId(proj.id)
                            setRenamingProjName(proj.title)
                            setConfirmDeleteProjId(null)
                          }}
                          className="p-1 text-[#999084] hover:text-[#2A2723]"
                          title={t('projectsPanel.rename')}
                          aria-label={t('projectsPanel.renameNamed', {
                            title: projectTitle(proj.title),
                          })}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteProjId(isConfirmingDelete ? null : proj.id)
                          }
                          className="p-1 text-[#999084] hover:text-[#B53D3D]"
                          title={t('projectsPanel.delete')}
                          aria-label={t('projectsPanel.deleteNamed', {
                            title: projectTitle(proj.title),
                          })}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {isConfirmingDelete && (
                    <div className="flex items-center justify-between gap-2 rounded bg-[#FDF2F2] border border-[#E6B8B8] px-2 py-1 text-[11px] text-[#8E2B2B]">
                      <span>{t('projectsPanel.deletePrompt')}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProjId(null)}
                          className="rounded border border-[#D8D0C0] bg-white px-1.5 py-0.5 text-[10px] text-[#524C44]"
                        >
                          {t('projectsPanel.cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteProjId(null)
                            void removeSavedProject(proj.id)
                          }}
                          className="rounded bg-[#B53D3D] px-1.5 py-0.5 text-[10px] font-medium text-white"
                        >
                          {t('projectsPanel.confirmDelete')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
