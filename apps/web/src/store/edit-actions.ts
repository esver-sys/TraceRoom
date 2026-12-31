import {
  getOrientedBoxCorners,
  getRoomPolygon,
  localToWorld2D,
  pointInPolygon,
  previewSelectionMove,
  previewWallEditResult,
  previewWallGroupEditResult,
  surfaceOffset,
} from '@traceroom/core'
import type { SceneItem } from '@traceroom/schema'
import { i18n } from '../i18n/index.js'
import { itemName } from '../i18n/scene.js'
import type { StudioContext, StudioState } from './studio-state.js'

export function createEditActions({ set, get, engine }: StudioContext) {
  return {
    removeSelection: () => {
      const s = get()
      if (s.selectedWallId) return s.removeSelectedWall()
      const { selectedWallIds, selectedOpeningIds, selectedItemIds, doc, showToast } = s
      const count = selectedWallIds.length + selectedOpeningIds.length + selectedItemIds.length
      if (!count) return
      try {
        if (s.selectedOpeningId) {
          engine.removeOpening(s.selectedOpeningId)
          return
        }
        if (s.selectedItemId) {
          engine.removeItem(s.selectedItemId)
          return
        }
        const walls = new Set(selectedWallIds)
        const items = new Set(selectedItemIds)
        const openings = new Set(selectedOpeningIds)
        // 内核删除墙体和台面宿主时已连带删除其门窗和台面物品。
        engine.runBatch(i18n.t('useStudioStore.deleteSelection', { total: count }), (e) => {
          for (const item of doc.items) {
            if (items.has(item.id) && !(item.host.type === 'item' && items.has(item.host.itemId)))
              e.removeItem(item.id)
          }
          for (const op of doc.openings) {
            if (openings.has(op.id) && !walls.has(op.wallId)) e.removeOpening(op.id)
          }
          for (const id of walls) e.removeWall(id)
        })
        showToast(i18n.t('useStudioStore.deleted', { total: count }))
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error))
      }
    },
    removeSelectedWall: () => {
      const { selectedWallId, selectedWallIds, doc, showToast } = get()
      const ids =
        selectedWallIds.length > 0 ? selectedWallIds : selectedWallId ? [selectedWallId] : []
      if (ids.length === 0) return
      const idSet = new Set(ids)
      const count = doc.openings.filter((op) => idSet.has(op.wallId)).length
      try {
        if (ids.length === 1 && ids[0]) {
          if (engine.removeWall(ids[0]))
            showToast(
              count
                ? i18n.t('useStudioStore.removedWall', { total: count })
                : i18n.t('useStudioStore.wallDeleted'),
            )
        } else {
          let removed = 0
          engine.runBatch(i18n.t('useStudioStore.deleteWalls', { total: ids.length }), (e) => {
            for (const wid of ids) {
              if (e.removeWall(wid)) removed++
            }
          })
          if (removed > 0) {
            showToast(
              count
                ? i18n.t('useStudioStore.wallsAndOpenings', { removed, total: count })
                : i18n.t('useStudioStore.wallsDeleted', { removed }),
            )
          }
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : i18n.t('useStudioStore.deleteFailed'))
      }
    },
    editItem: (input) => {
      try {
        engine.modifyItem(input)
      } catch (error) {
        get().showToast(error instanceof Error ? error.message : String(error))
      }
    },
    commitWallEdit: (input) => {
      const { doc: before, selectedWallIds } = get()
      const tracked = selectedWallIds.length > 0 ? selectedWallIds : [input.wallId]
      engine.modifyWall(input)
      if (get().doc === before) return
      const { wallIds } = previewWallEditResult(before, input, tracked)
      if (wallIds.length > 0 && wallIds.join('|') !== get().selectedWallIds.join('|')) {
        get().setSelectedWallIds(wallIds)
      }
    },
    commitWallGroupEdit: (input) => {
      const { doc: before, selectedWallIds } = get()
      const tracked = selectedWallIds.length > 0 ? selectedWallIds : input.wallIds
      engine.modifyWalls(input)
      if (get().doc === before) return
      const { wallIds } = previewWallGroupEditResult(before, input, tracked)
      if (wallIds.length > 0 && wallIds.join('|') !== get().selectedWallIds.join('|')) {
        get().setSelectedWallIds(wallIds)
      }
    },
    commitSelectionMove: (input) => {
      const { doc: before } = get()
      engine.moveSelection(input)
      if (get().doc === before || input.selectedWallIds.length === 0) return
      const { wallIds } = previewSelectionMove(before, input)
      if (wallIds.length > 0) {
        const latest = get()
        if (wallIds.join('|') !== latest.selectedWallIds.join('|')) {
          latest.selectBox(
            {
              selectedWallIds: wallIds,
              selectedOpeningIds: latest.selectedOpeningIds,
              selectedItemIds: latest.selectedItemIds,
            },
            false,
          )
        }
      }
    },
    duplicateSelectedItem: () => {
      const { selectedItemId, doc, setSelectedItemId, showToast } = get()
      if (!selectedItemId) return null
      const source = doc.items.find((item) => item.id === selectedItemId)
      if (!source) return null

      const offsets: ReadonlyArray<readonly [number, number]> = [
        [25, 25],
        [-25, 25],
        [25, -25],
        [-25, -25],
        [0, 25],
        [25, 0],
        [-25, 0],
        [0, -25],
      ]
      const room = source.roomId
        ? doc.floorplan.rooms.find((r) => r.id === source.roomId)
        : undefined
      const poly = room ? getRoomPolygon(doc, room) : []
      let chosen: readonly [number, number] = [25, 25]
      const host = source.host
      if (host.type === 'item') {
        const target = doc.items.find((i) => i.id === host.itemId)
        const { width, depth } = source.dimensions
        const fit =
          target &&
          (
            [
              [width + 1, 0],
              [-width - 1, 0],
              [0, depth + 1],
              [0, -depth - 1],
            ] as const
          )
            .map(([x, y]) => localToWorld2D({ x: 0, y: 0 }, source.transform.rotationDeg, x, y))
            .find((delta) =>
              surfaceOffset(
                target,
                { x: source.transform.x + delta.x, y: source.transform.y + delta.y },
                source.dimensions,
                source.transform.rotationDeg,
              ),
            )
        if (!fit) {
          showToast(i18n.t('useStudioStore.noSpace'))
          return null
        }
        chosen = [fit.x, fit.y]
      } else if (poly.length >= 3) {
        const fit = offsets.find(([dx, dy]) => {
          const corners = getOrientedBoxCorners(
            { x: source.transform.x + dx, y: source.transform.y + dy },
            source.dimensions.width,
            source.dimensions.depth,
            source.transform.rotationDeg,
            0.5,
          )
          return corners.every((pt) => pointInPolygon(pt, poly, 3.5))
        })
        if (fit) chosen = fit
      }

      try {
        let duplicated: SceneItem | null = null
        engine.runBatch(i18n.t('useStudioStore.duplicate', { name: itemName(source) }), (e) => {
          duplicated = e.placeAtPosition({
            catalogId: source.catalogId,
            ...(host.type === 'item' ? { surfaceHostId: host.itemId } : {}),
            name: source.name,
            ...(source.roomId !== undefined ? { roomId: source.roomId } : {}),
            x: source.transform.x + chosen[0],
            y: source.transform.y + chosen[1],
            z: source.transform.z,
            rotationDeg: source.transform.rotationDeg,
            dimensions: source.dimensions,
            colors: source.colors,
          })
        })
        if (duplicated) {
          const created = duplicated as SceneItem
          setSelectedItemId(created.id)
          showToast(i18n.t('useStudioStore.duplicated', { name: itemName(created) }))
          return created
        }
        return null
      } catch (err) {
        showToast(err instanceof Error ? err.message : i18n.t('useStudioStore.copyFailed'))
        return null
      }
    },
  } satisfies Partial<StudioState>
}
