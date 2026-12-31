import type { TraceRoomEngine } from '../engine/engine.js'

export function findWallBetween(
  engine: TraceRoomEngine,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string | undefined {
  const doc = engine.getDocument()
  const cornerMap = new Map(doc.floorplan.corners.map((c) => [c.id, c]))
  return doc.floorplan.walls.find((w) => {
    const a = cornerMap.get(w.startId)
    const b = cornerMap.get(w.endId)
    if (!a || !b) return false
    return (
      (Math.hypot(a.x - x1, a.y - y1) < 2 && Math.hypot(b.x - x2, b.y - y2) < 2) ||
      (Math.hypot(a.x - x2, a.y - y2) < 2 && Math.hypot(b.x - x1, b.y - y1) < 2)
    )
  })?.id
}
