import { formatLength, formatLengthValue } from '@traceroom/core'
import type { FloorPattern, RoomRole } from '@traceroom/schema'
import { Image as ImageIcon, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { roomName } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'

const FLOOR_SWATCHES = ['#EFE7DA', '#F4EFE6', '#E5E0D5', '#E7ECE6', '#E8E3DC', '#DFE4E8']
const WALL_SWATCHES = ['#F7F4ED', '#FFFFFF', '#ECE9E1', '#E3EAE4', '#EAE4DF', '#E2E7EC']

const ROOM_ROLES: Array<{ value: RoomRole; label: string }> = [
  { value: 'living_room', label: 'leftSidebar.livingRoom' },
  { value: 'bedroom', label: 'leftSidebar.bedroom' },
  { value: 'study', label: 'leftSidebar.study' },
  { value: 'dining', label: 'leftSidebar.dining' },
  { value: 'kitchen', label: 'leftSidebar.kitchen' },
  { value: 'bathroom', label: 'leftSidebar.bathroom' },
  { value: 'balcony', label: 'leftSidebar.balcony' },
  { value: 'hallway', label: 'leftSidebar.hallway' },
  { value: 'storage', label: 'leftSidebar.storage' },
  { value: 'other', label: 'leftSidebar.other' },
]

export function RoomsPanel() {
  const { t } = useTranslation()
  const {
    engine,
    doc,
    bom,
    underlay,
    selectedRoomId,
    setUnderlayPanelOpen,
    setSelectedRoomId,
    showToast,
  } = useStudioStore()
  const unit = doc.meta.unit
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-[#DCD4C4] bg-white p-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#2A2723]">
            <ImageIcon className="h-3.5 w-3.5 text-[#3D7A68]" />
            <span>{t('leftSidebar.trace')}</span>
          </div>
          <div className="mt-0.5 text-[10px] text-[#837B70] truncate">
            {underlay
              ? t('leftSidebar.loaded', {
                  size: formatLengthValue(
                    Math.round(underlay.naturalWidth * underlay.cmPerPixel),
                    unit,
                  ),
                  size2: formatLength(
                    Math.round(underlay.naturalHeight * underlay.cmPerPixel),
                    unit,
                  ),
                })
              : t('leftSidebar.uploadHint')}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setUnderlayPanelOpen(true)}
          className="shrink-0 rounded border border-[#3D7A68] bg-[#EDF6F2] px-2 py-1 text-[11px] font-medium text-[#2B6251] hover:bg-[#DCEEE6]"
        >
          {underlay ? t('leftSidebar.adjust') : t('leftSidebar.upload')}
        </button>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#4D473F]">
          {t('leftSidebar.detected', { total: doc.floorplan.rooms.length })}
        </span>
        <button
          type="button"
          onClick={() => {
            const maxX = Math.max(0, ...doc.floorplan.corners.map((c) => c.x))
            engine.createRectRoom({
              name: t('leftSidebar.newRoom', { value: doc.floorplan.rooms.length + 1 }),
              role: 'study',
              x: maxX,
              y: 0,
              widthCm: 340,
              depthCm: 360,
              clearExisting: false,
            })
            showToast(t('leftSidebar.added'))
          }}
          className="flex items-center gap-1 rounded border border-[#D8D0C0] bg-white px-2 py-1 text-[11px] text-[#3D7A68] hover:bg-[#EDF6F2]"
        >
          <Plus className="h-3 w-3" />
          {t('leftSidebar.addRoom')}
        </button>
      </div>

      {doc.floorplan.rooms.map((room) => {
        const displayName = roomName(room.name)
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
                key={`${room.id}-${displayName}`}
                type="text"
                defaultValue={displayName}
                aria-label={t('leftSidebar.roomName', { name: displayName })}
                onFocus={() => setSelectedRoomId(room.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.currentTarget.value = displayName
                    e.currentTarget.blur()
                  } else if (e.key === 'Enter') {
                    e.currentTarget.blur()
                  }
                }}
                onBlur={(e) => {
                  const trimmed = e.currentTarget.value.trim()
                  if (!trimmed) {
                    e.currentTarget.value = displayName
                    return
                  }
                  if (trimmed !== displayName) {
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
                    {t(r.label)}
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
                <option value="wood_plank">{t('leftSidebar.wood')}</option>
                <option value="tile">{t('leftSidebar.tile')}</option>
                <option value="grid">{t('leftSidebar.grid')}</option>
                <option value="none">{t('leftSidebar.none')}</option>
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-[#837B70]">
                <span>{t('leftSidebar.floor')}</span>
                <div className="flex gap-1">
                  {FLOOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => engine.updateRoomStyle({ roomId: room.id, floorColor: hex })}
                      className={`h-4 w-4 rounded-xs border ${
                        room.floorColor === hex ? 'border-[#3D7A68] scale-110' : 'border-[#C9C1B2]'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#837B70]">
                <span>{t('leftSidebar.wall')}</span>
                <div className="flex gap-1">
                  {WALL_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => engine.updateRoomStyle({ roomId: room.id, wallColor: hex })}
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
  )
}
