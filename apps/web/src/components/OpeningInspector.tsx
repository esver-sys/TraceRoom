import { getCatalogItem } from '@traceroom/catalog'
import {
  DEFAULT_BAY_DEPTH_CM,
  MAX_BAY_DEPTH_CM,
  MIN_BAY_DEPTH_CM,
  formatLength,
  formatLengthValue,
  getRoomWalls,
  getWallGeometry,
  getWallRoomSide,
  quantize,
} from '@traceroom/core'
import type { ModifyOpeningInput, Opening, SceneDocument, Unit } from '@traceroom/schema'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { i18n } from '../i18n/index.js'
import { roomName } from '../i18n/scene.js'
import { useStudioStore } from '../store/use-studio-store.js'

import { LengthField } from './DimensionField.js'

// Use the same screen directions for the dimensions, the hinge and the offset origin.
export function openingMeasurements(
  doc: SceneDocument,
  opening: Opening,
  unit: Unit = doc.meta.unit,
) {
  const geom = getWallGeometry(doc, opening.wallId)
  if (!geom) return null
  const { x, y } = geom.tangent
  const horizontal = Math.abs(x) >= Math.abs(y)
  const forward = (horizontal ? x : y) > 0
  const first = horizontal ? i18n.t('openingInspector.left') : i18n.t('openingInspector.top')
  const last = horizontal ? i18n.t('openingInspector.right') : i18n.t('openingInspector.bottom')
  const fromStart = quantize(opening.offsetCm - opening.width / 2)
  const fromEnd = quantize(geom.length - opening.offsetCm - opening.width / 2)
  const d1 = forward ? fromStart : fromEnd
  const d2 = forward ? fromEnd : fromStart
  return {
    start: forward ? first : last,
    end: forward ? last : first,
    label: i18n.t('openingInspector.distances', {
      first,
      size: formatLengthValue(d1, unit),
      last,
      size4: formatLength(d2, unit),
    }),
  }
}

export function OpeningInspector({ opening }: { opening: Opening }) {
  const { t } = useTranslation()
  const { engine, doc, showToast } = useStudioStore()
  const def = getCatalogItem(opening.catalogId)
  const measurements = openingMeasurements(doc, opening)
  if (!def || !measurements) return null
  const { minWidth, maxWidth, minHeight, maxHeight } = def.constraints
  const wall = doc.floorplan.walls.find((w) => w.id === opening.wallId)
  if (!wall) return null
  const update = (patch: Omit<ModifyOpeningInput, 'openingId'>) => {
    try {
      engine.modifyOpening({ openingId: opening.id, ...patch })
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('openingInspector.failed'))
    }
  }
  const field = (
    key: 'offsetCm' | 'width' | 'height' | 'sillHeight',
    label: string,
    min: number,
    max?: number,
  ) => (
    <LengthField
      label={label}
      valueCm={opening[key]}
      minCm={min}
      maxCm={max}
      onCommitCm={(value) => update({ [key]: value })}
    />
  )

  const swing = opening.swing ?? { side: 'front', hinge: 'start' }
  const room = doc.floorplan.rooms.find((r) => getRoomWalls(doc, r).some((w) => w.id === wall.id))
  const inward = room && getWallRoomSide(doc, wall.id, room.id)?.side
  const choice = (label: string, active: boolean, action: () => void) => (
    <button
      type="button"
      aria-pressed={active}
      onClick={action}
      className="rounded border border-[#DFD7C8] py-1.5 text-xs hover:border-[#3D7A68] aria-pressed:border-[#3D7A68] aria-pressed:bg-[#EDF6F2] aria-pressed:text-[#2B6251]"
    >
      {label}
    </button>
  )
  return (
    <div className="space-y-3 text-[#524C44]">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[#2A2723]">{t(`catalog.${def.id}.name`)}</h3>
          <p className="mt-1 text-[11px] text-[#787066]">
            {t('openingInspector.wall', {
              id: wall.id,
              size: formatLength(wall.height, doc.meta.unit),
            })}
          </p>
        </div>
        <button
          type="button"
          title={t('openingInspector.deleteKey')}
          aria-label={t('openingInspector.delete')}
          onClick={() => engine.removeOpening(opening.id)}
          className="rounded border border-[#E6C5C5] bg-white p-1.5 text-[#A83838] hover:bg-[#FDF2F2]"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="space-y-2 rounded-lg border border-[#E2DACB] bg-white p-3">
        <div className="text-xs font-medium">
          {t('openingInspector.offset', { unit: doc.meta.unit })}
        </div>
        <div className="rounded bg-[#EDF6F2] px-2 py-2 text-center text-xs text-[#2B6251] tabular-nums">
          {measurements.label}
        </div>
        {field('offsetCm', t('openingInspector.center', { start: measurements.start }), 0)}
        <p className="text-[11px] text-[#787066]">
          {t('openingInspector.instructions', {
            size: formatLength(5, doc.meta.unit),
            size2: formatLength(1, doc.meta.unit),
          })}
        </p>
      </div>
      <div className="space-y-2 rounded-lg border border-[#E2DACB] bg-white p-3">
        <div className="text-xs font-medium">
          {t('openingInspector.dimensions', { unit: doc.meta.unit })}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {field('width', t('openingInspector.width'), minWidth, maxWidth)}
          {field('height', t('openingInspector.height'), minHeight, maxHeight)}
          {opening.placementType === 'in_wall' &&
            field('sillHeight', t('openingInspector.sill'), 0, wall.height - opening.height)}
          {opening.catalogId === 'window_bay' && (
            <LengthField
              label={t('openingInspector.depth')}
              valueCm={opening.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM}
              minCm={MIN_BAY_DEPTH_CM}
              maxCm={MAX_BAY_DEPTH_CM}
              stepCm={1}
              onCommitCm={(bayDepthCm) => update({ bayDepthCm })}
            />
          )}
        </div>
      </div>
      {(opening.catalogId === 'door_single' || opening.catalogId === 'door_double') && (
        <div className="space-y-2 rounded-lg border border-[#E2DACB] bg-white p-3">
          <div className="text-xs font-medium">
            {t('openingInspector.swing')}
            {room && t('openingInspector.relative', { name: roomName(room.name) })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {choice(
              inward ? t('openingInspector.in') : t('openingInspector.front'),
              swing.side === (inward ?? 'front'),
              () => update({ swing: { ...swing, side: inward ?? 'front' } }),
            )}
            {choice(
              inward ? t('openingInspector.out') : t('openingInspector.back'),
              swing.side !== (inward ?? 'front'),
              () => update({ swing: { ...swing, side: inward === 'back' ? 'front' : 'back' } }),
            )}
            {opening.catalogId === 'door_single' && (
              <>
                {choice(
                  t('openingInspector.startHinge', { start: measurements.start }),
                  swing.hinge === 'start',
                  () => update({ swing: { ...swing, hinge: 'start' } }),
                )}
                {choice(
                  t('openingInspector.endHinge', { end: measurements.end }),
                  swing.hinge === 'end',
                  () => update({ swing: { ...swing, hinge: 'end' } }),
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
