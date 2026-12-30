import { getCatalogItem } from '@traceroom/catalog'
import type { SceneDocument, ValidationIssue } from '@traceroom/schema'
import { i18n } from './index.js'
import { zh } from './zh.js'

// The engine returns Chinese defaults. Translate known labels only at the display boundary.
function labels(section: 'rooms' | 'titles' | 'domain' | 'theme' | 'leftSidebar') {
  const keys = new Map(Object.entries(zh[section]).map(([key, value]) => [value, key]))
  return (text: string) => {
    const key = keys.get(text)
    return key ? i18n.t(`${section}.${key}`) : text
  }
}

export const projectTitle = labels('titles')
export const themeName = labels('theme')
export const roomRole = labels('leftSidebar')
const fixedMessage = labels('domain')
const itemKeys = new Map(Object.entries(zh.catalog).map(([key, item]) => [item.name, key]))

// History and preview errors arrive as complete strings. Match only documented
// engine formats and keep the full original message for unknown diagnostics.
const engineLabels = Object.entries(zh.engineLabel).map(([key, format]) => {
  const [prefix, suffix] = format.split('{{value}}')
  return { key, prefix: prefix ?? '', suffix: suffix ?? '' }
})

export function domainMessage(text: string) {
  if (i18n.language === 'zh') return text
  const fixed = fixedMessage(text)
  if (fixed !== text) return fixed
  for (const { key, prefix, suffix } of engineLabels) {
    if (!text.startsWith(prefix) || !text.endsWith(suffix)) continue
    const raw = text.slice(prefix.length, text.length - suffix.length)
    const itemKey = itemKeys.get(raw)
    if (key === 'addOpening' && !itemKey) continue
    const value = itemKey ? i18n.t(`catalog.${itemKey}.name`) : roomName(raw)
    return i18n.t(`engineLabel.${key}`, { value })
  }
  return text
}
const templateRoom = labels('rooms')

export function roomName(name: string) {
  const generated = /^房间 (\d+)$/.exec(name)
  return generated ? i18n.t('rooms.generated', { number: generated[1] }) : templateRoom(name)
}

export function itemName(item: { name: string; catalogId: string }) {
  return item.name === getCatalogItem(item.catalogId)?.name
    ? i18n.t(`catalog.${item.catalogId}.name`)
    : item.name
}

export function issueText(issue: ValidationIssue, doc: SceneDocument) {
  if (i18n.language === 'zh') return issue
  const items = issue.itemIds.map((id) => {
    const item = doc.items.find((entry) => entry.id === id)
    return item ? `${itemName(item)} (${id})` : id
  })
  const room = doc.floorplan.rooms.find((entry) => entry.id === issue.roomId)
  const params = {
    items: items.join(', '),
    first: items[0],
    second: items[1],
    opening: issue.openingId,
    room: room ? roomName(room.name) : issue.roomId,
  }
  return {
    message: i18n.t(`report.${issue.code}`, params),
    suggestion: i18n.t(`advice.${issue.code}`, params),
  }
}
