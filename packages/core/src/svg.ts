import {
  type GeometryPart,
  type ThemePalette,
  getCatalogItem,
  getThemePalette,
} from '@traceroom/catalog'
import type { SceneDocument, SceneItem, Unit } from '@traceroom/schema'
import { buildBomSummary } from './digest.js'
import {
  type Vec2,
  degToRad,
  getOrientedBoxCorners,
  localToWorld2D,
  polygonBounds,
  polygonCentroid,
  polygonSignedArea,
  quantize,
} from './math.js'
import { DEFAULT_BAY_DEPTH_CM } from './openings.js'
import {
  computeWallJoints,
  findRoomContainingPoint,
  getRoomPolygon,
  getRoomWalls,
  getWallGeometry,
  getWallRoomSide,
  isWallDivider,
} from './topology.js'
import { formatLength, formatLengthValue } from './units.js'

export interface SvgExportOptions {
  /**
   * - `blueprint`: full architectural sheet with outer wall dimension lines, north arrow,
   *   graphic scale bar, and bottom title block.
   * - `compact`: clean plan-only drawing without title block or outer dimension chains,
   *   suited for AI draft previews and side-by-side variant thumbnails.
   */
  preset?: 'blueprint' | 'compact'
  padding?: number
  unit?: Unit
}

function q(n: number): number {
  return quantize(n, 0.1)
}

function hashSketchy2D(seed: number, step: number): number {
  const x = Math.sin(seed * 12.9898 + step * 78.233) * 43758.5453
  return (x - Math.floor(x)) * 2 - 1
}

function buildSketchySegmentPoints(a: Vec2, b: Vec2): Vec2[] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  if (len < 10) return [a, b]
  const flip = a.x > b.x || (Math.abs(a.x - b.x) < 1e-4 && a.y > b.y)
  const p0 = flip ? b : a
  const p1 = flip ? a : b
  const seed =
    Math.round(p0.x * 10) * 0.37 +
    Math.round(p0.y * 10) * 0.73 +
    Math.round(p1.x * 10) * 1.13 +
    Math.round(p1.y * 10) * 1.91
  const steps = Math.min(14, Math.max(2, Math.round(len / 30)))
  const amp = Math.min(1.25, len * 0.012)
  const nx = -(p1.y - p0.y) / len
  const ny = (p1.x - p0.x) / len
  const pts: Vec2[] = [p0]
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const jitter = hashSketchy2D(seed, i) * Math.sin(Math.PI * t) * amp
    pts.push({
      x: p0.x + (p1.x - p0.x) * t + nx * jitter,
      y: p0.y + (p1.y - p0.y) * t + ny * jitter,
    })
  }
  pts.push(p1)
  return flip ? pts.reverse() : pts
}

function renderStrokeLineSvg(
  a: Vec2,
  b: Vec2,
  stroke: string,
  strokeWidth: string | number,
  sketchy: boolean,
  dashAttr = '',
): string {
  if (!sketchy) {
    return `<line x1="${q(a.x)}" y1="${q(a.y)}" x2="${q(b.x)}" y2="${q(b.y)}" stroke="${stroke}" stroke-width="${strokeWidth}"${dashAttr} />`
  }
  const pts = buildSketchySegmentPoints(a, b)
  const ptStr = pts.map((p) => `${q(p.x)},${q(p.y)}`).join(' ')
  return `<polyline points="${ptStr}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`
}

function renderSketchyPolygonOutlineSvg(
  corners: readonly Vec2[],
  stroke: string,
  strokeWidth: string | number,
  dashAttr = '',
): string {
  const cmds: string[] = []
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % corners.length]
    if (!a || !b) continue
    const pts = buildSketchySegmentPoints(a, b)
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j]
      if (!p) continue
      if (i === 0 && j === 0) cmds.push(`M ${q(p.x)} ${q(p.y)}`)
      else if (j > 0) cmds.push(`L ${q(p.x)} ${q(p.y)}`)
    }
  }
  cmds.push('Z')
  return `<path d="${cmds.join(' ')}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`
}

function resolveSvgPartFill(
  item: SceneItem,
  slot: GeometryPart['colorSlot'],
  theme: SceneDocument['meta']['theme'],
  palette: ThemePalette,
): string {
  if (theme === 'blueprint') {
    return slot === 'frame' ? '#275385' : slot === 'accent' ? '#1E4169' : '#214873'
  }
  if (theme === 'pure_ink') {
    return slot === 'frame' ? '#E4E4E4' : slot === 'accent' ? '#EAEAEA' : '#F8F8F8'
  }
  return item.colors[slot] ?? item.colors.primary ?? palette.wallFill
}

