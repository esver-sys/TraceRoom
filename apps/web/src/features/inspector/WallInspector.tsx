import {
  getCollinearChainGeometry,
  getCollinearWallIds,
  getRoomWalls,
  getWallGeometry,
  getWallRoomSide,
  isWallDivider,
  quantize,
} from '@traceroom/core'
import { AddOpeningInputSchema, type ModifyWallGroupInput } from '@traceroom/schema'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { roomName } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'
import { WallDistances } from '../measurements/InspectorDistances.js'
import { LengthField } from './DimensionField.js'

const card = 'space-y-2 rounded-lg border border-[#E2DACB] bg-white p-3'
const button =
  'rounded border border-[#DFD7C8] py-1.5 hover:border-[#3D7A68] aria-pressed:border-[#3D7A68] aria-pressed:bg-[#EDF6F2] aria-pressed:text-[#2B6251]'

function WallColors({
  front,
  back,
  onApply,
}: { front: string; back: string; onApply: (frontColor: string, backColor: string) => void }) {
  const { t } = useTranslation()
  const [colors, setColors] = useState({ front, back })
  return (
    <div className="grid grid-cols-2 gap-2">
      {(['front', 'back'] as const).map((side) => (
        <label
          key={side}
          className="flex items-center gap-2 rounded border border-[#DFD7C8] px-2 py-1"
        >
          <input
            type="color"
            className="h-6 w-8 cursor-pointer"
            value={colors[side]}
            onChange={(e) => setColors({ ...colors, [side]: e.target.value })}
          />
          {side === 'front' ? t('wallInspector.front') : t('wallInspector.back')}
        </label>
      ))}
      {(colors.front !== front || colors.back !== back) && (
        <button
          className="col-span-2 rounded bg-[#3D7A68] py-1.5 text-white"
          type="button"
          onClick={() => onApply(colors.front, colors.back)}
        >
          {t('wallInspector.apply')}
        </button>
      )}
    </div>
  )
}

