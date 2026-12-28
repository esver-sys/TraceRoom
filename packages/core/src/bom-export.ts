import { getCatalogItem, getThemePalette } from '@traceroom/catalog'
import type { RoomRole, SceneDocument, Unit } from '@traceroom/schema'
import { buildBomSummary } from './digest.js'
import { DEFAULT_BAY_DEPTH_CM } from './openings.js'
import { formatDimensionsTriple, formatLength, formatLengthValue } from './units.js'

export const ROOM_ROLE_LABELS: Record<RoomRole, string> = {
  living_room: '起居客厅',
  bedroom: '卧室',
  study: '书房',
  kitchen: '厨房',
  bathroom: '卫生间',
  dining: '餐厅',
  hallway: '玄关过道',
  balcony: '阳台',
  storage: '储藏室',
  other: '其他空间',
}

export interface BomExportRoomRow {
  roomId: string
  name: string
  roleLabel: string
  floorAreaSqm: number
  netWallAreaSqm: number
}

export interface BomExportOpeningRow {
  id: string
  catalogId: string
  name: string
  wallId: string
  widthLabel: string
  heightLabel: string
  sillHeightLabel: string
  bayDepthLabel: string
}

export interface BomExportItemRow {
  catalogId: string
  name: string
  count: number
  dimensionsList: string[]
}

export interface BomExportData {
  title: string
  variantName: string | undefined
  themeName: string
  unit: Unit
  totalFloorAreaSqm: number
  totalNetWallAreaSqm: number
  roomCount: number
  openingCount: number
  itemCount: number
  rooms: BomExportRoomRow[]
  openings: BomExportOpeningRow[]
  items: BomExportItemRow[]
}

export function buildBomExportData(doc: SceneDocument, options?: { unit?: Unit }): BomExportData {
  const unit = options?.unit ?? doc.meta.unit
  const summary = buildBomSummary(doc)
  const palette = getThemePalette(doc.meta.theme)
  const activeVariant = doc.variants?.find((v) => v.id === doc.activeVariantId)
  const roleByRoomId = new Map(doc.floorplan.rooms.map((r) => [r.id, r.role]))

  const rooms: BomExportRoomRow[] = summary.rooms.map((r) => {
    const role = roleByRoomId.get(r.roomId) ?? 'other'
    return {
      roomId: r.roomId,
      name: r.name,
      roleLabel: ROOM_ROLE_LABELS[role] ?? role,
      floorAreaSqm: r.floorAreaSqm,
      netWallAreaSqm: r.netWallAreaSqm,
    }
  })

  const openings: BomExportOpeningRow[] = doc.openings.map((op) => {
    const def = getCatalogItem(op.catalogId)
    return {
      id: op.id,
      catalogId: op.catalogId,
      name: def?.name ?? op.catalogId,
      wallId: op.wallId,
      widthLabel: formatLengthValue(op.width, unit),
      heightLabel: formatLengthValue(op.height, unit),
      sillHeightLabel: formatLengthValue(op.sillHeight, unit),
      bayDepthLabel:
        op.catalogId === 'window_bay'
          ? formatLengthValue(op.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM, unit)
          : '-',
    }
  })

  const groupedItems = new Map<string, BomExportItemRow>()
  for (const item of doc.items) {
    const key = `${item.catalogId}|${item.name}`
    const dimLabel = formatDimensionsTriple(item.dimensions, unit)
    const existing = groupedItems.get(key)
    if (existing) {
      existing.count++
      existing.dimensionsList.push(dimLabel)
    } else {
      groupedItems.set(key, {
        catalogId: item.catalogId,
        name: item.name,
        count: 1,
        dimensionsList: [dimLabel],
      })
    }
  }

  return {
    title: doc.meta.title,
    variantName: activeVariant?.name,
    themeName: palette.name,
    unit,
    totalFloorAreaSqm: summary.totalFloorAreaSqm,
    totalNetWallAreaSqm: summary.totalNetWallAreaSqm,
    roomCount: rooms.length,
    openingCount: openings.length,
    itemCount: doc.items.length,
    rooms,
    openings,
    items: Array.from(groupedItems.values()),
  }
}