function renderParametricItemSvg(
  item: SceneItem,
  theme: SceneDocument['meta']['theme'],
  palette: ThemePalette,
  sketchy: boolean,
): string {
  const def = getCatalogItem(item.catalogId)
  const rawParts: GeometryPart[] = def
    ? def.buildParts(item.dimensions)
    : [
        {
          kind: 'box',
          x: 0,
          y: 0,
          z: 0,
          width: item.dimensions.width,
          depth: item.dimensions.depth,
          height: item.dimensions.height,
          colorSlot: 'primary',
          edgeLevel: 'primary',
        },
      ]

  const orderedParts = rawParts
    .map((part, index) => ({ part, index }))
    .sort(
      (a, b) =>
        a.part.z + a.part.height - (b.part.z + b.part.height) ||
        a.part.z - b.part.z ||
        a.index - b.index,
    )

  const dashed =
    item.placementType === 'floor_mat' ||
    (item.placementType === 'wall_mounted' && item.transform.z > 120)
  const dashAttr = dashed ? ' stroke-dasharray="4 3"' : ''
  const fillOpacity = item.placementType === 'floor_mat' ? '0.68' : '0.94'
  const center = { x: item.transform.x, y: item.transform.y }

  const lines: string[] = [
    `<g data-item-id="${escapeXml(item.id)}" data-catalog-id="${escapeXml(item.catalogId)}">`,
  ]

  for (const { part } of orderedParts) {
    const wc = localToWorld2D(center, item.transform.rotationDeg, part.x, part.y)
    const fill = resolveSvgPartFill(item, part.colorSlot, theme, palette)
    const stroke = part.edgeLevel === 'primary' ? palette.primaryLine : palette.detailLine
    const strokeWidth = part.edgeLevel === 'primary' ? '1.3' : '0.75'
    const totalRot = q(item.transform.rotationDeg + (part.rotZDeg ?? 0))

    if (part.kind === 'cylinder') {
      const rx = q(Math.max(0.5, Math.max(part.width, part.topWidth ?? part.width) / 2))
      const ry = q(Math.max(0.5, rx * (Math.max(0.3, part.depth) / Math.max(0.6, part.width))))
      const cx = q(wc.x)
      const cy = q(wc.y)
      if (Math.abs(rx - ry) < 0.25) {
        lines.push(
          `<circle cx="${cx}" cy="${cy}" r="${rx}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-width="${strokeWidth}"${dashAttr} />`,
        )
      } else {
        const rotAttr = totalRot !== 0 ? ` transform="rotate(${totalRot} ${cx} ${cy})"` : ''
        lines.push(
          `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-width="${strokeWidth}"${dashAttr}${rotAttr} />`,
        )
      }
      continue
    }

    const rxRad = degToRad(part.rotXDeg ?? 0)
    const ryRad = degToRad(part.rotYDeg ?? 0)
    const effW = Math.max(
      0.5,
      Math.abs(part.width * Math.cos(ryRad)) + Math.abs(part.height * Math.sin(ryRad)),
    )
    const effD = Math.max(
      0.5,
      Math.abs(part.depth * Math.cos(rxRad)) + Math.abs(part.height * Math.sin(rxRad)),
    )
    const corners = getOrientedBoxCorners(wc, effW, effD, totalRot)
    const pointStr = corners.map((p) => `${q(p.x)},${q(p.y)}`).join(' ')
    if (sketchy) {
      lines.push(
        `<polygon points="${pointStr}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="none" />`,
      )
      lines.push(renderSketchyPolygonOutlineSvg(corners, stroke, strokeWidth, dashAttr))
    } else {
      lines.push(
        `<polygon points="${pointStr}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-width="${strokeWidth}"${dashAttr} />`,
      )
    }
  }

  const maxFootprint = Math.max(item.dimensions.width, item.dimensions.depth)
  if (maxFootprint >= 28) {
    const minFootprint = Math.min(item.dimensions.width, item.dimensions.depth)
    const fontSize = q(Math.min(10, Math.max(7.5, minFootprint * 0.16)))
    lines.push(
      `<text x="${q(item.transform.x)}" y="${q(item.transform.y + fontSize * 0.35)}" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" fill="${palette.primaryLine}" paint-order="stroke" stroke="${palette.background}" stroke-width="2.2" stroke-linejoin="round">${escapeXml(item.name)}</text>`,
    )
  }

  lines.push('</g>')
  return lines.join('\n')
}

