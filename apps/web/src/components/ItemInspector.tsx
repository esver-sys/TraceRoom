import { getCatalogItem } from '@traceroom/catalog'
import { cmToUnit, formatLength, getUnitStep, quantize, unitToCm } from '@traceroom/core'
import type { SceneItem } from '@traceroom/schema'
import { Copy, Lock, RotateCw, Trash2, Unlock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useStudioStore } from '../store/use-studio-store.js'
import { DimensionField, LengthField } from './DimensionField.js'
import { ItemDistances } from './SelectionMeasurements.js'

const ITEM_SWATCHES = [
  '#DCE2D7',
  '#E8D7C3',
  '#EFEAE1',
  '#E5CFAF',
  '#D4DCE0',
  '#B8CEB4',
  '#F5E7C6',
  '#5A6066',
]

type AxisKey = 'width' | 'depth' | 'height'

export function ItemInspector({ selectedItem }: { selectedItem: SceneItem }) {
  const { engine, doc, editItem, setSelectedItemId, duplicateSelectedItem } = useStudioStore()
  const unit = doc.meta.unit
  const catalogDef = getCatalogItem(selectedItem.catalogId)
  const [draftDims, setDraftDims] = useState<Partial<Record<AxisKey, number>>>({})
  const draggingAxisRef = useRef<AxisKey | null>(null)
  const draftValuesRef = useRef<Partial<Record<AxisKey, number>>>({})
  const releaseListenerRef = useRef<(() => void) | null>(null)

  useEffect(
    () => () => {
      releaseListenerRef.current?.()
      releaseListenerRef.current = null
    },
    [],
  )

  const commitDimension = (axis: AxisKey, nextValue: number) => {
    delete draftValuesRef.current[axis]
    setDraftDims((prev) => {
      if (prev[axis] === undefined) return prev
      const next = { ...prev }
      delete next[axis]
      return next
    })
    if (nextValue !== selectedItem.dimensions[axis]) {
      editItem({
        itemId: selectedItem.id,
        dimensions: { [axis]: nextValue },
      })
    }
  }

  const finishSliderDrag = (axis: AxisKey) => {
    releaseListenerRef.current?.()
    releaseListenerRef.current = null
    if (draggingAxisRef.current !== axis) return
    draggingAxisRef.current = null
    const pending = draftValuesRef.current[axis]
    if (pending !== undefined) commitDimension(axis, pending)
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <input
            key={`${selectedItem.id}-${selectedItem.name}`}
            type="text"
            disabled={selectedItem.locked}
            defaultValue={selectedItem.name}
            aria-label="家具名称"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.currentTarget.value = selectedItem.name
                e.currentTarget.blur()
              } else if (e.key === 'Enter') {
                e.currentTarget.blur()
              }
            }}
            onBlur={(e) => {
              const trimmed = e.currentTarget.value.trim()
              if (!trimmed) {
                e.currentTarget.value = selectedItem.name
                return
              }
              if (trimmed !== selectedItem.name) {
                engine.modifyItem({ itemId: selectedItem.id, name: trimmed })
              }
            }}
            className="w-full rounded px-1 py-0.5 text-sm font-semibold text-[#2A2723] bg-transparent hover:bg-[#EFEAE0] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#3D7A68] disabled:text-[#8E867B]"
          />
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#827A6F]">
            <span className="font-mono">{selectedItem.id}</span>
            <span>·</span>
            <span className="rounded bg-[#EFEAE0] px-1.5 py-0.5">{selectedItem.placementType}</span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => duplicateSelectedItem()}
            title="复制家具 (Ctrl+D)"
            aria-label="复制家具"
            className="rounded border border-[#DCD4C4] bg-white p-1.5 text-[#58524A] hover:bg-[#F3EEE4]"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              engine.modifyItem({
                itemId: selectedItem.id,
                locked: !selectedItem.locked,
              })
            }
            title={selectedItem.locked ? '解锁' : '锁定位置'}
            className="rounded border border-[#DCD4C4] bg-white p-1.5 text-[#58524A] hover:bg-[#F3EEE4]"
          >
            {selectedItem.locked ? (
              <Lock className="h-3.5 w-3.5 text-[#B57A1D]" />
            ) : (
              <Unlock className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              engine.removeItem(selectedItem.id)
              setSelectedItemId(null)
            }}
            title="删除家具 (Delete)"
            className="rounded border border-[#E6C5C5] bg-white p-1.5 text-[#A83838] hover:bg-[#FDF2F2]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <ItemDistances id={selectedItem.id} />
      {/* Parametric Dimensions */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2.5">
        <div className="text-[11px] font-medium text-[#524C44]">参数化尺寸（{unit}）</div>
        {(
          [
            {
              key: 'width' as const,
              label: '宽度 W',
              min: catalogDef?.constraints.minWidth ?? 20,
              max: catalogDef?.constraints.maxWidth ?? 400,
            },
            {
              key: 'depth' as const,
              label: '进深 D',
              min: catalogDef?.constraints.minDepth ?? 15,
              max: catalogDef?.constraints.maxDepth ?? 300,
            },
            {
              key: 'height' as const,
              label: '高度 H',
              min: catalogDef?.constraints.minHeight ?? 1,
              max: catalogDef?.constraints.maxHeight ?? 260,
            },
          ] as const
        ).map((axis) => {
          const displayValueCm = draftDims[axis.key] ?? selectedItem.dimensions[axis.key]
          return (
            <div key={axis.key} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#787066]">{axis.label}</span>
                <span className="font-mono text-[#2A2723]">
                  {formatLength(Math.round(displayValueCm), unit)}
                </span>
              </div>
              <input
                type="range"
                aria-label={axis.label}
                disabled={selectedItem.locked}
                min={cmToUnit(axis.min, unit)}
                max={cmToUnit(axis.max, unit)}
                step={getUnitStep(unit, 1)}
                value={cmToUnit(displayValueCm, unit)}
                onPointerDown={() => {
                  draggingAxisRef.current = axis.key
                  releaseListenerRef.current?.()
                  const onWindowUp = () => finishSliderDrag(axis.key)
                  window.addEventListener('pointerup', onWindowUp, { once: true })
                  releaseListenerRef.current = () =>
                    window.removeEventListener('pointerup', onWindowUp)
                }}
                onChange={(e) => {
                  const nextVal = unitToCm(Number(e.target.value), unit)
                  if (draggingAxisRef.current === axis.key) {
                    draftValuesRef.current[axis.key] = nextVal
                    setDraftDims((prev) => ({ ...prev, [axis.key]: nextVal }))
                  } else {
                    commitDimension(axis.key, nextVal)
                  }
                }}
                onPointerUp={() => finishSliderDrag(axis.key)}
                onPointerCancel={() => {
                  releaseListenerRef.current?.()
                  releaseListenerRef.current = null
                  if (draggingAxisRef.current !== axis.key) return
                  draggingAxisRef.current = null
                  delete draftValuesRef.current[axis.key]
                  setDraftDims((prev) => {
                    if (prev[axis.key] === undefined) return prev
                    const next = { ...prev }
                    delete next[axis.key]
                    return next
                  })
                }}
                onBlur={() => finishSliderDrag(axis.key)}
                className="w-full accent-[#3D7A68] cursor-pointer"
              />
            </div>
          )
        })}
        <p className="text-[11px] leading-relaxed text-[#787066]">
          未锁定时，也可在 2D/3D 画布直接拖动家具边、角或顶部手柄缩放尺寸（默认{' '}
          {formatLength(5, unit)} 步进，按住 Shift {formatLength(1, unit)} 微调，Esc 取消）。
        </p>
      </div>

      {/* Transform & Rotation */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#524C44]">朝向与标高</span>
          <button
            type="button"
            disabled={selectedItem.locked}
            onClick={() =>
              editItem({
                itemId: selectedItem.id,
                rotationDeg: (selectedItem.transform.rotationDeg + 90) % 360,
              })
            }
            className="flex items-center gap-1 rounded border border-[#DCD4C4] px-2 py-0.5 text-[11px] text-[#3D7A68] hover:bg-[#EDF6F2] disabled:opacity-45"
          >
            <RotateCw className="h-3 w-3" />
            +90°
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <LengthField
            label={`X (${unit})`}
            valueCm={quantize(selectedItem.transform.x, 0.1)}
            stepCm={0.5}
            disabled={selectedItem.locked}
            onCommitCm={(x) => editItem({ itemId: selectedItem.id, x })}
          />
          <LengthField
            label={`Y (${unit})`}
            valueCm={quantize(selectedItem.transform.y, 0.1)}
            stepCm={0.5}
            disabled={selectedItem.locked}
            onCommitCm={(y) => editItem({ itemId: selectedItem.id, y })}
          />
          <LengthField
            label="离地 Z"
            valueCm={quantize(selectedItem.transform.z, 0.1)}
            minCm={0}
            stepCm={0.5}
            disabled={selectedItem.locked || selectedItem.host.type === 'item'}
            onCommitCm={(z) => editItem({ itemId: selectedItem.id, z })}
          />
          <DimensionField
            label="旋转 (°)"
            value={quantize(selectedItem.transform.rotationDeg, 0.1)}
            min={-360}
            max={360}
            step={1}
            unit="°"
            disabled={selectedItem.locked}
            onCommit={(rotationDeg) => editItem({ itemId: selectedItem.id, rotationDeg })}
          />
        </div>
      </div>

      {/* Color Slots */}
      <div className="rounded-lg border border-[#E2DACB] bg-white p-2.5 space-y-2">
        <div className="text-[11px] font-medium text-[#524C44]">淡彩主色槽位</div>
        <div className="flex flex-wrap gap-1.5">
          {ITEM_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              disabled={selectedItem.locked}
              onClick={() =>
                engine.modifyItem({
                  itemId: selectedItem.id,
                  colors: { primary: hex },
                })
              }
              className={`h-6 w-6 rounded border transition ${
                selectedItem.colors.primary === hex
                  ? 'border-[#3D7A68] ring-2 ring-[#3D7A68]/30 scale-105'
                  : 'border-[#C9C1B2]'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      </div>

      {catalogDef?.aiHint && (
        <div className="rounded-md bg-[#F4EFE6] p-2 text-[11px] text-[#6B645A]">
          <span className="font-medium text-[#4A443C]">摆放建议：</span>
          {catalogDef.aiHint}
        </div>
      )}
    </div>
  )
}