function escapeCsvCell(raw: string | number): string {
  const str = String(raw)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`
  }
  return str
}

function escapeMarkdownCell(raw: string | number): string {
  return String(raw).replaceAll('|', '\\|').replaceAll('\n', ' ')
}

/**
 * Exports scene room areas, openings, and furniture BOM to RFC-4180 CSV with UTF-8 BOM
 * so Microsoft Excel opens Chinese characters cleanly.
 */
export function exportBomToCsv(doc: SceneDocument, options?: { unit?: Unit }): string {
  const data = buildBomExportData(doc, options)
  const unit = data.unit
  const rows: Array<Array<string | number>> = [
    ['[工程概览]'],
    ['指标', '数值'],
    ['项目名称', data.title],
    ...(data.variantName ? [['方案分支', data.variantName]] : []),
    ['纸张主题', data.themeName],
    ['长度单位', unit],
    ['套内总地面面积 (㎡)', data.totalFloorAreaSqm],
    ['墙面总净面积 (㎡)', data.totalNetWallAreaSqm],
    ['识别房间数', data.roomCount],
    ['门窗洞口数', data.openingCount],
    ['家具与构件件数', data.itemCount],
    [],
    ['[房间面积明细]'],
    ['房间名称', '功能类型', '套内地面面积 (㎡)', '墙面净面积 (㎡)'],
    ...data.rooms.map((r) => [r.name, r.roleLabel, r.floorAreaSqm, r.netWallAreaSqm]),
    [],
    ['[门窗洞口明细]'],
    [
      '门窗名称',
      '素材ID',
      '所在墙体',
      `宽度 (${unit})`,
      `高度 (${unit})`,
      `窗台高度 (${unit})`,
      `外挑深度 (${unit})`,
    ],
    ...data.openings.map((op) => [
      op.name,
      op.catalogId,
      op.wallId,
      op.widthLabel,
      op.heightLabel,
      op.sillHeightLabel,
      op.bayDepthLabel,
    ]),
    [],
    ['[家具与构件采购清单 (BOM)]'],
    ['名称', '素材ID', '数量', `规格尺寸 (宽×深×高 ${unit})`],
    ...data.items.map((row) => [
      row.name,
      row.catalogId,
      row.count,
      row.dimensionsList.join(' / '),
    ]),
  ]

  return `\uFEFF${rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n')}\r\n`
}

/**
 * Exports scene room areas, openings, and furniture BOM to GitHub-Flavored Markdown.
 */
export function exportBomToMarkdown(doc: SceneDocument, options?: { unit?: Unit }): string {
  const data = buildBomExportData(doc, options)
  const unit = data.unit
  const lines: string[] = [
    `# ${data.title} — 装修算量与采购清单 (BOM)`,
    '',
    `- **项目主题**：${data.themeName}${data.variantName ? ` · 方案分支：${data.variantName}` : ''}`,
    `- **长度单位**：${unit}（示例基准：${formatLength(100, unit)}）`,
    `- **套内总地面面积**：${data.totalFloorAreaSqm} ㎡`,
    `- **墙面总净面积（扣门窗洞口）**：${data.totalNetWallAreaSqm} ㎡`,
    `- **统计数量**：${data.roomCount} 个房间 · ${data.openingCount} 个门窗 · ${data.itemCount} 件家具与构件`,
    '',
    '## 房间面积明细',
    '',
  ]

  if (data.rooms.length === 0) {
    lines.push('_暂无已识别闭合房间_', '')
  } else {
    lines.push(
      '| 房间名称 | 功能类型 | 套内地面面积 (㎡) | 墙面净面积 (㎡) |',
      '| --- | --- | ---: | ---: |',
    )
    for (const r of data.rooms) {
      lines.push(
        `| ${escapeMarkdownCell(r.name)} | ${escapeMarkdownCell(r.roleLabel)} | ${r.floorAreaSqm} | ${r.netWallAreaSqm} |`,
      )
    }
    lines.push('')
  }

  lines.push('## 门窗洞口明细', '')
  if (data.openings.length === 0) {
    lines.push('_暂无门窗洞口_', '')
  } else {
    lines.push(
      `| 门窗名称 | 素材 ID | 所在墙体 | 宽度 (${unit}) | 高度 (${unit}) | 窗台 (${unit}) | 外挑 (${unit}) |`,
      '| --- | --- | --- | ---: | ---: | ---: | ---: |',
    )
    for (const op of data.openings) {
      lines.push(
        `| ${escapeMarkdownCell(op.name)} | \`${escapeMarkdownCell(op.catalogId)}\` | ${escapeMarkdownCell(op.wallId)} | ${op.widthLabel} | ${op.heightLabel} | ${op.sillHeightLabel} | ${op.bayDepthLabel} |`,
      )
    }
    lines.push('')
  }

  lines.push('## 家具与构件清单', '')
  if (data.items.length === 0) {
    lines.push('_暂无家具与构件_', '')
  } else {
    lines.push(
      `| 名称 | 素材 ID | 数量 | 规格尺寸（宽×深×高 ${unit}） |`,
      '| --- | --- | ---: | --- |',
    )
    for (const row of data.items) {
      lines.push(
        `| ${escapeMarkdownCell(row.name)} | \`${escapeMarkdownCell(row.catalogId)}\` | ${row.count} | ${escapeMarkdownCell(row.dimensionsList.join(' / '))} |`,
      )
    }
    lines.push('')
  }

  return lines.join('\n')
}
