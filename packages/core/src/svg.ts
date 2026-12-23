import { getThemePalette } from '@traceroom/catalog'
import type { SceneDocument } from '@traceroom/schema'
import {
  getOrientedBoxCorners,
  polygonBounds,
  polygonCentroid,
  polygonSignedArea,
  quantize,
} from './math.js'
import { computeWallJoints, getRoomPolygon, getWallGeometry } from './topology.js'

/**
 * Headless 2D architectural white-line blueprint SVG exporter.
 * Uses watertight wall joints and standard 2D architectural door/window symbols.
 */
export function exportSceneToSvg(doc: SceneDocument, padding = 60): string {
  const palette = getThemePalette(doc.meta.theme)
  const pts = doc.floorplan.corners.map((c) => ({ x: c.x, y: c.y }))
  const bounds = polygonBounds(pts)
  const minX = bounds.minX - padding
  const minY = bounds.minY - padding
  const width = Math.max(200, bounds.width + padding * 2)
  const height = Math.max(200, bounds.depth + padding * 2)

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="100%" height="100%">`,
    `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${palette.background}" />`,
  ]

  // Rooms
  for (const room of doc.floorplan.rooms) {
    const poly = getRoomPolygon(doc, room)
    if (poly.length < 3) continue
    const pointStr = poly.map((p) => `${p.x},${p.y}`).join(' ')
    const areaSqm = quantize(Math.abs(polygonSignedArea(poly)) / 10000, 0.1)
    const center = polygonCentroid(poly)
    parts.push(`<polygon points="${pointStr}" fill="${room.floorColor}" stroke="none" />`)
    parts.push(
      `<text x="${center.x}" y="${center.y}" text-anchor="middle" font-family="sans-serif" font-size="14" fill="${palette.detailLine}">${escapeXml(room.name)} (${areaSqm}㎡)</text>`,
    )
  }

  // Items (floor_mat first, then solids)
  const sortedItems = [...doc.items].sort((a, b) => a.transform.z - b.transform.z)
  for (const item of sortedItems) {
    const corners = getOrientedBoxCorners(
      { x: item.transform.x, y: item.transform.y },
      item.dimensions.width,
      item.dimensions.depth,
      item.transform.rotationDeg,
    )
    const pointStr = corners.map((p) => `${quantize(p.x, 0.1)},${quantize(p.y, 0.1)}`).join(' ')
    const dash =
      item.placementType === 'floor_mat' ||
      (item.placementType === 'wall_mounted' && item.transform.z > 120)
        ? ' stroke-dasharray="4 3"'
        : ''
    parts.push(
      `<polygon points="${pointStr}" fill="${item.colors.primary}" fill-opacity="${item.placementType === 'floor_mat' ? '0.65' : '0.92'}" stroke="${palette.primaryLine}" stroke-width="1.6"${dash} />`,
    )
    parts.push(
      `<text x="${item.transform.x}" y="${item.transform.y + 4}" text-anchor="middle" font-family="sans-serif" font-size="10" fill="${palette.primaryLine}">${escapeXml(item.name)}</text>`,
    )
  }

  // Watertight corner joints & wall segments broken cleanly at openings
  const joints = computeWallJoints(doc)

  // Corner joint fills
  for (const cj of joints.cornerJoints) {
    const ptStr = cj.polygon.map((p) => `${quantize(p.x, 0.1)},${quantize(p.y, 0.1)}`).join(' ')
    parts.push(`<polygon points="${ptStr}" fill="${palette.wallTop}" stroke="none" />`)
  }

  // Solid wall segments (excluding openings)
  for (const wall of doc.floorplan.walls) {
    const geom = getWallGeometry(doc, wall.id)
    if (!geom) continue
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
        `<polygon points="${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}" fill="${palette.wallTop}" stroke="none" />`,
      )
      parts.push(
        `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${palette.structuralLine}" stroke-width="2" />`,
      )
      parts.push(
        `<line x1="${p4.x}" y1="${p4.y}" x2="${p3.x}" y2="${p3.y}" stroke="${palette.structuralLine}" stroke-width="2" />`,
      )
    }

    // Standard 2D architectural door & window symbols
    for (const op of wallOpenings) {
      const os = op.offsetCm - op.width / 2
      const oe = op.offsetCm + op.width / 2
      const sPt = { x: geom.start.x + t.x * os, y: geom.start.y + t.y * os }
      const ePt = { x: geom.start.x + t.x * oe, y: geom.start.y + t.y * oe }

      // Jamb cap lines
      parts.push(
        `<line x1="${sPt.x + n.x * halfT}" y1="${sPt.y + n.y * halfT}" x2="${sPt.x - n.x * halfT}" y2="${sPt.y - n.y * halfT}" stroke="${palette.structuralLine}" stroke-width="1.8" />`,
      )
      parts.push(
        `<line x1="${ePt.x + n.x * halfT}" y1="${ePt.y + n.y * halfT}" x2="${ePt.x - n.x * halfT}" y2="${ePt.y - n.y * halfT}" stroke="${palette.structuralLine}" stroke-width="1.8" />`,
      )

      if (op.placementType === 'in_wall') {
        // Window: crisp 3-line sill + double glass lines
        parts.push(
          `<polygon points="${sPt.x + n.x * halfT},${sPt.y + n.y * halfT} ${ePt.x + n.x * halfT},${ePt.y + n.y * halfT} ${ePt.x - n.x * halfT},${ePt.y - n.y * halfT} ${sPt.x - n.x * halfT},${sPt.y - n.y * halfT}" fill="#FFFFFF" fill-opacity="0.8" />`,
        )
        for (const off of [-halfT, -2.5, 2.5, halfT]) {
          parts.push(
            `<line x1="${sPt.x + n.x * off}" y1="${sPt.y + n.y * off}" x2="${ePt.x + n.x * off}" y2="${ePt.y + n.y * off}" stroke="${Math.abs(off) === halfT ? palette.detailLine : palette.primaryLine}" stroke-width="${Math.abs(off) === halfT ? 1.1 : 1.5}" />`,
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
          `<line x1="${hx}" y1="${hy}" x2="${tipX}" y2="${tipY}" stroke="${palette.structuralLine}" stroke-width="3.2" />`,
        )
        parts.push(
          `<path d="M ${tipX} ${tipY} A ${op.width} ${op.width} 0 0 ${sweepFlag} ${lx} ${ly}" fill="none" stroke="${palette.detailLine}" stroke-width="1.2" stroke-dasharray="4 3" />`,
        )
      } else {
        // Sliding door: dual overlapping leaves
        const midX = (sPt.x + ePt.x) / 2
        const midY = (sPt.y + ePt.y) / 2
        parts.push(
          `<line x1="${sPt.x + n.x * 2.5}" y1="${sPt.y + n.y * 2.5}" x2="${midX + t.x * 4 + n.x * 2.5}" y2="${midY + t.y * 4 + n.y * 2.5}" stroke="${palette.primaryLine}" stroke-width="2.4" />`,
        )
        parts.push(
          `<line x1="${midX - t.x * 4 - n.x * 2.5}" y1="${midY - t.y * 4 - n.y * 2.5}" x2="${ePt.x - n.x * 2.5}" y2="${ePt.y - n.y * 2.5}" stroke="${palette.primaryLine}" stroke-width="2.4" />`,
        )
      }
    }
  }

  // Exposed corner joint outer lines only (zero interior seam cross-lines)
  for (const cj of joints.cornerJoints) {
    for (const edge of cj.edges) {
      if (edge.attachedWallId) continue
      parts.push(
        `<line x1="${edge.a.x}" y1="${edge.a.y}" x2="${edge.b.x}" y2="${edge.b.y}" stroke="${palette.structuralLine}" stroke-width="2" />`,
      )
    }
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
