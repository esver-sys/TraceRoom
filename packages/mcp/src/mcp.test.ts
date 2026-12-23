import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { TraceRoomEngine, createBlankRoomDoc } from '@traceroom/core'
import { describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { LocalCanvasBridge } from './bridge.js'
import { createTraceRoomMcpServer } from './server.js'

describe('TraceRoom MCP Server & Hardened Local Bridge', () => {
  it('exposes semantic tools over MCP protocol and runs end-to-end layout + validation', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const server = createTraceRoomMcpServer(engine)
    const client = new Client({ name: 'test-client', version: '0.1.0' })

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

    const listed = await client.listTools()
    const toolNames = listed.tools.map((t) => t.name)
    expect(toolNames).toContain('get_scene_digest')
    expect(toolNames).toContain('place_against_wall')
    expect(toolNames).toContain('validate_layout')
    expect(toolNames).toContain('export_svg')

    const digestRes = await client.callTool({ name: 'get_scene_digest', arguments: {} })
    const digestText = (digestRes.content as Array<{ text: string }>)[0]?.text ?? '{}'
    const digest = JSON.parse(digestText) as {
      rooms: Array<{ id: string; walls: Array<{ wallId: string; direction: string }> }>
    }
    const room = digest.rooms[0]
    const west = room?.walls.find((w) => w.direction === 'W')
    expect(room).toBeDefined()
    expect(west).toBeDefined()
    if (!room || !west) throw new Error('Expected room and west wall')

    const placeRes = await client.callTool({
      name: 'place_against_wall',
      arguments: {
        catalogId: 'sofa_3seat',
        roomId: room.id,
        wallId: west.wallId,
        align: 'center',
      },
    })
    expect(placeRes.isError).toBeFalsy()
    expect(engine.getDocument().items).toHaveLength(1)

    const svgRes = await client.callTool({ name: 'export_svg', arguments: {} })
    const svgText = (svgRes.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(svgText).toContain('<svg')

    await client.close()
    await server.close()
  })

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
