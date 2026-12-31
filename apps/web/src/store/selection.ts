export function toggleId(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]
}

// 单对象编辑只在唯一选中时开放，纯墙组选中仍可使用墙链编辑。
export function selection(
  selectedWallIds: string[] = [],
  selectedOpeningIds: string[] = [],
  selectedItemIds: string[] = [],
  primaryWall?: string | null,
) {
  const count = selectedWallIds.length + selectedOpeningIds.length + selectedItemIds.length
  return {
    audit: null,
    selectedWallIds,
    selectedOpeningIds,
    selectedItemIds,
    selectedWallId:
      count === selectedWallIds.length
        ? primaryWall && selectedWallIds.includes(primaryWall)
          ? primaryWall
          : (selectedWallIds[0] ?? null)
        : null,
    selectedOpeningId: count === 1 ? (selectedOpeningIds[0] ?? null) : null,
    selectedItemId: count === 1 ? (selectedItemIds[0] ?? null) : null,
    selectedRoomId: null,
  }
}
