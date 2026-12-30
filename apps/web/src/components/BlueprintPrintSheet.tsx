import {
  buildBomExportData,
  exportBomToCsv,
  exportBomToMarkdown,
  exportSceneToSvg,
} from '@traceroom/core'
import { Copy, FileSpreadsheet, FileText, Printer, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { itemName, projectTitle, roomName, roomRole, themeName } from '../i18n/scene.js'
import { useStudioStore } from '../store/use-studio-store.js'

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function SheetBody({
  svgUrl,
  bom,
  includeBom,
}: {
  svgUrl: string
  bom: ReturnType<typeof buildBomExportData>
  includeBom: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-5 text-[#24211D]">
      <div className="flex items-end justify-between border-b border-[#CFC7B7] pb-2">
        <div>
          <h1 className="text-lg font-bold tracking-tight">{projectTitle(bom.title)}</h1>
          <p className="text-xs text-[#6B645A]">
            {t('blueprintPrintSheet.heading', {
              unit: bom.unit,
              themeName: themeName(bom.themeName),
            })}
          </p>
        </div>
        <div className="text-right font-mono text-xs text-[#4C4740]">
          <div>{t('blueprintPrintSheet.floor', { totalFloorAreaSqm: bom.totalFloorAreaSqm })}</div>
          <div>
            {t('blueprintPrintSheet.wall', { totalNetWallAreaSqm: bom.totalNetWallAreaSqm })}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-[#DCD4C4] bg-white p-2 flex items-center justify-center">
        <img
          src={svgUrl}
          alt={t('blueprintPrintSheet.alt', { title: projectTitle(bom.title) })}
          className="max-h-[540px] print:max-h-[155mm] w-full object-contain"
        />
      </div>

      {includeBom && (
        <div className="space-y-4">
          {/* Rooms */}
          <section className="space-y-1.5">
            <h2 className="text-xs font-semibold tracking-wide text-[#2A2723]">
              {t('blueprintPrintSheet.rooms', { roomCount: bom.roomCount })}
            </h2>
            {bom.rooms.length === 0 ? (
              <p className="text-xs text-[#837B70]">{t('blueprintPrintSheet.emptyRooms')}</p>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-[#D8D0C0] bg-[#F4EFE6] text-left text-[#524C44]">
                    <th className="px-2.5 py-1.5 font-medium">{t('blueprintPrintSheet.room')}</th>
                    <th className="px-2.5 py-1.5 font-medium">{t('blueprintPrintSheet.role')}</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      {t('blueprintPrintSheet.area')}
                    </th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      {t('blueprintPrintSheet.netArea')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {bom.rooms.map((r) => (
                    <tr key={r.roomId} className="border-b border-[#EAE3D6]">
                      <td className="px-2.5 py-1.5 font-medium">{roomName(r.name)}</td>
                      <td className="px-2.5 py-1.5 text-[#686056]">{roomRole(r.roleLabel)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{r.floorAreaSqm}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{r.netWallAreaSqm}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* Openings */}
          {bom.openings.length > 0 && (
            <section className="space-y-1.5">
              <h2 className="text-xs font-semibold tracking-wide text-[#2A2723]">
                {t('blueprintPrintSheet.openings', { openingCount: bom.openingCount })}
              </h2>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-[#D8D0C0] bg-[#F4EFE6] text-left text-[#524C44]">
                    <th className="px-2.5 py-1.5 font-medium">
                      {t('blueprintPrintSheet.opening')}
                    </th>
                    <th className="px-2.5 py-1.5 font-medium">{t('blueprintPrintSheet.wallId')}</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      {t('blueprintPrintSheet.width', { unit: bom.unit })}
                    </th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      {t('blueprintPrintSheet.height', { unit: bom.unit })}
                    </th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      {t('blueprintPrintSheet.sill', { unit: bom.unit })}
                    </th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      {t('blueprintPrintSheet.depth', { unit: bom.unit })}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {bom.openings.map((op) => (
                    <tr key={op.id} className="border-b border-[#EAE3D6]">
                      <td className="px-2.5 py-1.5 font-medium">{itemName(op)}</td>
                      <td className="px-2.5 py-1.5 font-mono text-[#686056]">{op.wallId}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{op.widthLabel}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{op.heightLabel}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{op.sillHeightLabel}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{op.bayDepthLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Furniture BOM */}
          <section className="space-y-1.5">
            <h2 className="text-xs font-semibold tracking-wide text-[#2A2723]">
              {t('blueprintPrintSheet.items', { itemCount: bom.itemCount })}
            </h2>
            {bom.items.length === 0 ? (
              <p className="text-xs text-[#837B70]">{t('blueprintPrintSheet.emptyItems')}</p>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-[#D8D0C0] bg-[#F4EFE6] text-left text-[#524C44]">
                    <th className="px-2.5 py-1.5 font-medium">{t('blueprintPrintSheet.name')}</th>
                    <th className="px-2.5 py-1.5 font-medium">
                      {t('blueprintPrintSheet.catalogId')}
                    </th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      {t('blueprintPrintSheet.quantity')}
                    </th>
                    <th className="px-2.5 py-1.5 font-medium">
                      {t('blueprintPrintSheet.dimensions', { unit: bom.unit })}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {bom.items.map((row) => (
                    <tr key={`${row.catalogId}-${row.name}`} className="border-b border-[#EAE3D6]">
                      <td className="px-2.5 py-1.5 font-medium">{itemName(row)}</td>
                      <td className="px-2.5 py-1.5 font-mono text-[#686056]">{row.catalogId}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{row.count}</td>
                      <td className="px-2.5 py-1.5 font-mono text-[#4C4740]">
                        {row.dimensionsList.join(' / ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export function BlueprintPrintSheet() {
  const { t } = useTranslation()
  const { doc, printPreviewOpen, setPrintPreviewOpen, showToast } = useStudioStore()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [includeBom, setIncludeBom] = useState(true)
  const [printing, setPrinting] = useState(false)
  const active = printPreviewOpen || printing

  useEffect(() => {
    const onBeforePrint = () => setPrinting(true)
    const onAfterPrint = () => setPrinting(false)
    window.addEventListener('beforeprint', onBeforePrint)
    window.addEventListener('afterprint', onAfterPrint)
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint)
      window.removeEventListener('afterprint', onAfterPrint)
    }
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (printPreviewOpen && !dialog.open) {
      dialog.showModal()
    } else if (!printPreviewOpen && dialog.open) {
      dialog.close()
    }
  }, [printPreviewOpen])

  const bom = useMemo(() => (active ? buildBomExportData(doc) : null), [active, doc])
  const svgUrl = useMemo(
    () =>
      active
        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
            exportSceneToSvg(doc, { preset: 'blueprint' }),
          )}`
        : '',
    [active, doc],
  )

  if (!active || !bom) return null

  const handleDownloadCsv = () => {
    downloadText(
      `${doc.meta.title || 'traceroom'}-BOM.csv`,
      exportBomToCsv(doc),
      'text/csv;charset=utf-8',
    )
    showToast(t('blueprintPrintSheet.csvDone'))
  }

  const handleDownloadMd = () => {
    downloadText(
      `${doc.meta.title || 'traceroom'}-BOM.md`,
      exportBomToMarkdown(doc),
      'text/markdown;charset=utf-8',
    )
    showToast(t('blueprintPrintSheet.mdDone'))
  }

  const handleCopyMd = async () => {
    try {
      await navigator.clipboard.writeText(exportBomToMarkdown(doc))
      showToast(t('blueprintPrintSheet.copied'))
    } catch {
      handleDownloadMd()
    }
  }

  return (
    <>
      {/* Dedicated clean print-only layer for browser Print / Save as PDF */}
      <section aria-hidden="true" className="hidden print:block bg-white p-4">
        <SheetBody svgUrl={svgUrl} bom={bom} includeBom={includeBom} />
      </section>

      {printPreviewOpen && (
        <dialog
          ref={dialogRef}
          aria-label={t('blueprintPrintSheet.preview')}
          onCancel={(e) => {
            e.preventDefault()
            setPrintPreviewOpen(false)
          }}
          onPointerDown={(e) => {
            if (e.target === dialogRef.current) setPrintPreviewOpen(false)
          }}
          className="print:hidden m-auto w-[min(980px,94vw)] max-h-[90vh] rounded-xl border border-[#D8D0C0] bg-[#FBF9F4] p-0 text-[#2A2723] shadow-xl backdrop:bg-[#2A2723]/35"
        >
          <div className="flex flex-col max-h-[90vh]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DFD1] px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold">{t('blueprintPrintSheet.title')}</h2>
                <p className="text-[11px] text-[#7A7368]">{t('blueprintPrintSheet.help')}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <label className="mr-1 flex items-center gap-1.5 text-xs text-[#524C44] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBom}
                    onChange={(e) => setIncludeBom(e.target.checked)}
                    className="accent-[#3D7A68]"
                  />
                  {t('blueprintPrintSheet.include')}
                </label>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="flex items-center gap-1 rounded border border-[#D8D0C0] bg-white px-2.5 py-1.5 text-xs text-[#4C4740] hover:bg-[#F4EFE6]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {t('blueprintPrintSheet.csv')}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMd}
                  className="flex items-center gap-1 rounded border border-[#D8D0C0] bg-white px-2.5 py-1.5 text-xs text-[#4C4740] hover:bg-[#F4EFE6]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {t('blueprintPrintSheet.md')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyMd()}
                  className="flex items-center gap-1 rounded border border-[#D8D0C0] bg-white px-2.5 py-1.5 text-xs text-[#4C4740] hover:bg-[#F4EFE6]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {t('blueprintPrintSheet.copy')}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center gap-1 rounded border border-[#3D7A68] bg-[#3D7A68] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#326757]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {t('blueprintPrintSheet.print')}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  aria-label={t('blueprintPrintSheet.close')}
                  className="rounded border border-[#DCD4C4] bg-white p-1.5 text-[#58524A] hover:bg-[#F3EEE4]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#F4EFE6]/70 p-4">
              <div className="mx-auto max-w-[860px] rounded-lg border border-[#DCD4C4] bg-white p-6 shadow-xs">
                <SheetBody svgUrl={svgUrl} bom={bom} includeBom={includeBom} />
              </div>
            </div>
          </div>
        </dialog>
      )}
    </>
  )
}