function renderDimensionLineSvg(
  a: Vec2,
  b: Vec2,
  outwardNormal: Vec2,
  offsetCm: number,
  label: string,
  palette: ThemePalette,
): string {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  if (len < 1) return ''
  const tx = dx / len
  const ty = dy / len
  const nx = outwardNormal.x
  const ny = outwardNormal.y

  const p1 = { x: a.x + nx * offsetCm, y: a.y + ny * offsetCm }
  const p2 = { x: b.x + nx * offsetCm, y: b.y + ny * offsetCm }
  const w1s = { x: a.x + nx * 6, y: a.y + ny * 6 }
  const w1e = { x: p1.x + nx * 8, y: p1.y + ny * 8 }
  const w2s = { x: b.x + nx * 6, y: b.y + ny * 6 }
  const w2e = { x: p2.x + nx * 8, y: p2.y + ny * 8 }

  // 45-degree architectural slash ticks
  const tickHalf = 4.2
  const sx = (tx + nx) * Math.SQRT1_2 * tickHalf
  const sy = (ty + ny) * Math.SQRT1_2 * tickHalf

  const midX = (p1.x + p2.x) / 2 + nx * 9
  const midY = (p1.y + p2.y) / 2 + ny * 9
  let textAngle = (Math.atan2(dy, dx) * 180) / Math.PI
  if (textAngle > 90 || textAngle <= -90) {
    textAngle += 180
  }
  const rotDeg = q(textAngle)
  const rotAttr =
    Math.abs(rotDeg) > 0.5 ? ` transform="rotate(${rotDeg} ${q(midX)} ${q(midY)})"` : ''

  return [
    `<line x1="${q(w1s.x)}" y1="${q(w1s.y)}" x2="${q(w1e.x)}" y2="${q(w1e.y)}" stroke="${palette.auxLine}" stroke-width="0.7" />`,
    `<line x1="${q(w2s.x)}" y1="${q(w2s.y)}" x2="${q(w2e.x)}" y2="${q(w2e.y)}" stroke="${palette.auxLine}" stroke-width="0.7" />`,
    `<line x1="${q(p1.x)}" y1="${q(p1.y)}" x2="${q(p2.x)}" y2="${q(p2.y)}" stroke="${palette.detailLine}" stroke-width="0.95" />`,
    `<line x1="${q(p1.x - sx)}" y1="${q(p1.y - sy)}" x2="${q(p1.x + sx)}" y2="${q(p1.y + sy)}" stroke="${palette.primaryLine}" stroke-width="1.35" />`,
    `<line x1="${q(p2.x - sx)}" y1="${q(p2.y - sy)}" x2="${q(p2.x + sx)}" y2="${q(p2.y + sy)}" stroke="${palette.primaryLine}" stroke-width="1.35" />`,
    `<text x="${q(midX)}" y="${q(midY)}" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10.5" fill="${palette.primaryLine}"${rotAttr}>${escapeXml(label)}</text>`,
  ].join('\n')
}

function renderNorthArrowSvg(cx: number, cy: number, palette: ThemePalette): string {
  const x = q(cx)
  const y = q(cy)
  return [
    '<g data-layer="north-arrow">',
    `<circle cx="${x}" cy="${y}" r="16" fill="${palette.background}" stroke="${palette.detailLine}" stroke-width="1" />`,
    `<polygon points="${x},${q(y - 12)} ${q(x + 6)},${q(y + 9)} ${x},${q(y + 4)}" fill="${palette.structuralLine}" stroke="${palette.structuralLine}" stroke-width="0.8" />`,
    `<polygon points="${x},${q(y - 12)} ${q(x - 6)},${q(y + 9)} ${x},${q(y + 4)}" fill="${palette.background}" stroke="${palette.structuralLine}" stroke-width="0.9" />`,
    `<text x="${x}" y="${q(y - 20)}" text-anchor="middle" font-family="sans-serif" font-size="10" font-weight="700" fill="${palette.structuralLine}">N</text>`,
    '</g>',
  ].join('\n')
}

function renderScaleBarSvg(
  x: number,
  y: number,
  maxWidth: number,
  unit: Unit,
  palette: ThemePalette,
): string {
  const candidates = [500, 400, 300, 200, 100, 50]
  const target = Math.max(50, maxWidth * 0.24)
  const barCm =
    candidates.find((c) => c <= maxWidth * 0.4 && c <= target * 1.35) ??
    candidates.find((c) => c <= maxWidth * 0.4) ??
    100
  const seg = barCm / 4
  const barH = 5.5
  const sx = q(x)
  const sy = q(y)
  const parts: string[] = ['<g data-layer="scale-bar">']
  for (let i = 0; i < 4; i++) {
    const fill = i % 2 === 0 ? palette.structuralLine : palette.background
    parts.push(
      `<rect x="${q(sx + seg * i)}" y="${sy}" width="${q(seg)}" height="${barH}" fill="${fill}" stroke="${palette.structuralLine}" stroke-width="0.9" />`,
    )
  }
  parts.push(
    `<text x="${sx}" y="${q(sy - 4)}" text-anchor="start" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9.5" fill="${palette.detailLine}">0</text>`,
    `<text x="${q(sx + barCm / 2)}" y="${q(sy - 4)}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9.5" fill="${palette.detailLine}">${escapeXml(formatLengthValue(barCm / 2, unit))}</text>`,
    `<text x="${q(sx + barCm)}" y="${q(sy - 4)}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9.5" fill="${palette.primaryLine}">${escapeXml(formatLength(barCm, unit))}</text>`,
    '</g>',
  )
  return parts.join('\n')
}

