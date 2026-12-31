import type { ThemePalette } from '@traceroom/catalog'
import {
  type Vec2,
  findRoomContainingPoint,
  getRoomPolygon,
  getWallGeometry,
  polygonBounds,
  polygonSignedArea,
} from '@traceroom/core'
import type { RoomMeta, SceneDocument } from '@traceroom/schema'
import * as THREE from 'three'
import { createWideLineFromSegments, disposeObject3D } from '../shared/materials.js'

/**
 * Sutherland-Hodgman 2D polygon clip against a convex polygon (CCW or CW).
 */
function clipPolygonToConvex(subject: readonly Vec2[], clip: readonly Vec2[]): Vec2[] {
  if (subject.length < 3 || clip.length < 3) return []
  const clipArea = polygonSignedArea(clip)
  if (Math.abs(clipArea) < 1e-4) return []
  const sign = clipArea >= 0 ? 1 : -1

  let output = [...subject]
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i]
    const b = clip[(i + 1) % clip.length]
    if (!a || !b) continue
    const input = output
    output = []
    if (input.length === 0) break

    const isInside = (p: Vec2): boolean =>
      ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) * sign >= -1e-4

    const intersect = (s: Vec2, e: Vec2): Vec2 => {
      const dx1 = e.x - s.x
      const dy1 = e.y - s.y
      const dx2 = b.x - a.x
      const dy2 = b.y - a.y
      const denom = dx1 * dy2 - dy1 * dx2
      if (Math.abs(denom) < 1e-6) return e
      const t = ((a.x - s.x) * dy2 - (a.y - s.y) * dx2) / denom
      return { x: s.x + t * dx1, y: s.y + t * dy1 }
    }

    let s = input[input.length - 1]
    for (const e of input) {
      if (!s) {
        s = e
        continue
      }
      if (isInside(e)) {
        if (!isInside(s)) output.push(intersect(s, e))
        output.push(e)
      } else if (isInside(s)) {
        output.push(intersect(s, e))
      }
      s = e
    }
  }
  return output
}

/**
 * Clips a convex subject polygon (e.g. a projected window sun quad) against any simple
 * convex OR concave room polygon (e.g. L-shaped or U-shaped rooms) by triangulating the
 * room contour first and clipping against each convex triangle cleanly.
 */
export function clipPolygonToConcavePolygon(
  subject: readonly Vec2[],
  roomPoly: readonly Vec2[],
): Vec2[][] {
  if (subject.length < 3 || roomPoly.length < 3) return []
  const contour: THREE.Vector2[] = []
  for (const pt of roomPoly) {
    const prev = contour[contour.length - 1]
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1e-4) continue
    contour.push(new THREE.Vector2(pt.x, pt.y))
  }
  if (
    contour.length >= 2 &&
    contour[0] &&
    contour[contour.length - 1] &&
    Math.hypot(
      contour[0].x - (contour[contour.length - 1]?.x ?? 0),
      contour[0].y - (contour[contour.length - 1]?.y ?? 0),
    ) < 1e-4
  ) {
    contour.pop()
  }
  if (contour.length < 3) return []

  const faces = THREE.ShapeUtils.triangulateShape(contour, [])
  const pieces: Vec2[][] = []
  for (const face of faces) {
    const a = contour[face[0] ?? -1]
    const b = contour[face[1] ?? -1]
    const c = contour[face[2] ?? -1]
    if (!a || !b || !c) continue
    const clipped = clipPolygonToConvex(subject, [
      { x: a.x, y: a.y },
      { x: b.x, y: b.y },
      { x: c.x, y: c.y },
    ])
    if (clipped.length >= 3 && Math.abs(polygonSignedArea(clipped)) > 0.5) {
      pieces.push(clipped)
    }
  }
  return pieces
}

function buildSunPatchGeometry(pieces: readonly Vec2[][]): THREE.BufferGeometry | null {
  const positions: number[] = []
  for (const poly of pieces) {
    const p0 = poly[0]
    if (!p0 || poly.length < 3) continue
    for (let i = 1; i + 1 < poly.length; i++) {
      const p1 = poly[i]
      const p2 = poly[i + 1]
      if (!p1 || !p2) continue
      positions.push(p0.x, 0, p0.y, p1.x, 0, p1.y, p2.x, 0, p2.y)
    }
  }
  if (positions.length === 0) return null
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.computeVertexNormals()
  return geom
}

