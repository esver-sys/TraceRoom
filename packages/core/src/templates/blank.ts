import type { SceneDocument } from '@traceroom/schema'
import { TraceRoomEngine } from '../engine/engine.js'

export function createBlankRoomDoc(): SceneDocument {
  const engine = new TraceRoomEngine()
  engine.runBatch('初始化空白标准房间', (e) => {
    e.setTitle('空白白描房间')
    const { roomId } = e.createRectRoom({
      name: '主空间',
      role: 'living_room',
      x: 0,
      y: 0,
      widthCm: 500,
      depthCm: 400,
      clearExisting: true,
    })
    const room = e.getDigest().rooms.find((r) => r.id === roomId)
    const south = room?.walls.find((w) => w.direction === 'S')?.wallId
    const north = room?.walls.find((w) => w.direction === 'N')?.wallId
    if (south) {
      e.addOpening({ wallId: south, catalogId: 'window_standard', offsetCm: 250, width: 180 })
    }
    if (north) {
      e.addOpening({ wallId: north, catalogId: 'door_single', offsetCm: 95, width: 90 })
    }
  })
  return engine.getDocument()
}
