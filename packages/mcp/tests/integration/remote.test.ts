import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { TraceRoomEngine, createBlankRoomDoc } from '@traceroom/core'
import {
  REMOTE_PAIRING_MINUTES,
  RemotePairingSchema,
  RemoteSnapshotSchema,
} from '@traceroom/schema'
import { afterEach, describe, expect, it, vi } from 'vitest'
import rootManifest from '../../../../package.json' with { type: 'json' }
import { createRemoteHandler, localPairingStore } from '../../src/remote-entry.js'

const origin = 'https://studio.example'
const doc = createBlankRoomDoc()

function workspace() {
  const store = localPairingStore()
  function send(path: string, method: string, token?: string, body?: unknown, source = origin) {
    return createRemoteHandler(store)(
      new Request(origin + path, {
        method,
        headers: {
          Origin: source,
          Accept: 'application/json, text/event-stream',
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: body ? JSON.stringify(body) : null,
      }),
    )
  }
  async function pair() {
    const response = await send('/api/pairing', 'POST', undefined, { doc })
    expect(response.status).toBe(201)
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    return RemotePairingSchema.parse(await response.json())
  }
  async function snapshot(token: string) {
    const response = await send('/api/pairing', 'GET', token)
    return RemoteSnapshotSchema.parse(await response.json())
  }
  async function connect(token: string) {
    const client = new Client({ name: 'outside', version: '1' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL('/api/mcp', origin), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
        fetch: (url, init) => createRemoteHandler(store)(new Request(url, init)),
      }),
    )
    expect(client.getServerVersion()?.version).toBe(rootManifest.version)
    return client
  }
  return { send, pair, snapshot, connect, store }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Remote MCP pairing', () => {
  it('shares only the paired canvas across handlers and supports the SDK handshake, web edits and undo', async () => {
    const { send, pair, snapshot, connect } = workspace()
    const a = await pair()
    const b = await pair()
    const client = await connect(a.clientToken)
    try {
      expect((await client.listTools()).tools).toHaveLength(22)
      const result = await client.callTool({
        name: 'apply_theme',
        arguments: { theme: 'blueprint' },
      })
      expect(result.isError).toBeFalsy()
      expect(await snapshot(a.ownerToken)).toMatchObject({
        revision: 1,
        doc: { meta: { theme: 'blueprint' } },
      })
      expect(await snapshot(b.ownerToken)).toEqual({ revision: 0, doc })
      expect((await send('/api/pairing?since=1', 'GET', a.ownerToken)).status).toBe(204)
      await client.callTool({ name: 'undo_last_action', arguments: {} })
      expect(await snapshot(a.ownerToken)).toMatchObject({
        revision: 2,
        doc: { meta: { theme: doc.meta.theme } },
      })
      const web = new TraceRoomEngine(doc)
      web.setTitle('网页上的修改')
      const update = { revision: 2, doc: web.getDocument() }
      expect((await send('/api/pairing', 'PUT', a.ownerToken, update)).status).toBe(200)
      expect((await send('/api/pairing', 'PUT', a.ownerToken, update)).status).toBe(409)
      const digest = await client.callTool({ name: 'get_scene_digest', arguments: {} })
      expect(JSON.stringify(digest.content)).toContain('网页上的修改')
      const bad = await client.callTool({ name: 'apply_theme', arguments: { theme: 'invalid' } })
      expect(bad.isError).toBe(true)
      expect((await snapshot(a.ownerToken)).revision).toBe(3)
    } finally {
      await client.close()
    }
  })

  it('blocks cross-origin requests, malformed inputs and swapped or revoked credentials', async () => {
    const { send, pair, snapshot } = workspace()
    const { ownerToken, clientToken } = await pair()
    expect(
      (await send('/api/pairing', 'POST', undefined, { doc }, 'https://other.example')).status,
    ).toBe(403)
    expect((await send('/api/pairing', 'POST', undefined, { doc: {} })).status).toBe(400)
    expect((await send('/api/pairing', 'GET', clientToken)).status).toBe(401)
    expect((await send('/api/mcp', 'POST', ownerToken, {})).status).toBe(401)
    expect((await send('/api/mcp', 'POST', clientToken, {}, 'null')).status).toBe(403)
    expect((await send('/api/mcp', 'POST', clientToken, [])).status).toBe(400)
    expect((await send('/api/mcp', 'POST', clientToken, { method: 'tools/call' })).status).toBe(400)
    expect((await send(`/api/mcp?token=${clientToken}`, 'POST', undefined, {})).status).toBe(401)
    expect((await send('/api/pairing', 'DELETE', clientToken)).status).toBe(204)
    expect((await snapshot(ownerToken)).revision).toBe(0)
    expect((await send('/api/pairing', 'DELETE', ownerToken)).status).toBe(204)
    expect((await send('/api/mcp', 'POST', clientToken, {})).status).toBe(401)
    expect((await send('/api/pairing', 'GET', ownerToken)).status).toBe(401)
  })

  it('rejects stale concurrent writes and cannot resurrect a deleted session', async () => {
    const { send, pair, snapshot, store } = workspace()
    const { ownerToken } = await pair()
    const requests = [1, 2].map(() => send('/api/pairing', 'PUT', ownerToken, { doc, revision: 0 }))
    expect((await Promise.all(requests)).map((r) => r.status).sort()).toEqual([200, 409])
    expect((await snapshot(ownerToken)).revision).toBe(1)
    const replace = store.replace
    store.replace = async (key, value) => {
      await send('/api/pairing', 'DELETE', ownerToken)
      return replace(key, value)
    }
    expect((await send('/api/pairing', 'PUT', ownerToken, { doc, revision: 1 })).status).toBe(409)
    expect((await send('/api/pairing', 'GET', ownerToken)).status).toBe(401)
  })

  it('enforces fixed expiry despite edits and rate limits creation', async () => {
    vi.useFakeTimers()
    const { send, pair } = workspace()
    const a = await pair()
    for (let i = 1; i < 10; i++) await pair()
    expect((await send('/api/pairing', 'POST', undefined, { doc })).status).toBe(429)
    vi.advanceTimersByTime(REMOTE_PAIRING_MINUTES * 60_000 - 100)
    expect((await send('/api/pairing', 'PUT', a.ownerToken, { doc, revision: 0 })).status).toBe(200)
    vi.advanceTimersByTime(100)
    expect((await send('/api/mcp', 'POST', a.clientToken, {})).status).toBe(401)
    expect((await send('/api/pairing', 'GET', a.ownerToken)).status).toBe(401)
    expect((await send('/api/pairing', 'POST', undefined, { doc })).status).toBe(201)
  })

  it('fails closed without a shared store and rejects oversized requests', async () => {
    const { send, pair } = workspace()
    const response = await createRemoteHandler()(
      new Request(`${origin}/api/pairing`, { method: 'POST' }),
    )
    expect(response.status).toBe(503)
    const { clientToken } = await pair()
    expect(
      (await send('/api/mcp', 'POST', clientToken, { method: 'a'.repeat(65536) })).status,
    ).toBe(413)
  })
})
