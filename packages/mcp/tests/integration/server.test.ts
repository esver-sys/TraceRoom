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
    expect(toolNames).toContain('add_wall')
    expect(toolNames).toContain('modify_wall')
    expect(toolNames).toContain('remove_wall')
    expect(toolNames).toContain('modify_opening')
    expect(toolNames).toContain('remove_opening')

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

    const { walls, corners } = engine.getDocument().floorplan
    const wall = walls.find((w) => w.id === west.wallId)
    expect(west).toMatchObject({
      start: corners.find((c) => c.id === wall?.startId),
      end: corners.find((c) => c.id === wall?.endId),
    })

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

  it('supports wall and opening editing tools and rejects invalid edits cleanly', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const server = createTraceRoomMcpServer(engine)
    const client = new Client({ name: 'wall-opening-client', version: '0.1.0' })

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

    // Add a divider wall splitting the 500x400 room into 2 rooms without crossing north door or south window
    const addWallRes = await client.callTool({
      name: 'add_wall',
      arguments: { x1: 380, y1: 0, x2: 380, y2: 400, thickness: 14 },
    })
    expect(addWallRes.isError).toBeFalsy()
    const addWallPayload = JSON.parse(
      (addWallRes.content as Array<{ text: string }>)[0]?.text ?? '{}',
    ) as { wallId: string; digest: { rooms: unknown[] } }
    expect(addWallPayload.digest.rooms).toHaveLength(2)

    // Modify wall attributes & reject mutually exclusive geometry fields
    const modWallRes = await client.callTool({
      name: 'modify_wall',
      arguments: { wallId: addWallPayload.wallId, height: 290, frontColor: '#EAE4DA' },
    })
    expect(modWallRes.isError).toBeFalsy()
    expect(
      engine.getDocument().floorplan.walls.find((w) => w.id === addWallPayload.wallId)?.height,
    ).toBe(290)

    const badWallRes = await client.callTool({
      name: 'modify_wall',
      arguments: { wallId: addWallPayload.wallId, shiftCm: 10, lengthCm: 300 },
    })
    expect(badWallRes.isError).toBe(true)

    // Add, modify, reject invalid edit, and remove an opening on the divider wall
    const addOpRes = await client.callTool({
      name: 'add_opening',
      arguments: { wallId: addWallPayload.wallId, catalogId: 'door_single', offsetCm: 200 },
    })
    expect(addOpRes.isError).toBeFalsy()
    const { opening } = JSON.parse(
      (addOpRes.content as Array<{ text: string }>)[0]?.text ?? '{}',
    ) as { opening: { id: string } }

    const modOpRes = await client.callTool({
      name: 'modify_opening',
      arguments: {
        openingId: opening.id,
        offsetCm: 170,
        swing: { side: 'back', hinge: 'end' },
      },
    })
    expect(modOpRes.isError).toBeFalsy()
    expect(engine.getDocument().openings.find((o) => o.id === opening.id)).toMatchObject({
      offsetCm: 170,
      swing: { side: 'back', hinge: 'end' },
    })

    const badOpRes = await client.callTool({
      name: 'modify_opening',
      arguments: { openingId: opening.id, offsetCm: 9999 },
    })
    expect(badOpRes.isError).toBe(true)

    const rmOpRes = await client.callTool({
      name: 'remove_opening',
      arguments: { openingId: opening.id },
    })
    expect(rmOpRes.isError).toBeFalsy()
    expect(engine.getDocument().openings.find((o) => o.id === opening.id)).toBeUndefined()

    // Remove divider wall merges the two rooms back to one
    const rmWallRes = await client.callTool({
      name: 'remove_wall',
      arguments: { wallId: addWallPayload.wallId },
    })
    expect(rmWallRes.isError).toBeFalsy()
    expect(engine.getDigest().rooms).toHaveLength(1)

    await client.close()
    await server.close()
  })

  it('exposes variant management tools to branch, switch and merge room layouts', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const server = createTraceRoomMcpServer(engine)
    const client = new Client({ name: 'variant-client', version: '0.1.0' })

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

    const roomId = engine.getDigest().rooms[0]?.id
    if (!roomId) throw new Error('Expected blank room')

    const createRes = await client.callTool({
      name: 'create_variant',
      arguments: { name: '书房方案', clearItems: true },
    })
    expect(createRes.isError).toBeFalsy()
    const created = JSON.parse((createRes.content as Array<{ text: string }>)[0]?.text ?? '{}') as {
      variant: { id: string }
    }

    await client.callTool({
      name: 'place_at_position',
      arguments: { catalogId: 'desk', roomId, x: 250, y: 200, rotationDeg: 0 },
    })
    expect(engine.getDocument().items).toHaveLength(1)

    const swRes = await client.callTool({
      name: 'switch_variant',
      arguments: { variantId: 'v1' },
    })
    expect(swRes.isError).toBeFalsy()
    expect(engine.getDocument().items).toHaveLength(0)

    const mergeRes = await client.callTool({
      name: 'merge_variant_room',
      arguments: { sourceVariantId: created.variant.id, roomId },
    })
    expect(mergeRes.isError).toBeFalsy()
    expect(engine.getDocument().items).toHaveLength(1)

    const listRes = await client.callTool({ name: 'list_variants', arguments: {} })
    const listed = JSON.parse((listRes.content as Array<{ text: string }>)[0]?.text ?? '{}') as {
      variants: unknown[]
    }
    expect(listed.variants).toHaveLength(2)

    await client.close()
    await server.close()
  })

  it('supports virtual dividers, new architectural openings and structure catalog queries via MCP', async () => {
    const engine = new TraceRoomEngine(createBlankRoomDoc())
    const server = createTraceRoomMcpServer(engine)
    const client = new Client({ name: 'arch-client', version: '0.1.0' })

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

    const structRes = await client.callTool({
      name: 'list_catalog',
      arguments: { category: 'structure' },
    })
    expect(structRes.isError).toBeFalsy()
    const structPayload = JSON.parse(
      (structRes.content as Array<{ text: string }>)[0]?.text ?? '{}',
    ) as { items: Array<{ id: string }> }
    expect(structPayload.items.map((i) => i.id)).toEqual(['structural_pillar', 'pipe_shaft'])

    const divRes = await client.callTool({
      name: 'add_wall',
      arguments: { x1: 360, y1: 0, x2: 360, y2: 400, kind: 'divider' },
    })
    expect(divRes.isError).toBeFalsy()
    const divPayload = JSON.parse((divRes.content as Array<{ text: string }>)[0]?.text ?? '{}') as {
      wallId: string
      digest: { rooms: unknown[] }
    }
    expect(divPayload.digest.rooms).toHaveLength(2)

    // Reject opening on virtual divider
    const badOpeningRes = await client.callTool({
      name: 'add_opening',
      arguments: { wallId: divPayload.wallId, catalogId: 'door_arch', offsetCm: 200 },
    })
    expect(badOpeningRes.isError).toBe(true)

    // Add outward bay window on solid east wall and adjust bayDepthCm
    const eastWall = engine
      .getDigest()
      .rooms.flatMap((r) => r.walls)
      .find((w) => w.direction === 'E' && w.kind === 'wall')
    if (!eastWall) throw new Error('Expected east solid wall')
    const bayRes = await client.callTool({
      name: 'add_opening',
      arguments: {
        wallId: eastWall.wallId,
        catalogId: 'window_bay',
        offsetCm: 200,
        bayDepthCm: 65,
      },
    })
    expect(bayRes.isError).toBeFalsy()
    const { opening } = JSON.parse(
      (bayRes.content as Array<{ text: string }>)[0]?.text ?? '{}',
    ) as { opening: { id: string; bayDepthCm: number } }
    expect(opening.bayDepthCm).toBe(65)

    // Switch display/annotation unit via MCP and verify blueprint vs compact SVG presets
    const unitRes = await client.callTool({
      name: 'set_unit',
      arguments: { unit: 'mm' },
    })
    expect(unitRes.isError).toBeFalsy()
    expect(engine.getDocument().meta.unit).toBe('mm')

    const bpSvgRes = await client.callTool({
      name: 'export_svg',
      arguments: { preset: 'blueprint' },
    })
    const bpSvg = (bpSvgRes.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(bpSvg).toContain('data-layer="title-block"')
    expect(bpSvg).toContain('单位：mm')

    const compactSvgRes = await client.callTool({
      name: 'export_svg',
      arguments: { preset: 'compact' },
    })
    const compactSvg = (compactSvgRes.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(compactSvg).not.toContain('data-layer="title-block"')

    // Toggle sketchy mode via MCP and confirm SVG reflects sketchy stroke output
    const sketchyRes = await client.callTool({
      name: 'set_sketchy_mode',
      arguments: { enabled: true },
    })
    expect(sketchyRes.isError).toBeFalsy()
    expect(engine.getDocument().meta.sketchyMode).toBe(true)
    const sketchySvgRes = await client.callTool({ name: 'export_svg', arguments: {} })
    const sketchySvg = (sketchySvgRes.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(sketchySvg).toContain('data-sketchy="true"')

    await client.close()
    await server.close()
  })
})
