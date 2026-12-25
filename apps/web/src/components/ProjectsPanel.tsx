import {
  Check,
  Copy,
  CopyPlus,
  GitBranch,
  GitCompare,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'
import { VariantCompareModal } from './VariantCompareModal.js'

interface ProjectsPanelProps {
  onCapturePng: () => string | null
}

export function ProjectsPanel({ onCapturePng }: ProjectsPanelProps) {
  const {
    doc,
    variants,
    savedProjects,
    hasUnsavedChanges,
    autosavedAt,
    lastSavedAt,
    loadTemplate,
    importProjectDocument,
    saveCurrentProject,
    saveProjectAsCopy,
    openSavedProject,
    renameSavedProject,
    duplicateSavedProject,
    removeSavedProject,
    createVariant,
    switchVariant,
    renameVariant,
    deleteVariant,
    showToast,
  } = useStudioStore()

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [projectQuery, setProjectQuery] = useState('')
  const [savingAs, setSavingAs] = useState(false)
  const [saveAsName, setSaveAsName] = useState('')

  const [creatingVariant, setCreatingVariant] = useState(false)
  const [newVariantName, setNewVariantName] = useState('')
  const [newVariantClear, setNewVariantClear] = useState(false)
  const [editingVariantId, setEditingVariantId] = useState<string | null>(null)
  const [editingVariantName, setEditingVariantName] = useState('')
  const [compareOpen, setCompareOpen] = useState(false)

  const [renamingProjId, setRenamingProjId] = useState<string | null>(null)
  const [renamingProjName, setRenamingProjName] = useState('')
  const [confirmDeleteProjId, setConfirmDeleteProjId] = useState<string | null>(null)

  const filteredProjects = useMemo(() => {
    const q = projectQuery.trim().toLowerCase()
    if (!q) return savedProjects
    return savedProjects.filter((p) => p.title.toLowerCase().includes(q))
  }, [savedProjects, projectQuery])

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      importProjectDocument(parsed, file.name)
    } catch (err) {
      showToast(`导入失败：${err instanceof Error ? err.message : 'JSON 格式无效'}`)
    } finally {
      e.target.value = ''
    }
  }

  const handleCreateVariantSubmit = () => {
    const name = newVariantName.trim() || `方案 ${variants.length + 1}`
    if (createVariant(name, newVariantClear)) {
      setCreatingVariant(false)
      setNewVariantName('')
      setNewVariantClear(false)
    }
  }

  const handleSaveAsSubmit = async () => {
    const name = saveAsName.trim() || `${doc.meta.title} 副本`
    await saveProjectAsCopy(name, onCapturePng() ?? undefined)
    setSavingAs(false)
    setSaveAsName('')
  }

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

  return (
    <div className="space-y-4">
      {/* Section 1: Save & Save-As */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-[#2E2B26]">当前工程</span>
          <span className={hasUnsavedChanges ? 'text-[#9A6B16]' : 'text-[#2F6F5B]'}>
            {hasUnsavedChanges
              ? autosavedAt
                ? `已自动暂存 ${formatTime(autosavedAt)}`
                : '有未保存修改'
              : lastSavedAt
                ? `已保存 ${formatTime(lastSavedAt)}`
                : '已同步'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void saveCurrentProject(onCapturePng() ?? undefined)}
            className="flex items-center justify-center gap-1 rounded-md border border-[#3D7A68] bg-[#3D7A68] px-2 py-1.5 text-[11px] font-medium text-white hover:bg-[#326757]"
          >
            <Save className="h-3 w-3" />
            保存当前
          </button>
          <button
            type="button"
            onClick={() => {
              setSaveAsName(`${doc.meta.title} 副本`)
              setSavingAs((v) => !v)
            }}
            className="flex items-center justify-center gap-1 rounded-md border border-[#D8D0C0] bg-[#FAF8F3] px-2 py-1.5 text-[11px] font-medium text-[#4C4740] hover:bg-[#EFEAE0]"
          >
            <CopyPlus className="h-3 w-3" />
            另存为副本
          </button>
        </div>

        {savingAs && (
          <div className="pt-1 flex items-center gap-1">
            <input
              type="text"
              aria-label="另存为方案名称"
              value={saveAsName}
              onChange={(e) => setSaveAsName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSaveAsSubmit()
                else if (e.key === 'Escape') setSavingAs(false)
              }}
              placeholder="输入新方案名称..."
              className="flex-1 min-w-0 rounded border border-[#3D7A68] bg-white px-2 py-1 text-xs focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSaveAsSubmit()}
              aria-label="确认另存为"
              className="rounded bg-[#3D7A68] p-1 text-white hover:bg-[#326757]"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSavingAs(false)}
              aria-label="取消另存为"
              className="rounded border border-[#D8D0C0] p-1 text-[#6D665C] hover:bg-[#F4EFE6]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Section 2: Design Variants */}
      <div className="space-y-2 border-t border-[#E6DFD1] pt-3">
        <div className="flex items-center justify-between gap-1">
          <span className="flex items-center gap-1 text-xs font-semibold text-[#2E2B26]">
            <GitBranch className="h-3.5 w-3.5 text-[#3D7A68]" />
            方案分支 ({variants.length})
          </span>
          <div className="flex items-center gap-1">
            {variants.length >= 2 && (
              <button
                type="button"
                onClick={() => setCompareOpen(true)}
                className="flex items-center gap-1 rounded border border-[#3D7A68]/50 bg-[#EDF6F2] px-1.5 py-0.5 text-[11px] font-medium text-[#2B6251] hover:bg-[#DCEEE6]"
              >
                <GitCompare className="h-3 w-3" />
                对比合并
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setNewVariantName(`方案 ${variants.length + 1}`)
                setCreatingVariant((v) => !v)
              }}
              className="flex items-center gap-0.5 rounded border border-[#D8D0C0] bg-white px-1.5 py-0.5 text-[11px] text-[#3D7A68] hover:bg-[#EDF6F2]"
            >
              <Plus className="h-3 w-3" />
              新建分支
            </button>
          </div>
        </div>

        {creatingVariant && (
          <div className="rounded-lg border border-[#B6D5C8] bg-[#EDF6F2]/70 p-2.5 space-y-2">
            <input
              type="text"
              aria-label="新分支名称"
              value={newVariantName}
              onChange={(e) => setNewVariantName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateVariantSubmit()
                else if (e.key === 'Escape') setCreatingVariant(false)
              }}
              placeholder="例如：大客厅办公版"
              className="w-full rounded border border-[#B6D5C8] bg-white px-2 py-1 text-xs focus:border-[#3D7A68] focus:outline-none"
            />
            <div className="flex items-center gap-3 text-[11px] text-[#4C4740]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="radio"
                  name="variant-mode"
                  checked={!newVariantClear}
                  onChange={() => setNewVariantClear(false)}
                  className="accent-[#3D7A68]"
                />
                克隆当前软装
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="radio"
                  name="variant-mode"
                  checked={newVariantClear}
                  onChange={() => setNewVariantClear(true)}
                  className="accent-[#3D7A68]"
                />
                从毛坯开始
              </label>
            </div>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setCreatingVariant(false)}
                className="rounded border border-[#D8D0C0] bg-white px-2 py-1 text-[11px] text-[#5B544B]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleCreateVariantSubmit}
                className="rounded bg-[#3D7A68] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#326757]"
              >
                创建并切换
              </button>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          {variants.map((v) => {
            const isEditing = editingVariantId === v.id
            return (
              <div
                key={v.id}
                className={`rounded-lg border px-2.5 py-2 transition ${
                  v.isActive
                    ? 'border-[#3D7A68] bg-[#EDF6F2]/75'
                    : 'border-[#E2DACB] bg-white hover:border-[#BEB4A1]'
                }`}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      aria-label="编辑分支名称"
                      value={editingVariantName}
                      onChange={(e) => setEditingVariantName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          renameVariant(v.id, editingVariantName)
                          setEditingVariantId(null)
                        } else if (e.key === 'Escape') {
                          setEditingVariantId(null)
                        }
                      }}
                      className="flex-1 min-w-0 rounded border border-[#3D7A68] bg-white px-1.5 py-0.5 text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="保存分支名称"
                      onClick={() => {
                        renameVariant(v.id, editingVariantName)
                        setEditingVariantId(null)
                      }}
                      className="rounded bg-[#3D7A68] p-1 text-white"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!v.isActive) switchVariant(v.id)
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-[#2A2723] truncate">
                          {v.name}
                        </span>
                        {v.isActive && (
                          <span className="shrink-0 rounded bg-[#3D7A68] px-1 py-0.2 text-[9px] font-medium text-white">
                            当前
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#7D756A]">
                        {v.itemCount} 件家具 ·{' '}
                        {v.errorCount > 0 ? (
                          <span className="text-[#A83838]">{v.errorCount} 冲突</span>
                        ) : v.warningCount > 0 ? (
                          <span className="text-[#9A6B16]">{v.warningCount} 提示</span>
                        ) : (
                          <span className="text-[#2F6F5B]">体检通过</span>
                        )}
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        title="重命名分支"
                        aria-label={`重命名分支 ${v.name}`}
                        onClick={() => {
                          setEditingVariantId(v.id)
                          setEditingVariantName(v.name)
                        }}
                        className="p-1 text-[#8B8377] hover:text-[#2A2723]"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      {variants.length > 1 && (
                        <button
                          type="button"
                          title="删除分支"
                          aria-label={`删除分支 ${v.name}`}
                          onClick={() => deleteVariant(v.id)}
                          className="p-1 text-[#8B8377] hover:text-[#B53D3D]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Section 3: Starter Templates & JSON Import */}
      <div className="space-y-2 border-t border-[#E6DFD1] pt-3">
        <div className="text-[11px] font-medium text-[#7B746A]">内置起稿模板</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => loadTemplate('studio')}
            className="rounded-lg border border-[#DDD5C5] bg-white p-2 text-left text-xs hover:border-[#3D7A68]"
          >
            <div className="font-medium text-[#2A2723]">45㎡ 一居示范</div>
            <div className="text-[10px] text-[#867E72] mt-0.5">起居室 + 静谧主卧</div>
          </button>
          <button
            type="button"
            onClick={() => loadTemplate('blank')}
            className="rounded-lg border border-[#DDD5C5] bg-white p-2 text-left text-xs hover:border-[#3D7A68]"
          >
            <div className="font-medium text-[#2A2723]">空白标准房</div>
            <div className="text-[10px] text-[#867E72] mt-0.5">5m × 4m 毛坯起点</div>
          </button>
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
            导入 .traceroom.json 方案
          </button>
        </div>
      </div>

      {/* Section 4: Local IndexedDB Saved Projects */}
      <div className="space-y-2 border-t border-[#E6DFD1] pt-3">
        <div className="text-[11px] font-medium text-[#7B746A]">
          本地已保存方案 ({savedProjects.length})
        </div>

        {savedProjects.length > 0 && (
          <div className="relative">
            <Search className="h-3 w-3 text-[#8A8276] absolute left-2 top-2" />
            <input
              type="text"
              value={projectQuery}
              onChange={(e) => setProjectQuery(e.target.value)}
              placeholder="搜索已保存方案..."
              className="w-full rounded border border-[#DDD5C5] bg-white pl-7 pr-2 py-1 text-[11px] focus:border-[#3D7A68] focus:outline-none"
            />
          </div>
        )}

        {savedProjects.length === 0 ? (
          <p className="text-xs text-[#91897D]">
            点击顶部「保存」或按 Ctrl+S 即可将方案离线存入 IndexedDB。
          </p>
        ) : filteredProjects.length === 0 ? (
          <p className="text-xs text-[#91897D]">没有匹配「{projectQuery}」的本地方案。</p>
        ) : (
          filteredProjects.map((proj) => {
            const isCurrent = proj.id === doc.meta.id
            const isRenaming = renamingProjId === proj.id
            const isConfirmingDelete = confirmDeleteProjId === proj.id
            const roomCount = proj.roomCount ?? proj.document.floorplan.rooms.length
            const itemCount = proj.itemCount ?? proj.document.items.length
            const variantCount = proj.variantCount ?? proj.document.variants?.length ?? 1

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
                      alt={proj.title}
                      className="h-24 w-full object-cover"
                    />
                  </button>
                )}
                <div className="p-2 space-y-1.5">
                  {isRenaming ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        aria-label="重命名本地方案"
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
                        aria-label="确认重命名方案"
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
                            {proj.title}
                          </span>
                          {isCurrent && (
                            <span className="shrink-0 rounded bg-[#EDF6F2] px-1 text-[9px] font-medium text-[#2B6251]">
                              当前
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#7D756A] mt-0.5">
                          {proj.areaSqm !== undefined ? `${proj.areaSqm}㎡ · ` : ''}
                          {roomCount} 房间 · {itemCount} 家具
                          {variantCount > 1 ? ` · ${variantCount} 分支` : ''}
                        </div>
                        <div className="text-[10px] text-[#9A9286]">
                          {new Date(proj.updatedAt).toLocaleString()}
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void duplicateSavedProject(proj.id)}
                          className="p-1 text-[#999084] hover:text-[#2B6251]"
                          title="复制方案"
                          aria-label={`复制方案 ${proj.title}`}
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
                          title="重命名方案"
                          aria-label={`重命名方案 ${proj.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteProjId(isConfirmingDelete ? null : proj.id)
                          }
                          className="p-1 text-[#999084] hover:text-[#B53D3D]"
                          title="删除方案"
                          aria-label={`删除方案 ${proj.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {isConfirmingDelete && (
                    <div className="flex items-center justify-between gap-2 rounded bg-[#FDF2F2] border border-[#E6B8B8] px-2 py-1 text-[11px] text-[#8E2B2B]">
                      <span>确认永久删除此方案？</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProjId(null)}
                          className="rounded border border-[#D8D0C0] bg-white px-1.5 py-0.5 text-[10px] text-[#524C44]"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteProjId(null)
                            void removeSavedProject(proj.id)
                          }}
                          className="rounded bg-[#B53D3D] px-1.5 py-0.5 text-[10px] font-medium text-white"
                        >
                          确认删除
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

      <VariantCompareModal open={compareOpen} onClose={() => setCompareOpen(false)} />
    </div>
  )
}
