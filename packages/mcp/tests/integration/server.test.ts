import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { TraceRoomEngine, createBlankRoomDoc } from '@traceroom/core'
import { describe, expect, it } from 'vitest'
import rootManifest from '../../../../package.json' with { type: 'json' }
import { createTraceRoomMcpServer } from '../../src/server.js'

describe('TraceRoom MCP server', () => {
  it('exposes semantic tools over MCP protocol and runs end-to-end layout + validation', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const server = createTraceRoomMcpServer(engine)
    const client = new Client({ name: 'test-client', version: '0.1.0' })

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
    expect(client.getServerVersion()?.version).toBe(rootManifest.version)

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
})
