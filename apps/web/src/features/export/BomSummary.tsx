import { buildBomExportData, exportBomToCsv, exportBomToMarkdown } from '@traceroom/core'
import { Copy, FileSpreadsheet, FileText, Printer } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { itemName } from '../../i18n/scene.js'
import { downloadText } from '../../shared/download-text.js'
import { useStudioStore } from '../../store/use-studio-store.js'

export function BomSummary() {
  const { t } = useTranslation()
  const { doc, bom, setPrintPreviewOpen, showToast } = useStudioStore()
  const unit = doc.meta.unit
  const bomExport = useMemo(() => buildBomExportData(doc), [doc])
  return (
    <div className="space-y-2 border-t border-[#E6DFD1] pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#2E2B26]">{t('leftSidebar.bom')}</span>
        <span className="font-mono text-[10px] text-[#7D756A]">
          {t('leftSidebar.unit', { unit })}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md border border-[#E2DACB] bg-white p-2">
          <div className="text-[10px] text-[#837B70]">{t('leftSidebar.area')}</div>
          <div className="text-sm font-semibold font-mono text-[#2A2723]">
            {bom.totalFloorAreaSqm} ㎡
          </div>
        </div>
        <div className="rounded-md border border-[#E2DACB] bg-white p-2">
          <div className="text-[10px] text-[#837B70]">{t('leftSidebar.net')}</div>
          <div className="text-sm font-semibold font-mono text-[#2A2723]">
            {bom.totalNetWallAreaSqm} ㎡
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            downloadText(
              `${doc.meta.title || 'traceroom'}-BOM.csv`,
              exportBomToCsv(doc),
              'text/csv;charset=utf-8',
            )
            showToast(t('blueprintPrintSheet.csvDone'))
          }}
          className="flex items-center justify-center gap-1 rounded border border-[#D8D0C0] bg-white px-2 py-1.5 text-[11px] text-[#4C4740] hover:border-[#3D7A68] hover:text-[#2B6251]"
        >
          <FileSpreadsheet className="h-3 w-3" />
          {t('blueprintPrintSheet.csv')}
        </button>
        <button
          type="button"
          onClick={() => {
            downloadText(
              `${doc.meta.title || 'traceroom'}-BOM.md`,
              exportBomToMarkdown(doc),
              'text/markdown;charset=utf-8',
            )
            showToast(t('leftSidebar.mdDone'))
          }}
          className="flex items-center justify-center gap-1 rounded border border-[#D8D0C0] bg-white px-2 py-1.5 text-[11px] text-[#4C4740] hover:border-[#3D7A68] hover:text-[#2B6251]"
        >
          <FileText className="h-3 w-3" />
          {t('blueprintPrintSheet.md')}
        </button>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(exportBomToMarkdown(doc))
              .then(() => showToast(t('blueprintPrintSheet.copied')))
              .catch(() => showToast(t('leftSidebar.clipboard')))
          }}
          className="flex items-center justify-center gap-1 rounded border border-[#D8D0C0] bg-white px-2 py-1.5 text-[11px] text-[#4C4740] hover:border-[#3D7A68] hover:text-[#2B6251]"
        >
          <Copy className="h-3 w-3" />
          {t('leftSidebar.copy')}
        </button>
        <button
          type="button"
          onClick={() => setPrintPreviewOpen(true)}
          className="flex items-center justify-center gap-1 rounded border border-[#3D7A68] bg-[#EDF6F2] px-2 py-1.5 text-[11px] font-medium text-[#2B6251] hover:bg-[#DCEEE6]"
        >
          <Printer className="h-3 w-3" />
          {t('leftSidebar.print')}
        </button>
      </div>

      <div className="space-y-1">
        {bomExport.items.map((row) => (
          <div
            key={`${row.catalogId}-${row.name}`}
            className="rounded border border-[#E6DFD1] bg-white px-2 py-1.5 text-[11px] flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="font-medium text-[#2F2B26] truncate">{itemName(row)}</div>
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
  )
}
