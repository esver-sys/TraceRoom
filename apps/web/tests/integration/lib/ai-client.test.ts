import { TraceRoomEngine, createBlankRoomDoc } from '@traceroom/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runBuiltInAiPrompt } from '../../../src/lib/ai-client.js'

const config = {
  baseUrl: 'https://example.test/v1',
  apiKey: 'test-key',
  model: 'gpt-4o-mini',
}

function mockJsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as Response
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Built-in AI prompt runner', () => {
  it('rejects a stale draft if the live scene changes while awaiting the final reply', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    id: 'wall',
                    function: {
                      name: 'add_wall',
                      arguments: JSON.stringify({ x1: 380, y1: 0, x2: 380, y2: 400 }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockImplementationOnce(async () => {
        engine.placeAtPosition({ catalogId: 'desk', x: 100, y: 100 })
        return mockJsonResponse({ choices: [{ message: { content: '完成' } }] })
      })
    vi.stubGlobal('fetch', fetchMock)
    await expect(runBuiltInAiPrompt(engine, config, '分墙')).rejects.toThrow('场景已更新')
    expect(engine.getDocument().items[0]?.catalogId).toBe('desk')
    engine.undo()
    expect(engine.canUndo()).toBe(false)
  })

  it('commits multi-step wall, opening and furniture tool calls as a single undoable checkpoint', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const before = engine.getDocument()
    const startRev = engine.getRevision()
    const room = engine.getDigest().rooms[0]
    const west = room?.walls.find((w) => w.direction === 'W')
    const door = before.openings.find((o) => o.catalogId === 'door_single')
    if (!room || !west || !door) throw new Error('Incomplete fixture')

    const notify = vi.fn()
    engine.subscribe(notify)

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'tc_1',
                    function: { name: 'get_scene_digest', arguments: '{}' },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'tc_2',
                    function: {
                      name: 'add_wall',
                      arguments: JSON.stringify({ x1: 380, y1: 0, x2: 380, y2: 400 }),
                    },
                  },
                  {
                    id: 'tc_3',
                    function: {
                      name: 'modify_opening',
                      arguments: JSON.stringify({
                        openingId: door.id,
                        offsetCm: 105,
                        swing: { side: 'front', hinge: 'end' },
                      }),
                    },
                  },
                  {
                    id: 'tc_4',
                    function: {
                      name: 'place_against_wall',
                      arguments: JSON.stringify({
                        catalogId: 'desk',
                        roomId: room.id,
                        wallId: west.wallId,
                        align: 'center',
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                role: 'assistant',
                content: '已隔出书房区域并微调了门位与书桌。',
              },
            },
          ],
        }),
      )

    vi.stubGlobal('fetch', fetchMock)

    const res = await runBuiltInAiPrompt(engine, config, '帮我隔出书房并摆书桌')
    expect(res.reply).toBe('已隔出书房区域并微调了门位与书桌。')
    expect(res.logs.map((l) => l.tool)).toEqual([
      'get_scene_digest',
      'add_wall',
      'modify_opening',
      'place_against_wall',
    ])
    expect(res.logs.every((l) => !l.isError)).toBe(true)
    expect(res.addedItemIds).toHaveLength(1)

    // Entire multi-step turn emits once and creates exactly one undo step.
    expect(notify).toHaveBeenCalledTimes(1)
    expect(engine.getRevision()).toBe(startRev + 1)
    expect(engine.getHistoryMeta().count).toBe(1)
    expect(engine.getDigest().rooms).toHaveLength(2)
    expect(engine.getDocument().openings.find((o) => o.id === door.id)?.offsetCm).toBe(105)

    // A single undo reverts all mutations from the turn completely.
    expect(engine.undo()).toBe(true)
    expect(engine.getDocument()).toEqual(before)
    expect(engine.canUndo()).toBe(false)
  })

  it('leaves the main engine and history untouched when a later API step fails', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    engine.setTitle('redo candidate')
    engine.undo()
    const before = engine.getDocument()
    const startRev = engine.getRevision()
    const startMeta = engine.getHistoryMeta()
    const notify = vi.fn()
    engine.subscribe(notify)

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'tc_1',
                    function: {
                      name: 'place_at_position',
                      arguments: JSON.stringify({ catalogId: 'desk', x: 250, y: 200 }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(mockJsonResponse('Upstream Error', false, 502))

    vi.stubGlobal('fetch', fetchMock)

    await expect(runBuiltInAiPrompt(engine, config, '摆张书桌')).rejects.toThrow(
      'API 请求失败 (502)',
    )
    expect(engine.getDocument()).toEqual(before)
    expect(engine.getRevision()).toBe(startRev)
    expect(engine.getHistoryMeta()).toEqual(startMeta)
    expect(engine.canRedo()).toBe(true)
    expect(notify).not.toHaveBeenCalled()
  })

  it('supports modify_wall, remove_opening and remove_wall while surfacing invalid tool errors', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const doc = engine.getDocument()
    const door = doc.openings.find((o) => o.catalogId === 'door_single')
    if (!door) throw new Error('Expected door')

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'tc_bad',
                    function: {
                      name: 'modify_wall',
                      arguments: JSON.stringify({
                        wallId: door.wallId,
                        shiftCm: 10,
                        lengthCm: 400,
                      }),
                    },
                  },
                  {
                    id: 'tc_ok_wall',
                    function: {
                      name: 'modify_wall',
                      arguments: JSON.stringify({
                        wallId: door.wallId,
                        height: 300,
                      }),
                    },
                  },
                  {
                    id: 'tc_rm_op',
                    function: {
                      name: 'remove_opening',
                      arguments: JSON.stringify({ openingId: door.id }),
                    },
                  },
                  {
                    id: 'tc_add_div',
                    function: {
                      name: 'add_wall',
                      arguments: JSON.stringify({ x1: 380, y1: 0, x2: 380, y2: 400 }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'tc_rm_wall',
                    function: {
                      name: 'remove_wall',
                      arguments: JSON.stringify({ wallId: 'w5' }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                role: 'assistant',
                content: '已完成调整。',
              },
            },
          ],
        }),
      )

    vi.stubGlobal('fetch', fetchMock)

    const res = await runBuiltInAiPrompt(engine, config, '调整墙体与门洞')
    expect(res.logs[0]?.isError).toBe(true)
    expect(res.logs.slice(1).every((l) => !l.isError)).toBe(true)
    expect(engine.getDocument().openings.find((o) => o.id === door.id)).toBeUndefined()
    expect(engine.getDocument().floorplan.walls.find((w) => w.id === door.wallId)?.height).toBe(300)
    expect(engine.getDigest().rooms).toHaveLength(1)
  })
})