export function WallInspector({ wallId }: { wallId: string }) {
  const { t } = useTranslation()
  const {
    doc,
    engine,
    commitWallEdit,
    commitWallGroupEdit,
    showToast,
    setTool,
    removeSelectedWall,
    selectedWallIds,
    setSelectedWallIds,
  } = useStudioStore()
  const geom = getWallGeometry(doc, wallId)
  if (!geom) return null

  const activeIds = selectedWallIds.length > 0 ? selectedWallIds : [wallId]
  const activeSet = new Set(activeIds)
  const activeWalls = doc.floorplan.walls.filter((w) => activeSet.has(w.id))
  const isMulti = activeIds.length > 1
  const collinearIds = getCollinearWallIds(doc, wallId)
  const chain = getCollinearChainGeometry(doc, activeIds)
  const isFullCollinear =
    collinearIds.length > 1 &&
    activeIds.length === collinearIds.length &&
    collinearIds.every((id) => activeSet.has(id))

  const { wall, length } = geom
  const connectedEnds = isMulti
    ? []
    : [geom.start, geom.end].filter((c) =>
        doc.floorplan.walls.some(
          (w) => w.id !== wallId && (w.startId === c.id || w.endId === c.id),
        ),
      )
  const update = (patch: Omit<ModifyWallGroupInput, 'wallIds'>) => {
    try {
      if (isMulti) {
        commitWallGroupEdit({ wallIds: activeIds, ...patch })
      } else {
        commitWallEdit({ wallId, ...patch })
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('canvasStage.wallEdit'))
    }
  }

  const rooms = doc.floorplan.rooms.filter((r) =>
    getRoomWalls(doc, r).some((w) => activeSet.has(w.id)),
  )
  const sides = !isMulti
    ? rooms.map((room) => ({
        name: roomName(room.name),
        side: getWallRoomSide(doc, wallId, room.id)?.side,
      }))
    : []
  const count = doc.openings.filter((o) => activeSet.has(o.wallId)).length
  const allDivider = activeWalls.length > 0 && activeWalls.every(isWallDivider)
  const allSolidWall = activeWalls.length > 0 && activeWalls.every((w) => !isWallDivider(w))
  const mixedThickness =
    isMulti && activeWalls.some((w) => w.thickness !== activeWalls[0]?.thickness)
  const mixedHeight = isMulti && activeWalls.some((w) => w.height !== activeWalls[0]?.height)
  const allStructural = activeWalls.length > 0 && activeWalls.every((w) => w.isStructural)
  const allNonStructural = activeWalls.length > 0 && activeWalls.every((w) => !w.isStructural)
  const colorKey = activeWalls
    .map((w) => `${w.id}:${w.frontSurface.color}:${w.backSurface.color}`)
    .join('|')

  return (
    <section className="space-y-3 text-xs text-[#524C44]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#2A2723]">
          {isMulti ? (
            <>
              {allDivider
                ? t('canvasStage.divider')
                : chain
                  ? t('wallInspector.chain')
                  : t('wallInspector.multi')}{' '}
              <span className="font-mono text-xs text-[#827A6F]">
                {t('wallInspector.count', { total: activeIds.length })}
              </span>
            </>
          ) : (
            <>
              {allDivider ? t('canvasStage.divider') : t('wallInspector.wall')}{' '}
              <span className="font-mono text-xs text-[#827A6F]">{wallId}</span>
            </>
          )}
        </h3>
        <span className="text-[11px] text-[#787066] truncate">
          {rooms.map((r) => roomName(r.name)).join(' / ') ||
            (connectedEnds.length ? t('bridgePanel.connected') : t('wallInspector.independent'))}
        </span>
      </div>

      {connectedEnds.length > 0 && (
        <div className="flex gap-2">
          {connectedEnds.map((c) => {
            const end = c.id === wall.startId ? 'A' : 'B'
            return (
              <button
                type="button"
                className={`${button} flex-1`}
                key={c.id}
                title={t('wallInspector.detachHint')}
                onClick={() => {
                  try {
                    engine.detachWallEnd({ wallId, cornerId: c.id })
                    showToast(t('wallInspector.detached', { end }))
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : t('wallInspector.failed'))
                  }
                }}
              >
                {t('wallInspector.detach', { end })}
              </button>
            )
          })}
        </div>
      )}
      <WallDistances />
      {(collinearIds.length > 1 || isMulti) && (
        <div className={card}>
          <div className="flex items-center justify-between">
            <span className="font-medium">{t('wallInspector.scope')}</span>
            <span className="text-[10px] text-[#787066]">{t('wallInspector.hint')}</span>
          </div>
          {collinearIds.length > 1 ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={button}
                aria-pressed={!isMulti}
                onClick={() => setSelectedWallIds([wallId])}
              >
                {t('wallInspector.single')}
              </button>
              <button
                type="button"
                className={button}
                aria-pressed={isFullCollinear}
                onClick={() => setSelectedWallIds(collinearIds)}
              >
                {t('wallInspector.whole', { total: collinearIds.length })}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`${button} w-full`}
              onClick={() => setSelectedWallIds([wallId])}
            >
              {t('wallInspector.keep', { wallId })}
            </button>
          )}
          {isMulti && !chain && (
            <p className="text-[11px] leading-relaxed text-[#787066]">
              {t('wallInspector.group', { total: activeIds.length })}
            </p>
          )}
        </div>
      )}

      <div className={card}>
        <div className="font-medium">{t('wallInspector.type')}</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className={button}
            aria-pressed={allSolidWall}
            onClick={() => update({ kind: 'wall' })}
          >
            {t('canvasStage.wall')}
          </button>
          <button
            type="button"
            className={button}
            aria-pressed={allDivider}
            onClick={() => update({ kind: 'divider' })}
          >
            {t('canvasStage.divider')}
          </button>
        </div>
        {allDivider && (
          <p className="text-[11px] leading-relaxed text-[#787066]">
            {t('wallInspector.dividerHint')}
          </p>
        )}
      </div>

      <div className={card}>
        <div className="flex items-center justify-between">
          <span className="font-medium">
            {allDivider
              ? t('wallInspector.dividerSize', { unit: doc.meta.unit })
              : isMulti && chain
                ? t('wallInspector.chainSize', { unit: doc.meta.unit })
                : t('wallInspector.size', { unit: doc.meta.unit })}
          </span>
          {!allDivider && (mixedThickness || mixedHeight) && (
            <span className="text-[10px] text-[#8B6B2E]">{t('wallInspector.mixed')}</span>
          )}
        </div>
        {(!isMulti || chain) && (
          <LengthField
            label={t('wallInspector.length')}
            valueCm={quantize(chain ? chain.length : length)}
            minCm={10}
            stepCm={0.1}
            onCommitCm={(lengthCm) => update({ lengthCm })}
          />
        )}
        {!allDivider && (
          <div className="grid grid-cols-2 gap-2">
            <LengthField
              label={t('wallInspector.thickness')}
              valueCm={wall.thickness}
              minCm={0.1}
              stepCm={0.1}
              onCommitCm={(thickness) => update({ thickness })}
            />
            <LengthField
              label={t('openingInspector.height')}
              valueCm={wall.height}
              minCm={0.1}
              stepCm={0.1}
              onCommitCm={(height) => update({ height })}
            />
          </div>
        )}
        <p className="text-[11px] leading-relaxed text-[#787066]">
          {allDivider
            ? t('wallInspector.editDivider')
            : isMulti && chain
              ? t('wallInspector.editChain')
              : isMulti
                ? t('wallInspector.editGroup')
                : t('wallInspector.edit')}
        </p>
      </div>
      {!allDivider && (
        <div className={card}>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={button}
              aria-pressed={allStructural}
              onClick={() => update({ isStructural: true })}
            >
              {t('wallInspector.bearing')}
            </button>
            <button
              type="button"
              className={button}
              aria-pressed={allNonStructural}
              onClick={() => update({ isStructural: false })}
            >
              {t('wallInspector.normal')}
            </button>
          </div>
          <div className="pt-1 font-medium">{t('wallInspector.color')}</div>
          <WallColors
            key={colorKey}
            front={wall.frontSurface.color}
            back={wall.backSurface.color}
            onApply={(frontColor, backColor) => update({ frontColor, backColor })}
          />
          <p className="text-[11px] leading-relaxed text-[#787066]">
            {isMulti
              ? t('wallInspector.align')
              : sides
                  .map(({ side, name }) =>
                    t('wallInspector.facing', {
                      value: side === 'front' ? t('wallInspector.front') : t('wallInspector.back'),
                      name,
                    }),
                  )
                  .join('') || t('wallInspector.orientation')}
            {t('wallInspector.theme')}
          </p>
        </div>
      )}
      {!isMulti && !allDivider && (
        <div className={card}>
          <div className="font-medium">{t('wallInspector.add')}</div>
          <div className="grid grid-cols-2 gap-2">
            {AddOpeningInputSchema.shape.catalogId.options.map((catalogId) => (
              <button
                key={catalogId}
                type="button"
                className={`${button} flex items-center justify-center gap-1`}
                onClick={() => setTool({ catalogId, wallId })}
              >
                <Plus className="size-3" />
                {t(`catalog.${catalogId}.name`)}
              </button>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        className="flex w-full items-center justify-center gap-1 rounded border border-[#E6C5C5] bg-white py-2 text-[#A83838] hover:bg-[#FDF2F2]"
        onClick={removeSelectedWall}
      >
        <Trash2 className="size-3.5" />
        {isMulti
          ? t('wallInspector.deleteGroup', {
              total: activeIds.length,
              value: allDivider ? t('wallInspector.divider') : t('wallInspector.wall'),
            })
          : allDivider
            ? t('wallInspector.deleteDivider')
            : t('wallInspector.deleteWall')}
        {count > 0 && t('wallInspector.linked', { total: count })}
      </button>
    </section>
  )
}