export class FloorLayer {
  readonly gridGroup = new THREE.Group()
  readonly floorGroup = new THREE.Group()
  readonly sunGroup = new THREE.Group()
  private readonly floorMeshToRoomId = new Map<THREE.Object3D, string>()

  constructor(private readonly resolution: THREE.Vector2) {}

  build(doc: SceneDocument, palette: ThemePalette): void {
    for (const group of [this.gridGroup, this.floorGroup, this.sunGroup]) {
      disposeObject3D(group)
      group.clear()
    }
    this.floorMeshToRoomId.clear()

    this.buildPaperGrid(doc, palette)
    this.buildFloors(doc, palette)
    this.buildSunPatches(doc, palette)
  }

  pickRoom(raycaster: THREE.Raycaster): string | null {
    for (const hit of raycaster.intersectObjects(this.floorGroup.children, false)) {
      const id = this.floorMeshToRoomId.get(hit.object)
      if (id) return id
    }
    return null
  }

  private buildPaperGrid(doc: SceneDocument, palette: ThemePalette): void {
    const bounds =
      doc.floorplan.corners.length > 0
        ? polygonBounds(doc.floorplan.corners)
        : { minX: 0, minY: 0, maxX: 600, maxY: 500, width: 600, depth: 500 }
    const pad = 550
    const minX = Math.floor((bounds.minX - pad) / 50) * 50
    const maxX = Math.ceil((bounds.maxX + pad) / 50) * 50
    const minY = Math.floor((bounds.minY - pad) / 50) * 50
    const maxY = Math.ceil((bounds.maxY + pad) / 50) * 50

    const verts: number[] = []
    for (let x = minX; x <= maxX; x += 50) {
      verts.push(x, -0.9, minY, x, -0.9, maxY)
    }
    for (let y = minY; y <= maxY; y += 50) {
      verts.push(minX, -0.9, y, maxX, -0.9, y)
    }
    const gridLine = createWideLineFromSegments(
      verts,
      palette.paperGrid,
      1,
      this.resolution,
      false,
      0.7,
    )
    this.gridGroup.add(gridLine)
  }

