import { listCatalogItems } from '@traceroom/catalog'
import type { TraceRoomEngine } from '@traceroom/core'
import { semanticTools } from '@traceroom/schema'
import { zodToJsonSchema } from 'zod-to-json-schema'
import { i18n } from '../../i18n/index.js'
import { itemName } from '../../i18n/scene.js'

export const TOOL_DECLARATIONS = Object.entries(semanticTools).flatMap(([name, tool]) => {
  if (tool.webDescription === null) return []
  const { $schema, ...parameters } = zodToJsonSchema(tool.input, { $refStrategy: 'none' })
  // Match the MCP SDK's empty input schema for tools without parameters.
  const input = Object.keys(tool.input.shape).length
    ? parameters
    : { type: 'object', properties: {} }
  return [
    { type: 'function', function: { name, description: tool.webDescription, parameters: input } },
  ]
})

export function executeLocalTool(
  engine: TraceRoomEngine,
  name: string,
  args: Record<string, unknown>,
): { output: unknown; summary: string; isError?: boolean } {
  try {
    switch (name) {
      case 'get_scene_digest': {
        const digest = engine.getDigest(semanticTools.get_scene_digest.input.parse(args).roomId)
        return {
          output: digest,
          summary: i18n.t('aiClient.read', {
            total: digest.rooms.length,
            total2: digest.items.length,
          }),
        }
      }
      case 'list_catalog': {
        const { category, maxWidth, maxDepth } = semanticTools.list_catalog.input.parse(args)
        const items = listCatalogItems({
          ...(category !== undefined ? { category } : {}),
          ...(maxWidth !== undefined ? { maxWidth } : {}),
          ...(maxDepth !== undefined ? { maxDepth } : {}),
        }).map((d) => ({
          id: d.id,
          name: i18n.t(`catalog.${d.id}.name`),
          category: d.category,
          placementType: d.placementType,
          defaultDimensions: d.defaultDimensions,
          aiHint: i18n.t(`catalog.${d.id}.hint`),
        }))
        return { output: items, summary: i18n.t('aiClient.catalog', { total: items.length }) }
      }
      case 'get_bom_summary': {
        const bom = engine.getBom()
        return {
          output: bom,
          summary: i18n.t('aiClient.areas', {
            totalFloorAreaSqm: bom.totalFloorAreaSqm,
            totalNetWallAreaSqm: bom.totalNetWallAreaSqm,
          }),
        }
      }
      case 'place_against_wall': {
        const item = engine.placeAgainstWall(semanticTools.place_against_wall.input.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: i18n.t('aiClient.wall', { name: itemName(item), id: item.id }),
        }
      }
      case 'place_relative_to': {
        const item = engine.placeRelativeTo(semanticTools.place_relative_to.input.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: i18n.t('aiClient.relative', { name: itemName(item), id: item.id }),
        }
      }
      case 'place_at_position': {
        const item = engine.placeAtPosition(semanticTools.place_at_position.input.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: i18n.t('aiClient.placed', { name: itemName(item), id: item.id }),
        }
      }
      case 'modify_item': {
        const item = engine.modifyItem(semanticTools.modify_item.input.parse(args))
        return {
          output: { item, issues: engine.validate(item.roomId) },
          summary: i18n.t('aiClient.modified', { name: itemName(item), id: item.id }),
        }
      }
      case 'remove_item': {
        const { itemId } = semanticTools.remove_item.input.parse(args)
        if (!engine.removeItem(itemId)) throw new Error(i18n.t('aiClient.missingItem'))
        return {
          output: { removed: true },
          summary: i18n.t('aiClient.deleted', { itemId }),
        }
      }
      case 'update_room_style': {
        const ok = engine.updateRoomStyle(semanticTools.update_room_style.input.parse(args))
        if (!ok) throw new Error(i18n.t('aiClient.missingRoom'))
        return { output: { ok }, summary: i18n.t('aiClient.updated') }
      }
      case 'apply_theme': {
        const { theme } = semanticTools.apply_theme.input.parse(args)
        engine.setTheme(theme)
        return { output: { theme }, summary: i18n.t('aiClient.theme', { theme }) }
      }
      case 'set_unit': {
        const { unit } = semanticTools.set_unit.input.parse(args)
        engine.setUnit(unit)
        return { output: { unit }, summary: i18n.t('aiClient.unit', { unit }) }
      }
      case 'set_sketchy_mode': {
        const { enabled } = semanticTools.set_sketchy_mode.input.parse(args)
        engine.setSketchyMode(enabled)
        return {
          output: { sketchyMode: enabled },
          summary: enabled ? i18n.t('aiClient.enabled') : i18n.t('aiClient.disabled'),
        }
      }
      case 'create_rect_room': {
        const res = engine.createRectRoom(semanticTools.create_rect_room.input.parse(args))
        return { output: res, summary: i18n.t('aiClient.room', { roomId: res.roomId }) }
      }
      case 'add_wall': {
        const input = semanticTools.add_wall.input.parse(args)
        const res = engine.addWall(input.x1, input.y1, input.x2, input.y2, {
          kind: input.kind,
          thickness: input.thickness,
          isStructural: input.isStructural,
        })
        return {
          output: { ...res, digest: engine.getDigest() },
          summary:
            input.kind === 'divider'
              ? i18n.t('aiClient.divider', { wallId: res.wallId })
              : i18n.t('aiClient.draw', { wallId: res.wallId }),
        }
      }
      case 'modify_wall': {
        const input = semanticTools.modify_wall.validate.parse(args)
        engine.modifyWall(input)
        return {
          output: { wallId: input.wallId, digest: engine.getDigest() },
          summary: i18n.t('aiClient.edited', { wallId: input.wallId }),
        }
      }
      case 'remove_wall': {
        const { wallId } = semanticTools.remove_wall.input.parse(args)
        const removed = engine.removeWall(wallId)
        if (!removed) throw new Error(i18n.t('aiClient.noWall', { wallId }))
        return {
          output: { removed, digest: engine.getDigest() },
          summary: i18n.t('aiClient.removed', { wallId }),
        }
      }
      case 'add_opening': {
        const op = engine.addOpening(semanticTools.add_opening.input.parse(args))
        return {
          output: { opening: op, issues: engine.validate() },
          summary: i18n.t('aiClient.opening', { id: op.id }),
        }
      }
      case 'modify_opening': {
        const op = engine.modifyOpening(semanticTools.modify_opening.input.parse(args))
        return {
          output: { opening: op, issues: engine.validate() },
          summary: i18n.t('aiClient.changed', { id: op.id }),
        }
      }
      case 'remove_opening': {
        const { openingId } = semanticTools.remove_opening.input.parse(args)
        const removed = engine.removeOpening(openingId)
        if (!removed) throw new Error(i18n.t('aiClient.missing', { openingId }))
        return {
          output: { removed, issues: engine.validate() },
          summary: i18n.t('aiClient.removeOpening', { openingId }),
        }
      }
      case 'validate_layout': {
        const issues = engine.validate(semanticTools.validate_layout.input.parse(args).roomId)
        return {
          output: { issueCount: issues.length, issues },
          summary: i18n.t('aiClient.checked', { total: issues.length }),
        }
      }
      default:
        return {
          output: { error: `Unknown tool: ${name}` },
          summary: i18n.t('aiClient.unknown', { name }),
          isError: true,
        }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { output: { error: msg }, summary: i18n.t('aiClient.failure', { msg }), isError: true }
  }
}
