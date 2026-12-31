import { TraceRoomEngine, createBlankRoomDoc } from '@traceroom/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type RemoteState, createRemoteCanvas } from '../../../src/features/bridge/remote-canvas.js'

function setup() {
  vi.useFakeTimers()
  vi.stubGlobal('window', new EventTarget())
  const doc = createBlankRoomDoc()
  const engine = new TraceRoomEngine(doc)
  const other = new TraceRoomEngine(doc)
  other.setTheme('blueprint')
  const snapshot = { doc: other.getDocument(), revision: 1 }
  const credentials = {
    ownerToken: 'a'.repeat(64),
    clientToken: 'b'.repeat(64),
    expiresAt: Date.now() + 60_000,
  }
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(credentials, { status: 201 }))
  vi.stubGlobal('fetch', send)
  let state: RemoteState = { status: 'idle' }
  const canvas = createRemoteCanvas(engine, (value) => {
    state = value
  })
  engine.subscribe((doc) => canvas.changed(doc.meta.id))
  return { engine, canvas, send, snapshot, state: () => state }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Canvas pairing lifecycle', () => {
  it('pauses on a stale push, then applies the remote version without echoing it', async () => {
    const { engine, canvas, send, snapshot, state } = setup()
    await canvas.start()
    send
      .mockResolvedValueOnce(Response.json({ error: '冲突' }, { status: 409 }))
      .mockResolvedValueOnce(Response.json(snapshot))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    engine.setTheme('pure_ink')
    await vi.advanceTimersByTimeAsync(1000)
    expect(state().status).toBe('conflict')
    expect(engine.getDocument().meta.theme).toBe('pure_ink')
    canvas.resolveConflict('remote')
    expect(engine.getDocument().meta.theme).toBe('blueprint')
    await vi.advanceTimersByTimeAsync(100)
    expect(send.mock.calls.map((call) => call[1]?.method)).toEqual(['POST', 'PUT', 'GET', 'GET'])
    expect(send.mock.calls[3]?.[0]).toBe('/api/pairing?since=1')
  })

  it('preserves a local edit during a pending poll and only overwrites after confirmation', async () => {
    const { engine, canvas, send, snapshot, state } = setup()
    await canvas.start()
    send
      .mockImplementationOnce(async () => {
        engine.setTitle('正在编辑')
        return Response.json(snapshot)
      })
      .mockResolvedValueOnce(Response.json({ revision: 2 }))
    await vi.advanceTimersByTimeAsync(2000)
    expect(state().status).toBe('conflict')
    canvas.resolveConflict('local')
    await vi.advanceTimersByTimeAsync(10)
    expect(JSON.parse(String(send.mock.calls[2]?.[1]?.body))).toMatchObject({
      revision: 1,
      doc: { meta: { title: '正在编辑', theme: 'paper_oak' } },
    })
    expect(state().status).toBe('active')
  })

  it('stops on project changes, blocks stale responses, and offers retry if revocation fails', async () => {
    const { canvas, engine, send, snapshot, state } = setup()
    await canvas.start()
    send
      .mockImplementationOnce(async () => {
        canvas.changed('different-project')
        return Response.json(snapshot)
      })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    await vi.advanceTimersByTimeAsync(2000)
    expect(state().status).toBe('revokeFailed')
    expect(engine.getDocument().meta.theme).toBe('paper_oak')
    await canvas.stop()
    expect(state()).toEqual({ status: 'idle' })
    expect(send.mock.calls.map((call) => call[1]?.method)).toEqual([
      'POST',
      'GET',
      'DELETE',
      'DELETE',
    ])
  })

  it('revokes a pairing that finishes opening after the user has switched away', async () => {
    const { canvas, send, state } = setup()
    send.mockResolvedValueOnce(new Response(null, { status: 204 }))
    const creation = canvas.start()
    await canvas.stop()
    await creation
    expect(state()).toEqual({ status: 'idle' })
    expect(send.mock.calls[1]?.[1]?.method).toBe('DELETE')
  })
})
