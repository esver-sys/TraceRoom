import { THEME_PALETTES } from '@traceroom/catalog'
import { AlertCircle, AlertTriangle, CheckCircle2, GitMerge, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'

interface VariantCompareModalProps {
  open: boolean
  onClose: () => void
}

export function VariantCompareModal({ open, onClose }: VariantCompareModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const { engine, doc, variants, mergeVariantRoom } = useStudioStore()

  const activeVariant = variants.find((v) => v.isActive) ?? variants[0]
  const otherVariants = useMemo(
    () => variants.filter((v) => v.id !== activeVariant?.id),
    [variants, activeVariant?.id],
  )
  const [rightVariantId, setRightVariantId] = useState<string>(otherVariants[0]?.id ?? '')
  const [includeRoomStyle, setIncludeRoomStyle] = useState(true)

  useEffect(() => {
    if (!otherVariants.some((v) => v.id === rightVariantId)) {
      setRightVariantId(otherVariants[0]?.id ?? '')
    }
  }, [otherVariants, rightVariantId])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const comparison = useMemo(() => {
    if (!open || !activeVariant || !rightVariantId) return null
    try {
      // Touch doc.revision-dependent items/rooms via doc reference so memo refreshes after merges.
      void doc
      return engine.compareVariants(activeVariant.id, rightVariantId)
    } catch {
      return null
    }
  }, [open, engine, doc, activeVariant, rightVariantId])

  if (!open) return null

  return (
    <dialog
      ref={dialogRef}
      aria-label="方案分支对比与局部合并"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        if (e.target === dialogRef.current) onClose()
      }}
      className="m-auto w-[min(960px,94vw)] max-h-[88vh] rounded-xl border border-[#D8D0C0] bg-[#FBF9F4] p-0 text-[#2A2723] shadow-xl backdrop:bg-[#2A2723]/35"
    >
      <div className="flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E6DFD1] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">多方案分支对比与局部合并</h2>
            <p className="text-[11px] text-[#7A7368]">
              在同一套共享户型底座上对比两套软装方案，可按单个房间将对照方案合入当前方案（可一次撤销）。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭分支对比"
            className="rounded-md border border-[#DCD4C4] bg-white p-1.5 text-[#58524A] hover:bg-[#F3EEE4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!comparison ? (
            <p className="text-xs text-[#7A7368]">至少需要两个方案分支才能进行对比。</p>
          ) : (
            <>
              {/* Selector bar */}
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-lg border border-[#3D7A68]/40 bg-[#EDF6F2]/60 px-3 py-2 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] text-[#3D7A68] font-medium">当前激活方案</div>
                    <div className="text-xs font-semibold text-[#2A2723]">
                      {comparison.left.name}
                    </div>
                  </div>
                  <span className="rounded bg-white px-2 py-0.5 text-[10px] text-[#5B544B] border border-[#D8D0C0]">
                    {THEME_PALETTES[comparison.left.theme]?.name ?? comparison.left.theme}
                  </span>
                </div>

                <div className="rounded-lg border border-[#D8D0C0] bg-white px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="compare-right-variant"
                      className="block text-[10px] text-[#7A7368] font-medium"
                    >
                      对照分支
                    </label>
                    <select
                      id="compare-right-variant"
                      value={rightVariantId}
                      onChange={(e) => setRightVariantId(e.target.value)}
                      className="mt-0.5 w-full bg-transparent text-xs font-semibold text-[#2A2723] focus:outline-none cursor-pointer"
                    >
                      {otherVariants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.itemCount} 件家具)
                        </option>
                      ))}
                    </select>
                  </div>
                  <span className="shrink-0 rounded bg-[#F4EFE6] px-2 py-0.5 text-[10px] text-[#5B544B]">
                    {THEME_PALETTES[comparison.right.theme]?.name ?? comparison.right.theme}
                  </span>
                </div>
              </div>

              {/* Side-by-side 2D Blueprint SVGs & Metrics */}
              <div className="grid grid-cols-2 gap-4">
                {[comparison.left, comparison.right].map((side, idx) => (
                  <div
                    key={side.id}
                    className="rounded-lg border border-[#E2DACB] bg-white overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[16/10] bg-[#FAF8F3] border-b border-[#EFEAE0] p-2 flex items-center justify-center">
                      <img
                        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(side.svg)}`}
                        alt={`${side.name} 平面预览`}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="px-3 py-2 flex items-center justify-between text-xs">
                      <span className="font-medium text-[#2A2723]">
                        {idx === 0 ? '当前' : '对照'} · {side.itemCount} 件家具
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          side.errorCount > 0
                            ? 'text-[#A83838]'
                            : side.warningCount > 0
                              ? 'text-[#9A6B16]'
                              : 'text-[#2F6F5B]'
                        }`}
                      >
                        {side.errorCount > 0 ? (
                          <AlertCircle className="h-3.5 w-3.5" />
                        ) : side.warningCount > 0 ? (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {side.errorCount > 0
                          ? `${side.errorCount} 冲突`
                          : side.warningCount > 0
                            ? `${side.warningCount} 提示`
                            : '体检通过'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Room-by-room diff & partial merge */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#2E2B26]">
                    按房间差异与局部合并 ({comparison.rooms.length} 个房间)
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] text-[#5B544B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeRoomStyle}
                      onChange={(e) => setIncludeRoomStyle(e.target.checked)}
                      className="accent-[#3D7A68]"
                    />
                    同时合入房间名称与地面样式
                  </label>
                </div>

                {comparison.rooms.length === 0 ? (
                  <p className="text-xs text-[#837B70]">当前户型暂无闭合房间。</p>
                ) : (
                  <div className="space-y-2">
                    {comparison.rooms.map((room) => (
                      <div
                        key={room.roomId}
                        className="rounded-lg border border-[#E2DACB] bg-white p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[#2A2723]">
                              {room.roomName}
                            </span>
                            <span className="text-[11px] font-mono text-[#787066]">
                              当前 {room.leftItemCount} 件 / 对照 {room.rightItemCount} 件
                            </span>
                            {room.styleDiffers && (
                              <span className="rounded bg-[#FDF9EC] border border-[#E9D3A3] px-1.5 py-0.5 text-[10px] text-[#9A6B16]">
                                样式不同
                              </span>
                            )}
                          </div>
                          {!room.hasDifferences ? (
                            <div className="text-[11px] text-[#2F6F5B]">两套方案此房间布局一致</div>
                          ) : (
                            <div className="text-[11px] text-[#6B645A] space-y-0.5">
                              {room.onlyInRight.length > 0 && (
                                <div>
                                  <span className="text-[#2B6251] font-medium">对照新增：</span>
                                  {room.onlyInRight.join('、')}
                                </div>
                              )}
                              {room.onlyInLeft.length > 0 && (
                                <div>
                                  <span className="text-[#A83838] font-medium">当前独有：</span>
                                  {room.onlyInLeft.join('、')}
                                </div>
                              )}
                              {room.onlyInRight.length === 0 &&
                                room.onlyInLeft.length === 0 &&
                                !room.styleDiffers && <div>同款家具位置、尺寸或配色有调整</div>}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={!room.hasDifferences}
                          onClick={() =>
                            mergeVariantRoom(rightVariantId, room.roomId, includeRoomStyle)
                          }
                          aria-label={`合并「${room.roomName}」布局`}
                          className="shrink-0 flex items-center gap-1 rounded-md border border-[#3D7A68] bg-[#EDF6F2] px-2.5 py-1.5 text-xs font-medium text-[#2B6251] hover:bg-[#DCF0E8] disabled:opacity-40 disabled:cursor-not-allowed transition"
                        >
                          <GitMerge className="h-3.5 w-3.5" />
                          合入此房间
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