function renderTitleBlockSvg(
  doc: SceneDocument,
  unit: Unit,
  palette: ThemePalette,
  x: number,
  y: number,
  width: number,
  height: number,
): string {
  const bom = buildBomSummary(doc)
  const activeVariant = doc.variants?.find((v) => v.id === doc.activeVariantId)
  const col1 = x + width * 0.44
  const col2 = x + width * 0.78
  const titleText = activeVariant ? `${doc.meta.title} · ${activeVariant.name}` : doc.meta.title

  return [
    '<g data-layer="title-block">',
    `<rect x="${q(x)}" y="${q(y)}" width="${q(width)}" height="${q(height)}" fill="${palette.background}" stroke="${palette.structuralLine}" stroke-width="1.35" />`,
    `<line x1="${q(col1)}" y1="${q(y)}" x2="${q(col1)}" y2="${q(y + height)}" stroke="${palette.detailLine}" stroke-width="0.9" />`,
    `<line x1="${q(col2)}" y1="${q(y)}" x2="${q(col2)}" y2="${q(y + height)}" stroke="${palette.detailLine}" stroke-width="0.9" />`,
    `<text x="${q(x + 12)}" y="${q(y + 24)}" font-family="sans-serif" font-size="13" font-weight="700" fill="${palette.structuralLine}">${escapeXml(titleText)}</text>`,
    `<text x="${q(x + 12)}" y="${q(y + 44)}" font-family="sans-serif" font-size="9.5" fill="${palette.detailLine}">TraceRoom 描间 · 2D 建筑白描平面图</text>`,
    `<text x="${q(col1 + 12)}" y="${q(y + 23)}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10.5" fill="${palette.primaryLine}">套内 ${bom.totalFloorAreaSqm} ㎡ · 墙净 ${bom.totalNetWallAreaSqm} ㎡</text>`,
    `<text x="${q(col1 + 12)}" y="${q(y + 43)}" font-family="sans-serif" font-size="9.5" fill="${palette.detailLine}">${doc.floorplan.rooms.length} 房间 · ${doc.openings.length} 门窗 · ${doc.items.length} 家具构件</text>`,
    `<text x="${q(col2 + 12)}" y="${q(y + 23)}" font-family="sans-serif" font-size="10" fill="${palette.primaryLine}">主题：${escapeXml(palette.name)}</text>`,
    `<text x="${q(col2 + 12)}" y="${q(y + 43)}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10" fill="${palette.detailLine}">单位：${escapeXml(unit)}</text>`,
    '</g>',
  ].join('\n')
}

/**
 * Headless 2D architectural white-line blueprint SVG exporter.
 * Uses watertight wall joints, parametric furniture top-down projections,
 * standard 2D architectural door/window symbols, and optional blueprint annotations.
 */
