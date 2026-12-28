import {
  buildBomExportData,
  exportBomToCsv,
  exportBomToMarkdown,
  exportSceneToSvg,
} from '@traceroom/core'
import { Copy, FileSpreadsheet, FileText, Printer, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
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
  return (
    <div className="space-y-5 text-[#24211D]">
      <div className="flex items-end justify-between border-b border-[#CFC7B7] pb-2">
        <div>
          <h1 className="text-lg font-bold tracking-tight">{bom.title}</h1>
          <p className="text-xs text-[#6B645A]">
            TraceRoom 描间 · 建筑白描平面图与装修算量清单 · 单位：{bom.unit} · 主题：
            {bom.themeName}
          </p>
        </div>
        <div className="text-right font-mono text-xs text-[#4C4740]">
          <div>套内面积：{bom.totalFloorAreaSqm} ㎡</div>
          <div>墙面净面积：{bom.totalNetWallAreaSqm} ㎡</div>
        </div>
      </div>

      <div className="rounded-lg border border-[#DCD4C4] bg-white p-2 flex items-center justify-center">
        <img
          src={svgUrl}
          alt={`${bom.title} 建筑白描平面图`}
          className="max-h-[540px] print:max-h-[155mm] w-full object-contain"
        />
      </div>

      {includeBom && (
        <div className="space-y-4">
          {/* Rooms */}
          <section className="space-y-1.5">
            <h2 className="text-xs font-semibold tracking-wide text-[#2A2723]">
              一、房间面积明细 ({bom.roomCount})
            </h2>
            {bom.rooms.length === 0 ? (
              <p className="text-xs text-[#837B70]">暂无已识别闭合房间。</p>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-[#D8D0C0] bg-[#F4EFE6] text-left text-[#524C44]">
                    <th className="px-2.5 py-1.5 font-medium">房间名称</th>
                    <th className="px-2.5 py-1.5 font-medium">功能类型</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">套内地面面积 (㎡)</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">墙面净面积 (㎡)</th>
                  </tr>
                </thead>
                <tbody>
                  {bom.rooms.map((r) => (
                    <tr key={r.roomId} className="border-b border-[#EAE3D6]">
                      <td className="px-2.5 py-1.5 font-medium">{r.name}</td>
                      <td className="px-2.5 py-1.5 text-[#686056]">{r.roleLabel}</td>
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
                二、门窗洞口明细 ({bom.openingCount})
              </h2>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-[#D8D0C0] bg-[#F4EFE6] text-left text-[#524C44]">
                    <th className="px-2.5 py-1.5 font-medium">门窗名称</th>
                    <th className="px-2.5 py-1.5 font-medium">所在墙体</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">宽度 ({bom.unit})</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">高度 ({bom.unit})</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">窗台 ({bom.unit})</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">外挑 ({bom.unit})</th>
                  </tr>
                </thead>
                <tbody>
                  {bom.openings.map((op) => (
                    <tr key={op.id} className="border-b border-[#EAE3D6]">
                      <td className="px-2.5 py-1.5 font-medium">{op.name}</td>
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
              三、家具与构件采购清单 ({bom.itemCount} 件)
            </h2>
            {bom.items.length === 0 ? (
              <p className="text-xs text-[#837B70]">暂无家具与构件。</p>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-[#D8D0C0] bg-[#F4EFE6] text-left text-[#524C44]">
                    <th className="px-2.5 py-1.5 font-medium">名称</th>
                    <th className="px-2.5 py-1.5 font-medium">素材 ID</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">数量</th>
                    <th className="px-2.5 py-1.5 font-medium">规格尺寸（宽×深×高 {bom.unit}）</th>
                  </tr>
                </thead>
                <tbody>
                  {bom.items.map((row) => (
                    <tr key={`${row.catalogId}-${row.name}`} className="border-b border-[#EAE3D6]">
                      <td className="px-2.5 py-1.5 font-medium">{row.name}</td>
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
    showToast('已导出 Excel 兼容 BOM 清单 (CSV)')
  }

  const handleDownloadMd = () => {
    downloadText(
      `${doc.meta.title || 'traceroom'}-BOM.md`,
      exportBomToMarkdown(doc),
      'text/markdown;charset=utf-8',
    )
    showToast('已导出 Markdown 算量与采购清单')
  }

  const handleCopyMd = async () => {
    try {
      await navigator.clipboard.writeText(exportBomToMarkdown(doc))
      showToast('已复制 Markdown 清单到剪贴板')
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
          aria-label="建筑图纸与 BOM 打印预览"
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
                <h2 className="text-sm font-semibold">建筑白描图纸与 BOM 打印预览</h2>
                <p className="text-[11px] text-[#7A7368]">
                  可导出为 PDF 打印归档，或直接下载 CSV / Markdown 采购算量表。
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <label className="mr-1 flex items-center gap-1.5 text-xs text-[#524C44] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBom}
                    onChange={(e) => setIncludeBom(e.target.checked)}
                    className="accent-[#3D7A68]"
                  />
                  附带 BOM 算量表
                </label>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="flex items-center gap-1 rounded border border-[#D8D0C0] bg-white px-2.5 py-1.5 text-xs text-[#4C4740] hover:bg-[#F4EFE6]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  导出 CSV
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMd}
                  className="flex items-center gap-1 rounded border border-[#D8D0C0] bg-white px-2.5 py-1.5 text-xs text-[#4C4740] hover:bg-[#F4EFE6]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  导出 MD
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyMd()}
                  className="flex items-center gap-1 rounded border border-[#D8D0C0] bg-white px-2.5 py-1.5 text-xs text-[#4C4740] hover:bg-[#F4EFE6]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制清单
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center gap-1 rounded border border-[#3D7A68] bg-[#3D7A68] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#326757]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  打印 / 导出 PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  aria-label="关闭图纸打印预览"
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
