import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { listCatalogItems } from '@traceroom/catalog'
import type { TraceRoomEngine } from '@traceroom/core'
import { semanticTools } from '@traceroom/schema'
import rootManifest from '../../../package.json' with { type: 'json' }

function okJson(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  }
}

function errText(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err)
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `Error: ${msg}` }],
  }
}

/**
 * Registers TraceRoom's semantic spatial tools on an McpServer instance.
 */
export function createTraceRoomMcpServer(engine: TraceRoomEngine): McpServer {
  const server = new McpServer({
    name: 'traceroom-mcp',
    version: rootManifest.version,
  })

  server.tool(
    'get_scene_digest',
    semanticTools.get_scene_digest.description,
    semanticTools.get_scene_digest.input.shape,
    async ({ roomId }) => {
      try {
        return okJson(engine.getDigest(roomId))
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'list_catalog',
    semanticTools.list_catalog.description,
    semanticTools.list_catalog.input.shape,
    async ({ category, maxWidth, maxDepth }) => {
      const items = listCatalogItems({
        ...(category ? { category } : {}),
        ...(maxWidth !== undefined ? { maxWidth } : {}),
        ...(maxDepth !== undefined ? { maxDepth } : {}),
      }).map((d) => ({
        id: d.id,
        name: d.name,
        category: d.category,
        placementType: d.placementType,
        defaultDimensions: d.defaultDimensions,
        constraints: d.constraints,
        aiHint: d.aiHint,
      }))
      return okJson({ count: items.length, items })
    },
  )

  server.tool(
    'validate_layout',
    semanticTools.validate_layout.description,
    semanticTools.validate_layout.input.shape,
    async ({ roomId }) => {
      const issues = engine.validate(roomId)
      return okJson({
        passed: issues.filter((i) => i.severity === 'error').length === 0,
        issueCount: issues.length,
        issues,
      })
    },
  )

  server.tool(
    'get_bom_summary',
    semanticTools.get_bom_summary.description,
    semanticTools.get_bom_summary.input.shape,
    async () => okJson(engine.getBom()),
  )

  server.tool(
    'export_svg',
    semanticTools.export_svg.description,
    semanticTools.export_svg.input.shape,
    async ({ preset }) => ({
      content: [{ type: 'text' as const, text: engine.toSvg(preset ? { preset } : undefined) }],
    }),
  )

  server.tool(
    'create_rect_room',
    semanticTools.create_rect_room.description,
    semanticTools.create_rect_room.input.shape,
    async (args) => {
      try {
        const res = engine.createRectRoom(semanticTools.create_rect_room.input.parse(args))
        return okJson({ ...res, digest: engine.getDigest(res.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'add_wall',
    semanticTools.add_wall.description,
    semanticTools.add_wall.input.shape,
    async (args) => {
      try {
        const input = semanticTools.add_wall.input.parse(args)
        const res = engine.addWall(input.x1, input.y1, input.x2, input.y2, {
          kind: input.kind,
          thickness: input.thickness,
          isStructural: input.isStructural,
        })
        return okJson({ ...res, digest: engine.getDigest() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'modify_wall',
    semanticTools.modify_wall.description,
    semanticTools.modify_wall.input.shape,
    async (args) => {
      try {
        const input = semanticTools.modify_wall.validate.parse(args)
        engine.modifyWall(input)
        return okJson({ wallId: input.wallId, digest: engine.getDigest() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'remove_wall',
    semanticTools.remove_wall.description,
    semanticTools.remove_wall.input.shape,
    async (args) => {
      try {
        const { wallId } = semanticTools.remove_wall.input.parse(args)
        const removed = engine.removeWall(wallId)
        return okJson({ removed, digest: engine.getDigest() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'add_opening',
    semanticTools.add_opening.description,
    semanticTools.add_opening.input.shape,
    async (args) => {
      try {
        const op = engine.addOpening(semanticTools.add_opening.input.parse(args))
        return okJson({ opening: op, issues: engine.validate() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'modify_opening',
    semanticTools.modify_opening.description,
    semanticTools.modify_opening.input.shape,
    async (args) => {
      try {
        const op = engine.modifyOpening(semanticTools.modify_opening.input.parse(args))
        return okJson({ opening: op, issues: engine.validate() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'remove_opening',
    semanticTools.remove_opening.description,
    semanticTools.remove_opening.input.shape,
    async (args) => {
      try {
        const { openingId } = semanticTools.remove_opening.input.parse(args)
        const removed = engine.removeOpening(openingId)
        return okJson({ removed, issues: engine.validate() })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'update_room_style',
    semanticTools.update_room_style.description,
    semanticTools.update_room_style.input.shape,
    async (args) => {
      try {
        const updated = engine.updateRoomStyle(semanticTools.update_room_style.input.parse(args))
        return okJson({ updated })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'apply_theme',
    semanticTools.apply_theme.description,
    semanticTools.apply_theme.input.shape,
    async ({ theme }) => {
      engine.setTheme(theme)
      return okJson({ theme })
    },
  )

  server.tool(
    'set_unit',
    semanticTools.set_unit.description,
    semanticTools.set_unit.input.shape,
    async (args) => {
      try {
        const { unit } = semanticTools.set_unit.input.parse(args)
        engine.setUnit(unit)
        return okJson({ unit })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'set_sketchy_mode',
    semanticTools.set_sketchy_mode.description,
    semanticTools.set_sketchy_mode.input.shape,
    async (args) => {
      try {
        const { enabled } = semanticTools.set_sketchy_mode.input.parse(args)
        engine.setSketchyMode(enabled)
        return okJson({ sketchyMode: enabled })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'place_against_wall',
    semanticTools.place_against_wall.description,
    semanticTools.place_against_wall.input.shape,
    async (args) => {
      try {
        const item = engine.placeAgainstWall(semanticTools.place_against_wall.input.parse(args))
        return okJson({ item, issues: engine.validate(item.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'place_relative_to',
    semanticTools.place_relative_to.description,
    semanticTools.place_relative_to.input.shape,
    async (args) => {
      try {
        const item = engine.placeRelativeTo(semanticTools.place_relative_to.input.parse(args))
        return okJson({ item, issues: engine.validate(item.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'place_at_position',
    semanticTools.place_at_position.description,
    semanticTools.place_at_position.input.shape,
    async (args) => {
      try {
        const item = engine.placeAtPosition(semanticTools.place_at_position.input.parse(args))
        return okJson({ item, issues: engine.validate(item.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'modify_item',
    semanticTools.modify_item.description,
    semanticTools.modify_item.input.shape,
    async (args) => {
      try {
        const item = engine.modifyItem(semanticTools.modify_item.input.parse(args))
        return okJson({ item, issues: engine.validate(item.roomId) })
      } catch (e) {
        return errText(e)
      }
    },
  )

  server.tool(
    'remove_item',
    semanticTools.remove_item.description,
    semanticTools.remove_item.input.shape,
    async ({ itemId }) => {
      const removed = engine.removeItem(itemId)
      return okJson({ removed, issues: engine.validate() })
    },
  )

  server.tool(
    'undo_last_action',
    semanticTools.undo_last_action.description,
    semanticTools.undo_last_action.input.shape,
    async () => okJson({ undone: engine.undo(), revision: engine.getRevision() }),
  )

  return server
}
