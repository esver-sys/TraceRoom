import { TraceRoomEngine, createBlankRoomDoc, createStarterStudioDoc } from '@traceroom/core'
import { semanticTools } from '@traceroom/schema'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runBuiltInAiPrompt } from '../../../src/features/ai/ai-client.js'
import { acceptAiDraft, planPreset, startAiDraft } from '../../../src/features/ai/ai-draft.js'
import { executeLocalTool } from '../../../src/features/ai/ai-tools.js'
import { i18n } from '../../../src/i18n/index.js'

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
  it('rejects invalid catalog filters instead of returning unrelated items', () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    expect(executeLocalTool(engine, 'list_catalog', { maxWidth: -1 }).isError).toBe(true)
    expect(executeLocalTool(engine, 'list_catalog', { category: 'unknown' }).isError).toBe(true)
  })

  it('advertises the shared inputs, keeping undo and SVG exclusive to MCP', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const request = vi
      .fn()
      .mockResolvedValue(mockJsonResponse({ choices: [{ message: { content: 'OK' } }] }))
    vi.stubGlobal('fetch', request)
    await runBuiltInAiPrompt(engine, config, 'Check')
    const tools: Array<{
      function: {
        name: string
        parameters: { properties: Record<string, unknown>; required?: string[] }
      }
    }> = JSON.parse(request.mock.calls[0]?.[1].body).tools
    const inputs = Object.fromEntries(tools.map((t) => [t.function.name, t.function.parameters]))
    expect(tools).toHaveLength(20)
    expect(inputs.get_bom_summary).toEqual({ type: 'object', properties: {} })
    for (const [name, tool] of Object.entries(semanticTools)) {
      if (name === 'export_svg' || name === 'undo_last_action') {
        expect(inputs[name]).toBeUndefined()
        expect(executeLocalTool(engine, name, {}).isError).toBe(true)
        continue
      }
      expect(Object.keys(inputs[name]?.properties ?? {}).sort()).toEqual(
        Object.keys(tool.input.shape).sort(),
      )
    }
    expect(inputs.create_rect_room).toMatchObject({
      required: ['name', 'widthCm', 'depthCm'],
      properties: {
        role: { default: 'living_room' },
        floorColor: { type: 'string' },
        floorPattern: { type: 'string' },
        widthCm: { minimum: 120, maximum: 2000 },
      },
    })
    expect(inputs.place_against_wall?.properties.colors).toBeDefined()
    expect(inputs.place_relative_to?.properties).toMatchObject({
      colors: { type: 'object' },
      name: { type: 'string' },
    })
  })
  it('uses the current language for new requests and preset summaries without changing scene data', async () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const before = engine.getDocument()
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        mockJsonResponse({ choices: [{ message: { content: 'Ready' }, finish_reason: 'stop' }] }),
      )
    vi.stubGlobal('fetch', fetchMock)
    await i18n.changeLanguage('en')
    try {
      await runBuiltInAiPrompt(engine, config, '查看房间')
      const { messages } = JSON.parse(fetchMock.mock.calls[0]?.[1].body)
      expect(messages[0].content).toContain('in English')
      expect(messages[1].content).toBe('查看房间')
      const { draft, logs } = planPreset(engine, 'cozy_living')
      expect(draft?.changes.join(' ')).toContain('Living room')
      expect(logs.map((log) => log.result).join(' ')).toContain('Three-seat sofa')
      expect(engine.getDocument()).toEqual(before)
    } finally {
      await i18n.changeLanguage('zh')
    }
  })

  it('shows replacements, deletions and style-only edits without touching the live engine', () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const before = engine.getDocument()
    const { draft } = planPreset(engine, 'cozy_living')
    if (!draft) throw new Error('Expected a draft')
    expect(draft.doc.items).toHaveLength(14)
    expect(draft.diff.addedItemIds.length).toBeGreaterThan(0)
    expect(draft.diff.removedItemIds.length).toBeGreaterThan(0)
    expect(draft.previewUrl).toContain('data:image/svg+xml')
    const style = planPreset(engine, 'nordic_refresh').draft
    expect(style?.changes).toContain('调整房间或墙体')
    const removal = startAiDraft(engine, '移除沙发')
    removal.draftEngine.removeItem('it1')
    expect(removal.finish()?.diff.removedItemIds).toEqual(['it1'])
    const recolor = startAiDraft(engine, '修改沙发颜色')
    recolor.draftEngine.modifyItem({ itemId: 'it1', colors: { primary: '#52897A' } })
    expect(recolor.finish()?.changes).toEqual(['起居客厅 · 调整 1 件 · 直排布艺沙发（配色）'])
    expect(engine.getDocument()).toEqual(before)
    expect(engine.canUndo()).toBe(false)
    engine.setTheme('blueprint')
    expect(() => acceptAiDraft(engine, draft)).toThrow('场景已更新')
    expect(engine.getDocument().meta.theme).toBe('blueprint')
    expect(engine.undo()).toBe(true)
    expect(engine.getDocument()).toEqual(before)
  })

  it('discards an incomplete replacement after six tool rounds even when a deletion succeeded', async () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const before = engine.getDocument()
    const fetchMock = vi.fn().mockImplementation(() => {
      const first = fetchMock.mock.calls.length === 1
      const call = first
        ? { name: 'remove_item', arguments: '{"itemId":"it1"}' }
        : { name: 'place_at_position', arguments: '{"catalogId":"missing","x":80,"y":200}' }
      return mockJsonResponse({
        choices: [{ message: { tool_calls: [{ id: 'call', function: call }] } }],
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(runBuiltInAiPrompt(engine, config, '更换沙发')).rejects.toThrow('6 轮')
    expect(fetchMock).toHaveBeenCalledTimes(6)
    expect(engine.getDocument()).toEqual(before)
    expect(engine.canUndo()).toBe(false)
  })

  it('does not let a final message hide an unresolved error or a truncated turn', async () => {
    const engine = new TraceRoomEngine(createStarterStudioDoc())
    const before = engine.getDocument()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    id: 'remove',
                    function: { name: 'remove_item', arguments: '{"itemId":"it1"}' },
                  },
                  {
                    id: 'bad',
                    function: { name: 'remove_item', arguments: '{"itemId":"missing"}' },
                  },
                  { id: 'other', function: { name: 'remove_item', arguments: '{"itemId":"it2"}' } },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(mockJsonResponse({ choices: [{ message: { content: '已完成' } }] }))
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [{ finish_reason: 'length', message: { content: '已完成' } }],
        }),
      )
    vi.stubGlobal('fetch', fetchMock)
    await expect(runBuiltInAiPrompt(engine, config, '移除家具')).rejects.toThrow('未找到目标物品')
    await expect(runBuiltInAiPrompt(engine, config, '移除家具')).rejects.toThrow('未正常完成')
    expect(engine.getDocument()).toEqual(before)
    expect(engine.canUndo()).toBe(false)
  })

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

  it('commits multi-step wall, opening and furniture tool calls only after approval as a single undoable checkpoint', async () => {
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
    const draft = res.draft
    if (!draft) throw new Error('Expected a draft')
    expect(draft.diff.addedItemIds).toHaveLength(1)
    expect(engine.getDocument()).toEqual(before)
    expect(notify).not.toHaveBeenCalled()
    acceptAiDraft(engine, draft)
    expect(() => acceptAiDraft(engine, draft)).toThrow('场景已更新')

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

  it.each([
    {
      reason: 'a different wall property',
      rounds: [[{ shiftCm: 10, lengthCm: 400 }], [{ height: 300 }]],
    },
    { reason: 'a call issued in the same round', rounds: [[{ height: -1 }, { height: 300 }]] },
  ])('does not let $reason cover a failed wall edit', async ({ rounds }) => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const before = engine.getDocument()
    const wallId = before.floorplan.walls[0]?.id
    const fetchMock = vi.fn()
    for (const edits of rounds) {
      const tool_calls = edits.map((args, index) => ({
        id: `wall_${index}`,
        function: { name: 'modify_wall', arguments: JSON.stringify({ wallId, ...args }) },
      }))
      fetchMock.mockResolvedValueOnce(mockJsonResponse({ choices: [{ message: { tool_calls } }] }))
    }
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse({ choices: [{ message: { content: '已完成' } }] }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(runBuiltInAiPrompt(engine, config, '平移并加高墙体')).rejects.toThrow(
      '仍有工具调用失败',
    )
    expect(engine.getDocument()).toEqual(before)
    expect(engine.canUndo()).toBe(false)
  })

  it('allows a corrected wall height in the next round alongside opening and wall removals', async () => {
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
                        height: -1,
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
                content: null,
                tool_calls: [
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
    if (!res.draft) throw new Error('Expected a draft')
    expect(engine.getDocument()).toEqual(doc)
    acceptAiDraft(engine, res.draft)
    expect(engine.getDocument().openings.find((o) => o.id === door.id)).toBeUndefined()
    expect(engine.getDocument().floorplan.walls.find((w) => w.id === door.wallId)?.height).toBe(300)
    expect(engine.getDigest().rooms).toHaveLength(1)
  })
})