  private buildFloors(doc: SceneDocument, palette: ThemePalette): void {
    for (const room of doc.floorplan.rooms) {
      const poly = getRoomPolygon(doc, room)
      if (poly.length < 3) continue
      const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.x, -p.y)))
      const geom = new THREE.ShapeGeometry(shape)
      geom.rotateX(-Math.PI / 2)

      const fillHex =
        doc.meta.theme === 'blueprint' || doc.meta.theme === 'pure_ink'
          ? palette.floorDefault
          : room.floorColor
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(fillHex),
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 3,
        polygonOffsetUnits: 3,
      })
      const mesh = new THREE.Mesh(geom, mat)
      mesh.position.y = -0.45
      mesh.renderOrder = 0
      this.floorGroup.add(mesh)
      this.floorMeshToRoomId.set(mesh, room.id)

      const patternSegs = this.computeFloorPatternSegments(poly, room)
      if (patternSegs.length > 0) {
        const patternLine = createWideLineFromSegments(
          patternSegs,
          palette.auxLine,
          1,
          this.resolution,
          false,
          0.36,
        )
        this.floorGroup.add(patternLine)
      }
    }
  }

  private computeFloorPatternSegments(poly: Vec2[], room: RoomMeta): number[] {
    if (room.floorPattern === 'none') return []
    const bounds = polygonBounds(poly)
    const segs: number[] = []
    const stepX = room.floorPattern === 'wood_plank' ? 28 : room.floorPattern === 'tile' ? 60 : 50
    const stepY = room.floorPattern === 'wood_plank' ? 0 : room.floorPattern === 'tile' ? 60 : 50

    for (let x = Math.ceil(bounds.minX / stepX) * stepX; x < bounds.maxX; x += stepX) {
      const hits = this.clipVerticalLineToPolygon(x, poly)
      for (const [y1, y2] of hits) {
        segs.push(x, -0.32, y1, x, -0.32, y2)
      }
    }
    if (stepY > 0) {
      for (let y = Math.ceil(bounds.minY / stepY) * stepY; y < bounds.maxY; y += stepY) {
        const hits = this.clipHorizontalLineToPolygon(y, poly)
        for (const [x1, x2] of hits) {
          segs.push(x1, -0.32, y, x2, -0.32, y)
        }
      }
    }
    return segs
  }

  private clipVerticalLineToPolygon(x: number, poly: Vec2[]): Array<[number, number]> {
    const ys: number[] = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]
      const b = poly[(i + 1) % poly.length]
      if (!a || !b) continue
      if ((a.x <= x && b.x > x) || (b.x <= x && a.x > x)) {
        const t = (x - a.x) / (b.x - a.x)
        ys.push(a.y + t * (b.y - a.y))
      }
    }
    ys.sort((u, v) => u - v)
    const res: Array<[number, number]> = []
    for (let i = 0; i + 1 < ys.length; i += 2) {
      const y1 = ys[i]
      const y2 = ys[i + 1]
      if (y1 !== undefined && y2 !== undefined && y2 - y1 > 4) {
        res.push([y1 + 1, y2 - 1])
      }
    }
    return res
  }

  private clipHorizontalLineToPolygon(y: number, poly: Vec2[]): Array<[number, number]> {
    const xs: number[] = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]
      const b = poly[(i + 1) % poly.length]
      if (!a || !b) continue
      if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
        const t = (y - a.y) / (b.y - a.y)
        xs.push(a.x + t * (b.x - a.x))
      }
    }
    xs.sort((u, v) => u - v)
    const res: Array<[number, number]> = []
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x1 = xs[i]
      const x2 = xs[i + 1]
      if (x1 !== undefined && x2 !== undefined && x2 - x1 > 4) {
        res.push([x1 + 1, x2 - 1])
      }
    }
    return res
  }

  private buildSunPatches(doc: SceneDocument, palette: ThemePalette): void {
    if (!doc.meta.showSunPatch) return
    const norm = (doc.meta.sunTime - 12.5) / 6.5
    const skewX = norm * 90
    const throwLen = 110 + Math.abs(norm) * 50

    for (const op of doc.openings) {
      if (op.placementType !== 'in_wall') continue
      const geom = getWallGeometry(doc, op.wallId)
      if (!geom) continue
      const mid = {
        x: geom.start.x + geom.tangent.x * op.offsetCm,
        y: geom.start.y + geom.tangent.y * op.offsetCm,
      }
      const frontRoom = findRoomContainingPoint(doc, {
        x: mid.x + geom.frontNormal.x * 30,
        y: mid.y + geom.frontNormal.y * 30,
      })
      const backRoom = findRoomContainingPoint(doc, {
        x: mid.x + geom.backNormal.x * 30,
        y: mid.y + geom.backNormal.y * 30,
      })
      const targetRoom = frontRoom ?? backRoom
      const normal = frontRoom ? geom.frontNormal : backRoom ? geom.backNormal : null
      if (!normal || !targetRoom) continue

      const halfW = op.width / 2 - 4
      const t = geom.tangent
      const baseOff = geom.wall.thickness / 2 + 2
      const quad: Vec2[] = [
        {
          x: mid.x - t.x * halfW + normal.x * baseOff,
          y: mid.y - t.y * halfW + normal.y * baseOff,
        },
        {
          x: mid.x + t.x * halfW + normal.x * baseOff,
          y: mid.y + t.y * halfW + normal.y * baseOff,
        },
        {
          x: mid.x + t.x * halfW + normal.x * (baseOff + throwLen) + t.x * skewX,
          y: mid.y + t.y * halfW + normal.y * (baseOff + throwLen) + t.y * skewX,
        },
        {
          x: mid.x - t.x * halfW + normal.x * (baseOff + throwLen) + t.x * skewX,
          y: mid.y - t.y * halfW + normal.y * (baseOff + throwLen) + t.y * skewX,
        },
      ]

      const roomPoly = getRoomPolygon(doc, targetRoom)
      const pieces = clipPolygonToConcavePolygon(quad, roomPoly)
      const patchGeom = buildSunPatchGeometry(pieces)
      if (!patchGeom) continue

      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(palette.sunPatchColor),
        transparent: true,
        opacity: palette.sunPatchOpacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(patchGeom, mat)
      mesh.position.y = -0.18
      mesh.renderOrder = 1
      this.sunGroup.add(mesh)
    }
  }
}
