import { CATALOG_ITEMS, type CatalogCategory, type CatalogItemDef } from '@traceroom/catalog'
import {
  buildBomExportData,
  exportBomToCsv,
  exportBomToMarkdown,
  formatLength,
  formatLengthValue,
  isSurfaceHostItem,
} from '@traceroom/core'
import { isWallDrawTool } from '@traceroom/renderer'
import { AddOpeningInputSchema, type FloorPattern, type RoomRole } from '@traceroom/schema'
import {
  AlertCircle,
  AlertTriangle,
  Armchair,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Home,
  Image as ImageIcon,
  MousePointer2,
  PanelLeftClose,
  PenLine,
  Plus,
  Printer,
  Ruler,
  Search,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'
import { ProjectsPanel } from './ProjectsPanel.js'

const CATEGORY_LABELS: Record<'all' | CatalogCategory, string> = {
  all: '全部',
  living: '客厅',
  bedroom: '卧室',
  dining: '餐厅',
  study: '书房',
  kitchen_bath: '厨卫',
  decor: '软装',
  openings: '门窗',
  structure: '结构',
}

const PLACEMENT_BADGES: Partial<Record<CatalogItemDef['placementType'], string>> = {
  surface: '台面',
  wall_mounted: '壁挂',
  corner: '转角',
  floor_mat: '地垫',
}

const FLOOR_SWATCHES = ['#EFE7DA', '#F4EFE6', '#E5E0D5', '#E7ECE6', '#E8E3DC', '#DFE4E8']
const WALL_SWATCHES = ['#F7F4ED', '#FFFFFF', '#ECE9E1', '#E3EAE4', '#EAE4DF', '#E2E7EC']

const ROOM_ROLES: Array<{ value: RoomRole; label: string }> = [
  { value: 'living_room', label: '起居客厅' },
  { value: 'bedroom', label: '卧室' },
  { value: 'study', label: '书房' },
  { value: 'dining', label: '餐厅' },
  { value: 'kitchen', label: '厨房' },
  { value: 'bathroom', label: '卫生间' },
  { value: 'balcony', label: '阳台' },
  { value: 'hallway', label: '玄关过道' },
  { value: 'storage', label: '储藏室' },
  { value: 'other', label: '其他空间' },
]

interface LeftSidebarProps {
  onCapturePng: () => string | null
}

export function LeftSidebar({ onCapturePng }: LeftSidebarProps) {
  const {
    engine,
    doc,
    issues,
    bom,
    tool,
    leftTab,
    leftSidebarCollapsed,
    underlay,
    selectedRoomId,
    selectedItemId,
    setTool,
    setLeftTab,
    setUnderlayPanelOpen,
    setPrintPreviewOpen,
    toggleLeftSidebar,
    setSelectedItemId,
    setSelectedRoomId,
    refreshProjects,
    showToast,
  } = useStudioStore()

  const [category, setCategory] = useState<'all' | CatalogCategory>('all')
  const [query, setQuery] = useState('')
  const unit = doc.meta.unit
  const bomExport = useMemo(() => buildBomExportData(doc), [doc])

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  useEffect(() => {
    if (leftTab === 'projects') {
      void refreshProjects().catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : '读取本地项目失败')
      })
    }
  }, [refreshProjects, leftTab, showToast])

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase()
    return CATALOG_ITEMS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false
      if (q && !item.name.toLowerCase().includes(q) && !item.id.toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [category, query])

  const handleSelectCatalogItem = (def: CatalogItemDef) => {
    if (typeof tool === 'object' && tool.catalogId === def.id) {
      setTool('select')
      return
    }

    if (def.placementType === 'in_wall' || def.placementType === 'in_wall_floor') {
      if (!doc.floorplan.walls.length) {
        showToast('请先绘制墙体再添加门窗')
        return
      }
      setTool({ kind: 'opening', catalogId: AddOpeningInputSchema.shape.catalogId.parse(def.id) })
      return
    }

    if (def.placementType === 'surface') {
      const tables = doc.items.filter(isSurfaceHostItem)
      if (tables.length === 0) {
        showToast('请先放置并选中书桌、床头柜、茶几、餐桌或矮柜等台面')
        return
      }
      const selectedHost = tables.find((i) => i.id === selectedItemId)
      const inRoom = tables.filter((i) => !selectedRoomId || i.roomId === selectedRoomId)
      const preferredSurfaceHostId =
        selectedHost?.id ?? (inRoom.length === 1 ? inRoom[0]?.id : undefined)
      setTool({
        kind: 'item',
        catalogId: def.id,
        ...(preferredSurfaceHostId ? { preferredSurfaceHostId } : {}),
      })
      return
    }

    setTool({ kind: 'item', catalogId: def.id })
  }

  return (
    <aside
      aria-label="左侧工具与素材栏"
      className={`${leftSidebarCollapsed ? 'hidden' : 'flex'} w-72 shrink-0 border-r border-[#DED7C8] bg-[#FBF9F4] flex-col overflow-hidden select-none`}
    >
      {/* Interaction Tool Bar */}
      <div className="p-2 border-b border-[#E6DFD1] flex items-center gap-1">
        <button
          type="button"
          onClick={() => setTool('select')}
          title="选择 / 拖拽 (Esc)"
          className={`flex-1 flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition ${
            tool === 'select'
              ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251]'
              : 'border-[#D8D0C0] bg-white text-[#524C44] hover:bg-[#F4EFE6]'
          }`}
        >
          <MousePointer2 className="h-3.5 w-3.5 shrink-0" />
          选择
        </button>
        <button
          type="button"
          onClick={() => {
            setTool('draw_wall')
            showToast(
              '已切至 2D 画墙模式：连续点击绘制折线并自动闭合，双击终点、右键或按 Enter 结束，Esc 退出',
            )
          }}
          className={`flex-1 flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition ${
            isWallDrawTool(tool)
              ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251]'
              : 'border-[#D8D0C0] bg-white text-[#524C44] hover:bg-[#F4EFE6]'
          }`}
        >
          <PenLine className="h-3.5 w-3.5 shrink-0" />
          绘制墙体
        </button>
        <button
          type="button"
          onClick={() => setTool(tool === 'measure' ? 'select' : 'measure')}
          title="标尺测量工具 (M)"
          aria-pressed={tool === 'measure'}
          className={`flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition ${
            tool === 'measure'
              ? 'border-[#3D7A68] bg-[#EDF6F2] text-[#2B6251]'
              : 'border-[#D8D0C0] bg-white text-[#524C44] hover:bg-[#F4EFE6]'
          }`}
        >
          <Ruler className="h-3.5 w-3.5 shrink-0" />
          测量
        </button>
        <button
          type="button"
          onClick={toggleLeftSidebar}
          title="折叠左侧栏 ([)"
          aria-label="折叠左侧栏"
          className="shrink-0 rounded-md border border-[#D8D0C0] bg-white p-1.5 text-[#6D665C] hover:bg-[#F4EFE6] hover:text-[#2A2723]"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Tab Strip */}
      <div className="grid grid-cols-4 border-b border-[#E6DFD1] bg-[#F4EFE6] text-[11px] font-medium">
        {[
          { id: 'catalog' as const, label: '家具库', icon: Armchair },
          { id: 'rooms' as const, label: '房间', icon: Home },
          { id: 'audit' as const, label: '体检', icon: ClipboardList },
          { id: 'projects' as const, label: '项目', icon: FolderOpen },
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
          <>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#8A8276] absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`搜索 ${CATALOG_ITEMS.length} 种白描家具或门窗...`}
                className="w-full rounded-md border border-[#DDD5C5] bg-white pl-8 pr-2.5 py-1.5 text-xs focus:border-[#3D7A68] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(Object.keys(CATEGORY_LABELS) as Array<'all' | CatalogCategory>).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full px-2 py-0.5 text-[11px] transition ${
                    category === cat
                      ? 'bg-[#2E2B26] text-white'
                      : 'bg-[#EFEAE0] text-[#5B544B] hover:bg-[#E4DDD0]'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {filteredCatalog.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectCatalogItem(item)}
                  aria-pressed={typeof tool === 'object' && tool.catalogId === item.id}
                  className="group rounded-lg border border-[#E2DACB] bg-white p-2.5 text-left hover:border-[#3D7A68] hover:shadow-xs transition aria-pressed:bg-[#EDF6F2] aria-pressed:border-[#3D7A68]"
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs font-medium text-[#2F2B26] group-hover:text-[#2B6251]">
                      {item.name}
                    </span>
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[#9B9387] group-hover:text-[#3D7A68]" />
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="inline-flex shrink-0 overflow-hidden rounded-xs border border-[#5B544B]/40">
                        <span
                          className="inline-block h-2.5 w-2.5"
                          style={{ backgroundColor: item.defaultColors.primary }}
                        />
                        {(item.defaultColors.secondary ?? item.defaultColors.frame) && (
                          <span
                            className="inline-block h-2.5 w-1.5"
                            style={{
                              backgroundColor:
                                item.defaultColors.secondary ?? item.defaultColors.frame,
                            }}
                          />
                        )}
                      </span>
                      <span className="text-[10px] tracking-tight text-[#837B70] whitespace-nowrap">
                        {formatLengthValue(item.defaultDimensions.width, unit)}×
                        {formatLengthValue(
                          item.category === 'openings'
                            ? item.defaultDimensions.height
                            : item.defaultDimensions.depth,
                          unit,
                        )}
                        {PLACEMENT_BADGES[item.placementType] ? '' : unit}
                      </span>
                    </div>
                    {PLACEMENT_BADGES[item.placementType] && (
                      <span className="shrink-0 rounded bg-[#F3EEE4] px-1 py-0.5 text-[9px] leading-none text-[#787066]">
                        {PLACEMENT_BADGES[item.placementType]}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {leftTab === 'rooms' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-[#DCD4C4] bg-white p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#2A2723]">
                  <ImageIcon className="h-3.5 w-3.5 text-[#3D7A68]" />
                  <span>2D 户型底图描图</span>
                </div>
                <div className="mt-0.5 text-[10px] text-[#837B70] truncate">
                  {underlay
                    ? `已载入 · 约 ${formatLengthValue(Math.round(underlay.naturalWidth * underlay.cmPerPixel), unit)}×${formatLength(Math.round(underlay.naturalHeight * underlay.cmPerPixel), unit)}`
                    : '上传户型截图并两点标定比例尺'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUnderlayPanelOpen(true)}
                className="shrink-0 rounded border border-[#3D7A68] bg-[#EDF6F2] px-2 py-1 text-[11px] font-medium text-[#2B6251] hover:bg-[#DCEEE6]"
              >
                {underlay ? '调整底图' : '上传底图'}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#4D473F]">
                已识别闭合空间 ({doc.floorplan.rooms.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  const maxX = Math.max(0, ...doc.floorplan.corners.map((c) => c.x))
                  engine.createRectRoom({
                    name: `新房间 ${doc.floorplan.rooms.length + 1}`,
                    role: 'study',
                    x: maxX,
                    y: 0,
                    widthCm: 340,
                    depthCm: 360,
                    clearExisting: false,
                  })
                  showToast('已拼接一个新的闭合房间')
                }}
                className="flex items-center gap-1 rounded border border-[#D8D0C0] bg-white px-2 py-1 text-[11px] text-[#3D7A68] hover:bg-[#EDF6F2]"
              >
                <Plus className="h-3 w-3" />
                拼接房间
              </button>
            </div>

            {doc.floorplan.rooms.map((room) => {
              const roomBom = bom.rooms.find((r) => r.roomId === room.id)
              const active = selectedRoomId === room.id
              return (
                <div
                  key={room.id}
                  className={`rounded-lg border p-2.5 space-y-2 transition ${
                    active
                      ? 'border-[#3D7A68] bg-white shadow-xs'
                      : 'border-[#E2DACB] bg-white/80 hover:border-[#BEB4A1]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      key={`${room.id}-${room.name}`}
                      type="text"
                      defaultValue={room.name}
                      aria-label={`房间名称 ${room.name}`}
                      onFocus={() => setSelectedRoomId(room.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.currentTarget.value = room.name
                          e.currentTarget.blur()
                        } else if (e.key === 'Enter') {
                          e.currentTarget.blur()
                        }
                      }}
                      onBlur={(e) => {
                        const trimmed = e.currentTarget.value.trim()
                        if (!trimmed) {
                          e.currentTarget.value = room.name
                          return
                        }
                        if (trimmed !== room.name) {
                          engine.updateRoomStyle({ roomId: room.id, name: trimmed })
                        }
                      }}
                      className="w-28 rounded px-1 py-0.5 text-xs font-medium text-[#2A2723] bg-transparent hover:bg-[#F3EEE4] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#3D7A68]"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedRoomId(room.id)}
                      className="text-[11px] font-mono text-[#6E675C] hover:text-[#3D7A68]"
                    >
                      {roomBom?.floorAreaSqm ?? 0} ㎡
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={room.role}
                      onChange={(e) =>
                        engine.updateRoomStyle({
                          roomId: room.id,
                          role: e.target.value as RoomRole,
                        })
                      }
                      className="rounded border border-[#E0D8C8] bg-[#FAF8F3] px-1.5 py-1 text-[11px]"
                    >
                      {ROOM_ROLES.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={room.floorPattern}
                      onChange={(e) =>
                        engine.updateRoomStyle({
                          roomId: room.id,
                          floorPattern: e.target.value as FloorPattern,
                        })
                      }
                      className="rounded border border-[#E0D8C8] bg-[#FAF8F3] px-1.5 py-1 text-[11px]"
                    >
                      <option value="wood_plank">木板细缝</option>
                      <option value="tile">地砖方格</option>
                      <option value="grid">图纸网格</option>
                      <option value="none">纯色无纹</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-[#837B70]">
                      <span>地面淡彩</span>
                      <div className="flex gap-1">
                        {FLOOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              engine.updateRoomStyle({ roomId: room.id, floorColor: hex })
                            }
                            className={`h-4 w-4 rounded-xs border ${
                              room.floorColor === hex
                                ? 'border-[#3D7A68] scale-110'
                                : 'border-[#C9C1B2]'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#837B70]">
                      <span>内墙淡彩</span>
                      <div className="flex gap-1">
                        {WALL_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              engine.updateRoomStyle({ roomId: room.id, wallColor: hex })
                            }
                            className="h-4 w-4 rounded-xs border border-[#C9C1B2] hover:scale-110 transition"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {leftTab === 'audit' && (
          <div className="space-y-4">
            {/* Spatial Validation Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#2E2B26]">空间确定性体检</span>
                <span className="text-[11px] text-[#7D756A]">{issues.length} 条记录</span>
              </div>

              {issues.length === 0 ? (
                <div className="rounded-lg border border-[#C5DDD3] bg-[#F1F8F5] p-3 flex items-center gap-2 text-xs text-[#2F6F5B]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>当前布局未检测到碰撞、穿墙、堵门或动线过窄问题。</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {issues.map((issue, idx) => (
                    <button
                      key={`${issue.code}-${idx}`}
                      type="button"
                      onClick={() => {
                        if (issue.itemIds[0]) setSelectedItemId(issue.itemIds[0])
                      }}
                      className={`w-full text-left rounded-lg border p-2.5 text-xs space-y-1 cursor-pointer transition ${
                        issue.severity === 'error'
                          ? 'border-[#E6B8B8] bg-[#FDF2F2] text-[#8E2B2B]'
                          : 'border-[#E9D3A3] bg-[#FDF9EC] text-[#7C5310]'
                      }`}
                    >
                      <div className="flex items-start gap-1.5 font-medium">
                        {issue.severity === 'error' ? (
                          <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                        )}
                        <span>{issue.message}</span>
                      </div>
                      {issue.suggestion && (
                        <p className="text-[11px] opacity-85 pl-5">{issue.suggestion}</p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* BOM Quantity Summary */}
            <div className="space-y-2 border-t border-[#E6DFD1] pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#2E2B26]">
                  装修算量与家具清单 (BOM)
                </span>
                <span className="font-mono text-[10px] text-[#7D756A]">单位 {unit}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md border border-[#E2DACB] bg-white p-2">
                  <div className="text-[10px] text-[#837B70]">套内地面面积</div>
                  <div className="text-sm font-semibold font-mono text-[#2A2723]">
                    {bom.totalFloorAreaSqm} ㎡
                  </div>
                </div>
                <div className="rounded-md border border-[#E2DACB] bg-white p-2">
                  <div className="text-[10px] text-[#837B70]">墙面净面积(扣洞)</div>
                  <div className="text-sm font-semibold font-mono text-[#2A2723]">
                    {bom.totalNetWallAreaSqm} ㎡
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    triggerDownload(
                      `${doc.meta.title || 'traceroom'}-BOM.csv`,
                      exportBomToCsv(doc),
                      'text/csv;charset=utf-8',
                    )
                    showToast('已导出 Excel 兼容 BOM 清单 (CSV)')
                  }}
                  className="flex items-center justify-center gap-1 rounded border border-[#D8D0C0] bg-white px-2 py-1.5 text-[11px] text-[#4C4740] hover:border-[#3D7A68] hover:text-[#2B6251]"
                >
                  <FileSpreadsheet className="h-3 w-3" />
                  导出 CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerDownload(
                      `${doc.meta.title || 'traceroom'}-BOM.md`,
                      exportBomToMarkdown(doc),
                      'text/markdown;charset=utf-8',
                    )
                    showToast('已导出 Markdown 算量清单')
                  }}
                  className="flex items-center justify-center gap-1 rounded border border-[#D8D0C0] bg-white px-2 py-1.5 text-[11px] text-[#4C4740] hover:border-[#3D7A68] hover:text-[#2B6251]"
                >
                  <FileText className="h-3 w-3" />
                  导出 MD
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(exportBomToMarkdown(doc))
                      .then(() => showToast('已复制 Markdown 清单到剪贴板'))
                      .catch(() => showToast('当前环境不允许访问剪贴板，请使用导出 MD'))
                  }}
                  className="flex items-center justify-center gap-1 rounded border border-[#D8D0C0] bg-white px-2 py-1.5 text-[11px] text-[#4C4740] hover:border-[#3D7A68] hover:text-[#2B6251]"
                >
                  <Copy className="h-3 w-3" />
                  复制 Markdown
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(true)}
                  className="flex items-center justify-center gap-1 rounded border border-[#3D7A68] bg-[#EDF6F2] px-2 py-1.5 text-[11px] font-medium text-[#2B6251] hover:bg-[#DCEEE6]"
                >
                  <Printer className="h-3 w-3" />
                  打印 / PDF
                </button>
              </div>

              <div className="space-y-1">
                {bomExport.items.map((row) => (
                  <div
                    key={`${row.catalogId}-${row.name}`}
                    className="rounded border border-[#E6DFD1] bg-white px-2 py-1.5 text-[11px] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#2F2B26] truncate">{row.name}</div>
                      <div className="text-[10px] text-[#8A8276] truncate">
                        {row.dimensionsList.join(' / ')}
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-[#EFEAE0] px-1.5 py-0.5 font-mono text-[10px]">
                      ×{row.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {leftTab === 'projects' && <ProjectsPanel onCapturePng={onCapturePng} />}
      </div>
    </aside>
  )
}
