import { CATALOG_ITEMS, type CatalogCategory, type CatalogItemDef } from '@traceroom/catalog'
import { formatLengthValue, isSurfaceHostItem } from '@traceroom/core'
import { AddOpeningInputSchema } from '@traceroom/schema'
import { Plus, Search } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudioStore } from '../../store/use-studio-store.js'

const CATEGORY_LABELS: Record<'all' | CatalogCategory, string> = {
  all: 'leftSidebar.all',
  living: 'leftSidebar.living',
  bedroom: 'leftSidebar.bedroom',
  dining: 'leftSidebar.dining',
  study: 'leftSidebar.study',
  kitchen_bath: 'leftSidebar.kitchenBath',
  decor: 'leftSidebar.decor',
  openings: 'leftSidebar.openings',
  structure: 'leftSidebar.structure',
}

const PLACEMENT_BADGES: Partial<Record<CatalogItemDef['placementType'], string>> = {
  surface: 'leftSidebar.surface',
  wall_mounted: 'leftSidebar.mounted',
  corner: 'leftSidebar.corner',
  floor_mat: 'leftSidebar.mat',
}

export function CatalogPanel({
  category,
  setCategory,
  query,
  setQuery,
}: {
  category: 'all' | CatalogCategory
  setCategory: (v: 'all' | CatalogCategory) => void
  query: string
  setQuery: (v: string) => void
}) {
  const { t } = useTranslation()
  const { doc, tool, selectedRoomId, selectedItemId, setTool, showToast } = useStudioStore()
  const unit = doc.meta.unit
  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase()
    return CATALOG_ITEMS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !t(`catalog.${item.id}.name`).toLowerCase().includes(q) &&
        !item.id.toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [category, query, t])

  const handleSelectCatalogItem = (def: CatalogItemDef) => {
    if (typeof tool === 'object' && tool.catalogId === def.id) {
      setTool('select')
      return
    }

    if (def.placementType === 'in_wall' || def.placementType === 'in_wall_floor') {
      if (!doc.floorplan.walls.length) {
        showToast(t('leftSidebar.drawFirst'))
        return
      }
      setTool({ kind: 'opening', catalogId: AddOpeningInputSchema.shape.catalogId.parse(def.id) })
      return
    }

    if (def.placementType === 'surface') {
      const tables = doc.items.filter(isSurfaceHostItem)
      if (tables.length === 0) {
        showToast(t('leftSidebar.surfaceFirst'))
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
    <>
      <div className="relative">
        <Search className="h-3.5 w-3.5 text-[#8A8276] absolute left-2.5 top-2.5" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('leftSidebar.search', { total: CATALOG_ITEMS.length })}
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
            {t(CATEGORY_LABELS[cat])}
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
                {t(`catalog.${item.id}.name`)}
              </span>
              <Plus className="h-3.5 w-3.5 shrink-0 text-[#9B9387] group-hover:text-[#3D7A68]" />
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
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
                        backgroundColor: item.defaultColors.secondary ?? item.defaultColors.frame,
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
                  {t(PLACEMENT_BADGES[item.placementType] ?? '')}
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
    </>
  )
}