export function exportSceneToSvg(doc: SceneDocument, options?: number | SvgExportOptions): string {
  const resolved: SvgExportOptions =
    typeof options === 'number' ? { preset: 'compact', padding: options } : (options ?? {})
  const preset = resolved.preset ?? 'blueprint'
  const unit = resolved.unit ?? doc.meta.unit
  const sketchy = Boolean(doc.meta.sketchyMode)
  const palette = getThemePalette(doc.meta.theme)

  const boundPts: Vec2[] = doc.floorplan.corners.map((c) => ({ x: c.x, y: c.y }))
  for (const wall of doc.floorplan.walls) {
    const geom = getWallGeometry(doc, wall.id)
    if (!geom || isWallDivider(wall)) continue
    const halfT = wall.thickness / 2
    for (const pt of [geom.start, geom.end]) {
      boundPts.push(
        { x: pt.x + geom.frontNormal.x * halfT, y: pt.y + geom.frontNormal.y * halfT },
        { x: pt.x - geom.frontNormal.x * halfT, y: pt.y - geom.frontNormal.y * halfT },
      )
    }
    for (const op of doc.openings) {
      if (op.wallId !== wall.id || op.catalogId !== 'window_bay') continue
      const os = op.offsetCm - op.width / 2
      const oe = op.offsetCm + op.width / 2
      const sPt = { x: geom.start.x + geom.tangent.x * os, y: geom.start.y + geom.tangent.y * os }
      const ePt = { x: geom.start.x + geom.tangent.x * oe, y: geom.start.y + geom.tangent.y * oe }
      const mid = {
        x: geom.start.x + geom.tangent.x * op.offsetCm,
        y: geom.start.y + geom.tangent.y * op.offsetCm,
      }
      const frontIn = findRoomContainingPoint(doc, {
        x: mid.x + geom.frontNormal.x * 24,
        y: mid.y + geom.frontNormal.y * 24,
      })
      const backIn = findRoomContainingPoint(doc, {
        x: mid.x + geom.backNormal.x * 24,
        y: mid.y + geom.backNormal.y * 24,
      })
      const outN = backIn && !frontIn ? geom.frontNormal : geom.backNormal
      const outerOff = halfT + (op.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM)
      boundPts.push(
        { x: sPt.x + outN.x * outerOff, y: sPt.y + outN.y * outerOff },
        { x: ePt.x + outN.x * outerOff, y: ePt.y + outN.y * outerOff },
      )
    }
  }
  for (const item of doc.items) {
    const corners = getOrientedBoxCorners(
      { x: item.transform.x, y: item.transform.y },
      item.dimensions.width,
      item.dimensions.depth,
      item.transform.rotationDeg,
    )
    boundPts.push(...corners)
  }

  const hasGeometry = boundPts.length > 0
  const bounds = hasGeometry
    ? polygonBounds(boundPts)
    : { minX: 0, minY: 0, maxX: 400, maxY: 300, width: 400, depth: 300 }

  let minX: number
  let minY: number
  let width: number
  let height: number
  const titleBlockH = 58
  const sheetPad = 18

  if (preset === 'blueprint') {
    const padTop = resolved.padding ?? 102
    const padSide = resolved.padding ?? 102
    const padBottom = (resolved.padding ?? 102) + titleBlockH + 46
    const rawMinX = bounds.minX - padSide
    const rawWidth = Math.max(200, bounds.width + padSide * 2)
    const minSheetWidth = 560
    const extraX = Math.max(0, (minSheetWidth - rawWidth) / 2)
    minX = q(rawMinX - extraX)
    width = q(rawWidth + extraX * 2)
    minY = q(bounds.minY - padTop)
    height = q(Math.max(360, bounds.depth + padTop + padBottom))
  } else {
    const padding = resolved.padding ?? 60
    minX = q(bounds.minX - padding)
    minY = q(bounds.minY - padding)
    width = q(Math.max(200, bounds.width + padding * 2))
    height = q(Math.max(200, bounds.depth + padding * 2))
  }

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="100%" height="100%"${sketchy ? ' data-sketchy="true"' : ''}>`,
    `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${palette.background}" />`,
  ]

  // Rooms
  for (const room of doc.floorplan.rooms) {
    const poly = getRoomPolygon(doc, room)
    if (poly.length < 3) continue
    const pointStr = poly.map((p) => `${q(p.x)},${q(p.y)}`).join(' ')
    const areaSqm = quantize(Math.abs(polygonSignedArea(poly)) / 10000, 0.1)
    const center = polygonCentroid(poly)
    parts.push(`<polygon points="${pointStr}" fill="${room.floorColor}" stroke="none" />`)
    parts.push(
      `<text x="${q(center.x)}" y="${q(center.y)}" text-anchor="middle" font-family="sans-serif" font-size="14" fill="${palette.detailLine}">${escapeXml(room.name)} (${areaSqm}㎡)</text>`,
    )
  }

  // Parametric furniture & structure items (floor_mat / lower Z first)
  const sortedItems = [...doc.items].sort((a, b) => {
    const aMat = a.placementType === 'floor_mat' ? 0 : 1
    const bMat = b.placementType === 'floor_mat' ? 0 : 1
    return aMat - bMat || a.transform.z - b.transform.z
  })
  for (const item of sortedItems) {
    parts.push(renderParametricItemSvg(item, doc.meta.theme, palette, sketchy))
  }

  // Watertight corner joints & wall segments broken cleanly at openings
  const joints = computeWallJoints(doc)

  // Corner joint fills
  for (const cj of joints.cornerJoints) {
    const ptStr = cj.polygon.map((p) => `${q(p.x)},${q(p.y)}`).join(' ')
    parts.push(`<polygon points="${ptStr}" fill="${palette.wallTop}" stroke="none" />`)
  }

  // Solid wall segments (excluding openings) & virtual room dividers
  for (const wall of doc.floorplan.walls) {
    const geom = getWallGeometry(doc, wall.id)
    if (!geom) continue
    if (isWallDivider(wall)) {
      parts.push(
        renderStrokeLineSvg(
          geom.start,
          geom.end,
          palette.detailLine,
          1.5,
          sketchy,
          ' stroke-dasharray="8 5"',
        ),
      )
      continue
    }
    const trim = joints.wallTrims.get(wall.id)
    const segStart = trim?.trimStart ?? 0
    const segEnd = geom.length - (trim?.trimEnd ?? 0)
    const halfT = wall.thickness / 2
    const wallOpenings = doc.openings
      .filter((o) => o.wallId === wall.id)
      .sort((a, b) => a.offsetCm - b.offsetCm)

    let cursor = segStart
    const solidSpans: Array<[number, number]> = []
    for (const op of wallOpenings) {
      const os = Math.max(segStart, op.offsetCm - op.width / 2)
      const oe = Math.min(segEnd, op.offsetCm + op.width / 2)
      if (os > cursor + 0.5) solidSpans.push([cursor, os])
      cursor = Math.max(cursor, oe)
    }
    if (segEnd > cursor + 0.5) solidSpans.push([cursor, segEnd])

    const n = geom.frontNormal
    const t = geom.tangent
    for (const [s, e] of solidSpans) {
      const p1 = {
        x: geom.start.x + t.x * s + n.x * halfT,
        y: geom.start.y + t.y * s + n.y * halfT,
      }
      const p2 = {
        x: geom.start.x + t.x * e + n.x * halfT,
        y: geom.start.y + t.y * e + n.y * halfT,
      }
      const p3 = {
        x: geom.start.x + t.x * e - n.x * halfT,
        y: geom.start.y + t.y * e - n.y * halfT,
      }
      const p4 = {
        x: geom.start.x + t.x * s - n.x * halfT,
        y: geom.start.y + t.y * s - n.y * halfT,
      }
      parts.push(
        `<polygon points="${q(p1.x)},${q(p1.y)} ${q(p2.x)},${q(p2.y)} ${q(p3.x)},${q(p3.y)} ${q(p4.x)},${q(p4.y)}" fill="${palette.wallTop}" stroke="none" />`,
      )
      parts.push(renderStrokeLineSvg(p1, p2, palette.structuralLine, 2, sketchy))
      parts.push(renderStrokeLineSvg(p4, p3, palette.structuralLine, 2, sketchy))
    }

    // Standard 2D architectural door & window symbols
    for (const op of wallOpenings) {
      const os = op.offsetCm - op.width / 2
      const oe = op.offsetCm + op.width / 2
      const sPt = { x: geom.start.x + t.x * os, y: geom.start.y + t.y * os }
      const ePt = { x: geom.start.x + t.x * oe, y: geom.start.y + t.y * oe }

      // Jamb cap lines
      parts.push(
        `<line x1="${q(sPt.x + n.x * halfT)}" y1="${q(sPt.y + n.y * halfT)}" x2="${q(sPt.x - n.x * halfT)}" y2="${q(sPt.y - n.y * halfT)}" stroke="${palette.structuralLine}" stroke-width="1.8" />`,
      )
      parts.push(
        `<line x1="${q(ePt.x + n.x * halfT)}" y1="${q(ePt.y + n.y * halfT)}" x2="${q(ePt.x - n.x * halfT)}" y2="${q(ePt.y - n.y * halfT)}" stroke="${palette.structuralLine}" stroke-width="1.8" />`,
      )

      if (op.catalogId === 'window_bay') {
        const mid = {
          x: geom.start.x + t.x * op.offsetCm,
          y: geom.start.y + t.y * op.offsetCm,
        }
        const frontIn = findRoomContainingPoint(doc, {
          x: mid.x + geom.frontNormal.x * 24,
          y: mid.y + geom.frontNormal.y * 24,
        })
        const backIn = findRoomContainingPoint(doc, {
          x: mid.x + geom.backNormal.x * 24,
          y: mid.y + geom.backNormal.y * 24,
        })
        const outN = backIn && !frontIn ? geom.frontNormal : geom.backNormal
        const inN = { x: -outN.x, y: -outN.y }
        const bayD = op.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM
        const outerOff = halfT + bayD
        const b1 = { x: sPt.x + inN.x * halfT, y: sPt.y + inN.y * halfT }
        const b2 = { x: ePt.x + inN.x * halfT, y: ePt.y + inN.y * halfT }
        const b3 = { x: ePt.x + outN.x * outerOff, y: ePt.y + outN.y * outerOff }
        const b4 = { x: sPt.x + outN.x * outerOff, y: sPt.y + outN.y * outerOff }
        const gOut = outerOff - 3
        const g1 = { x: sPt.x + outN.x * halfT + t.x * 3, y: sPt.y + outN.y * halfT + t.y * 3 }
        const g2 = { x: sPt.x + outN.x * gOut + t.x * 3, y: sPt.y + outN.y * gOut + t.y * 3 }
        const g3 = { x: ePt.x + outN.x * gOut - t.x * 3, y: ePt.y + outN.y * gOut - t.y * 3 }
        const g4 = { x: ePt.x + outN.x * halfT - t.x * 3, y: ePt.y + outN.y * halfT - t.y * 3 }
        parts.push(
          `<polygon points="${q(b1.x)},${q(b1.y)} ${q(b2.x)},${q(b2.y)} ${q(b3.x)},${q(b3.y)} ${q(b4.x)},${q(b4.y)}" fill="#FFFFFF" fill-opacity="0.88" stroke="${palette.structuralLine}" stroke-width="1.6" />`,
        )
        parts.push(
          `<polyline points="${q(g1.x)},${q(g1.y)} ${q(g2.x)},${q(g2.y)} ${q(g3.x)},${q(g3.y)} ${q(g4.x)},${q(g4.y)}" fill="none" stroke="${palette.primaryLine}" stroke-width="1.2" />`,
        )
      } else if (op.placementType === 'in_wall') {
        // Window: crisp 3-line sill + double glass lines
        parts.push(
          `<polygon points="${q(sPt.x + n.x * halfT)},${q(sPt.y + n.y * halfT)} ${q(ePt.x + n.x * halfT)},${q(ePt.y + n.y * halfT)} ${q(ePt.x - n.x * halfT)},${q(ePt.y - n.y * halfT)} ${q(sPt.x - n.x * halfT)},${q(sPt.y - n.y * halfT)}" fill="#FFFFFF" fill-opacity="0.8" />`,
        )
        for (const off of [-halfT, -2.5, 2.5, halfT]) {
          parts.push(
            `<line x1="${q(sPt.x + n.x * off)}" y1="${q(sPt.y + n.y * off)}" x2="${q(ePt.x + n.x * off)}" y2="${q(ePt.y + n.y * off)}" stroke="${Math.abs(off) === halfT ? palette.detailLine : palette.primaryLine}" stroke-width="${Math.abs(off) === halfT ? 1.1 : 1.5}" />`,
          )
        }
      } else if (op.catalogId === 'door_single') {
        // Single swing door: solid open leaf + 90deg arc
        const swingNormal = op.swing?.side === 'back' ? geom.backNormal : geom.frontNormal
        const isStartHinge = (op.swing?.hinge ?? 'start') === 'start'
        const hingePt = isStartHinge ? sPt : ePt
        const latchPt = isStartHinge ? ePt : sPt
        const hx = hingePt.x + swingNormal.x * halfT
        const hy = hingePt.y + swingNormal.y * halfT
        const lx = latchPt.x + swingNormal.x * halfT
        const ly = latchPt.y + swingNormal.y * halfT
        const tipX = hx + swingNormal.x * op.width
        const tipY = hy + swingNormal.y * op.width
        const sweepFlag = (tipX - hx) * (ly - hy) - (tipY - hy) * (lx - hx) > 0 ? 1 : 0
        parts.push(
          `<line x1="${q(hx)}" y1="${q(hy)}" x2="${q(tipX)}" y2="${q(tipY)}" stroke="${palette.structuralLine}" stroke-width="3.2" />`,
        )
        parts.push(
          `<path d="M ${q(tipX)} ${q(tipY)} A ${q(op.width)} ${q(op.width)} 0 0 ${sweepFlag} ${q(lx)} ${q(ly)}" fill="none" stroke="${palette.detailLine}" stroke-width="1.2" stroke-dasharray="4 3" />`,
        )
      } else if (op.catalogId === 'door_double') {
        // Double swing door: two symmetric open leaves + twin 90deg arcs meeting at center
        const swingNormal = op.swing?.side === 'back' ? geom.backNormal : geom.frontNormal
        const leafW = op.width / 2
        const midPt = { x: (sPt.x + ePt.x) / 2, y: (sPt.y + ePt.y) / 2 }
        const mx = midPt.x + swingNormal.x * halfT
        const my = midPt.y + swingNormal.y * halfT
        for (const hingePt of [sPt, ePt]) {
          const hx = hingePt.x + swingNormal.x * halfT
          const hy = hingePt.y + swingNormal.y * halfT
          const tipX = hx + swingNormal.x * leafW
          const tipY = hy + swingNormal.y * leafW
          const sweepFlag = (tipX - hx) * (my - hy) - (tipY - hy) * (mx - hx) > 0 ? 1 : 0
          parts.push(
            `<line x1="${q(hx)}" y1="${q(hy)}" x2="${q(tipX)}" y2="${q(tipY)}" stroke="${palette.structuralLine}" stroke-width="2.8" />`,
          )
          parts.push(
            `<path d="M ${q(tipX)} ${q(tipY)} A ${q(leafW)} ${q(leafW)} 0 0 ${sweepFlag} ${q(mx)} ${q(my)}" fill="none" stroke="${palette.detailLine}" stroke-width="1.2" stroke-dasharray="4 3" />`,
          )
        }
      } else if (op.catalogId === 'door_arch') {
        // Cased archway: dashed overhead lintel lines, zero leaf obstruction
        parts.push(
          `<line x1="${q(sPt.x + n.x * halfT)}" y1="${q(sPt.y + n.y * halfT)}" x2="${q(ePt.x + n.x * halfT)}" y2="${q(ePt.y + n.y * halfT)}" stroke="${palette.auxLine}" stroke-width="1.1" stroke-dasharray="4 3" />`,
        )
        parts.push(
          `<line x1="${q(sPt.x - n.x * halfT)}" y1="${q(sPt.y - n.y * halfT)}" x2="${q(ePt.x - n.x * halfT)}" y2="${q(ePt.y - n.y * halfT)}" stroke="${palette.auxLine}" stroke-width="1.1" stroke-dasharray="4 3" />`,
        )
      } else {
        // Sliding door: dual overlapping leaves
        const midX = (sPt.x + ePt.x) / 2
        const midY = (sPt.y + ePt.y) / 2
        parts.push(
          `<line x1="${q(sPt.x + n.x * 2.5)}" y1="${q(sPt.y + n.y * 2.5)}" x2="${q(midX + t.x * 4 + n.x * 2.5)}" y2="${q(midY + t.y * 4 + n.y * 2.5)}" stroke="${palette.primaryLine}" stroke-width="2.4" />`,
        )
        parts.push(
          `<line x1="${q(midX - t.x * 4 - n.x * 2.5)}" y1="${q(midY - t.y * 4 - n.y * 2.5)}" x2="${q(ePt.x - n.x * 2.5)}" y2="${q(ePt.y - n.y * 2.5)}" stroke="${palette.primaryLine}" stroke-width="2.4" />`,
        )
      }
    }
  }

  // Exposed corner joint outer lines only (zero interior seam cross-lines)
  for (const cj of joints.cornerJoints) {
    for (const edge of cj.edges) {
      if (edge.attachedWallId) continue
      parts.push(renderStrokeLineSvg(edge.a, edge.b, palette.structuralLine, 2, sketchy))
    }
  }

  // Blueprint architectural annotations (outer dimensions, north arrow, scale bar, title block)
  if (preset === 'blueprint') {
    const dimLines: string[] = []
    if (doc.floorplan.corners.length >= 2) {
      const planBounds = polygonBounds(doc.floorplan.corners)
      const planCenter = {
        x: (planBounds.minX + planBounds.maxX) / 2,
        y: (planBounds.minY + planBounds.maxY) / 2,
      }
      const wallToRooms = new Map<string, string[]>()
      for (const room of doc.floorplan.rooms) {
        for (const w of getRoomWalls(doc, room)) {
          const list = wallToRooms.get(w.id) ?? []
          list.push(room.id)
          wallToRooms.set(w.id, list)
        }
      }

      let hasFullNorthSpan = false
      let hasFullWestSpan = false

      for (const wall of doc.floorplan.walls) {
        if (isWallDivider(wall)) continue
        const geom = getWallGeometry(doc, wall.id)
        if (!geom || geom.length < 25) continue
        const adjRooms = wallToRooms.get(wall.id) ?? []
        if (adjRooms.length >= 2) continue

        let outward: Vec2
        if (adjRooms.length === 1 && adjRooms[0]) {
          const side = getWallRoomSide(doc, wall.id, adjRooms[0])
          outward = side ? { x: -side.inwardNormal.x, y: -side.inwardNormal.y } : geom.frontNormal
        } else {
          const mid = {
            x: (geom.start.x + geom.end.x) / 2,
            y: (geom.start.y + geom.end.y) / 2,
          }
          const toOut =
            (mid.x - planCenter.x) * geom.frontNormal.x +
            (mid.y - planCenter.y) * geom.frontNormal.y
          outward = toOut >= 0 ? geom.frontNormal : geom.backNormal
        }

        const maxBay = doc.openings
          .filter((o) => o.wallId === wall.id && o.catalogId === 'window_bay')
          .reduce((acc, o) => Math.max(acc, o.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM), 0)
        const offsetCm = wall.thickness / 2 + maxBay + 28
        dimLines.push(
          renderDimensionLineSvg(
            geom.start,
            geom.end,
            outward,
            offsetCm,
            formatLength(geom.length, unit),
            palette,
          ),
        )

        if (
          Math.abs(geom.start.y - planBounds.minY) < 2 &&
          Math.abs(geom.end.y - planBounds.minY) < 2 &&
          Math.abs(geom.length - planBounds.width) < 2
        ) {
          hasFullNorthSpan = true
        }
        if (
          Math.abs(geom.start.x - planBounds.minX) < 2 &&
          Math.abs(geom.end.x - planBounds.minX) < 2 &&
          Math.abs(geom.length - planBounds.depth) < 2
        ) {
          hasFullWestSpan = true
        }
      }

      if (!hasFullNorthSpan && planBounds.width >= 30) {
        dimLines.push(
          renderDimensionLineSvg(
            { x: planBounds.minX, y: planBounds.minY },
            { x: planBounds.maxX, y: planBounds.minY },
            { x: 0, y: -1 },
            Math.max(66, bounds.minY < planBounds.minY ? planBounds.minY - bounds.minY + 46 : 66),
            formatLength(planBounds.width, unit),
            palette,
          ),
        )
      }
      if (!hasFullWestSpan && planBounds.depth >= 30) {
        dimLines.push(
          renderDimensionLineSvg(
            { x: planBounds.minX, y: planBounds.minY },
            { x: planBounds.minX, y: planBounds.maxY },
            { x: -1, y: 0 },
            Math.max(66, bounds.minX < planBounds.minX ? planBounds.minX - bounds.minX + 46 : 66),
            formatLength(planBounds.depth, unit),
            palette,
          ),
        )
      }
    }

    if (dimLines.length > 0) {
      parts.push('<g data-layer="dimensions">', ...dimLines, '</g>')
    }

    const titleY = minY + height - sheetPad - titleBlockH
    parts.push(renderNorthArrowSvg(minX + width - 38, minY + 42, palette))
    parts.push(
      renderScaleBarSvg(minX + sheetPad + 4, titleY - 18, width - sheetPad * 2, unit, palette),
    )
    parts.push(
      renderTitleBlockSvg(
        doc,
        unit,
        palette,
        minX + sheetPad,
        titleY,
        width - sheetPad * 2,
        titleBlockH,
      ),
    )
  }

  parts.push('</svg>')
  return parts.join('\n')
}

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
