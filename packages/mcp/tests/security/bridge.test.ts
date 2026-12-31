import { TraceRoomEngine, createBlankRoomDoc } from '@traceroom/core'
import { describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { LocalCanvasBridge } from '../../src/local/bridge.js'

describe('Local canvas bridge', () => {
  it('rejects bad tokens/origins and syncs real-time mutations on valid localhost connection', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const port = 14789 + Math.floor(Math.random() * 500)
    const bridge = new LocalCanvasBridge(engine, { port })
    const { url, token } = await bridge.start()

    try {
      // 1. Bad token should fail handshake
      await expect(
        new Promise<void>((resolve, reject) => {
          const badWs = new WebSocket(`ws://127.0.0.1:${port}?token=wrong`)
          badWs.once('open', () => {
            badWs.close()
            resolve()
          })
          badWs.once('error', reject)
        }),
      ).rejects.toThrow()

      // 2. Malicious Origin should fail handshake even with valid token
      await expect(
        new Promise<void>((resolve, reject) => {
          const evilWs = new WebSocket(`ws://127.0.0.1:${port}?token=${token}`, {
            headers: { Origin: 'https://evil.example.com' },
          })
          evilWs.once('open', () => {
            evilWs.close()
            resolve()
          })
          evilWs.once('error', reject)
        }),
      ).rejects.toThrow()

      // 3. Valid localhost Origin + token receives initial sync and subsequent engine updates
      const received: Array<{ type: string; revision: number; itemCount: number }> = []
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(url, { headers: { Origin: 'http://localhost:5173' } })
        ws.once('error', reject)
        ws.on('message', (raw) => {
          const msg = JSON.parse(String(raw)) as {
            type: string
            revision: number
            doc: { items: unknown[] }
          }
          received.push({ type: msg.type, revision: msg.revision, itemCount: msg.doc.items.length })
          if (received.length === 1) {
            engine.placeAtPosition({ catalogId: 'plant_pot', x: 200, y: 200, rotationDeg: 0 })
          } else if (received.length === 2) {
            ws.close()
            resolve()
          }
        })
      })

      expect(received[0]?.itemCount).toBe(0)
      expect(received[1]?.itemCount).toBe(1)
    } finally {
      await bridge.close()
    }
  })
})
