import { type ThemePalette, getCatalogItem, getThemePalette } from '@traceroom/catalog'
import {
  type CornerJoint,
  type Vec2,
  computeWallJoints,
  degToRad,
  findRoomContainingPoint,
  getRoomPolygon,
  getWallGeometry,
  getWallRoomSide,
  pointInPolygon,
  pointToSegmentDistance,
  polygonBounds,
  polygonCentroid,
  polygonSignedArea,
  quantize,
} from '@traceroom/core'
import type { Opening, RoomMeta, SceneDocument, SceneItem } from '@traceroom/schema'
import * as THREE from 'three'
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import {
  createThreeToneMaterial,
  createWideEdges,
  createWideLineFromSegments,
  disposeObject3D,
} from './materials.js'

export type ViewMode = '2d' | '3d'
export type WallCutawayMode = 'auto' | 'half' | 'full'
export type InteractionTool = 'select' | 'draw_wall'

export interface RoomLabelProjection {
  roomId: string
  name: string
  areaSqm: number
  screenX: number
  screenY: number
}

export interface DrawWallPreview {
  start: Vec2
  end: Vec2
  lengthCm: number
}

export interface ViewportCallbacks {
  onSelectItem?: (itemId: string | null) => void
  onSelectRoom?: (roomId: string | null) => void
  onMoveItemCommit?: (itemId: string, x: number, y: number) => void
  onAddWallCommit?: (x1: number, y1: number, x2: number, y2: number) => void
  onRoomLabelsChange?: (labels: RoomLabelProjection[]) => void
  onDrawPreviewChange?: (preview: DrawWallPreview | null) => void
}

interface WallRenderEntry {
  wallId: string
  mid: Vec2
  /** Outward-facing unit normal for exterior walls; null for shared interior partition walls */
  exteriorNormal: Vec2 | null
  fullGroup: THREE.Group
  cutawayGroup: THREE.Group
  plan2dGroup: THREE.Group
}

interface CornerRenderEntry {
  joint: CornerJoint
  fullGroup: THREE.Group
  cutawayGroup: THREE.Group
  plan2dGroup: THREE.Group
}

interface ItemRenderEntry {
  item: SceneItem
  group: THREE.Group
}

const DEFAULT_3D_PITCH_DEG = 38
const MIN_3D_PITCH_DEG = 12
const MAX_3D_PITCH_DEG = 84
const DEFAULT_3D_FOV = 42
const CUTAWAY_HEIGHT = 18
const PLAN2D_WALL_HEIGHT = 2.4

/**
 * Sutherland-Hodgman 2D polygon clip against a convex room polygon (CCW or CW).
 */
function clipPolygonToPolygon(subject: readonly Vec2[], clip: readonly Vec2[]): Vec2[] {
  if (subject.length < 3 || clip.length < 3) return []
  const clipArea = polygonSignedArea(clip)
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

function createExtrudedPrism(
  polygon: readonly Vec2[],
  yBottom: number,
  height: number,
): THREE.ExtrudeGeometry {
  const pts = polygonSignedArea(polygon) > 0 ? [...polygon].reverse() : [...polygon]
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.y)))
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
  })
  geom.rotateX(-Math.PI / 2)
  geom.translate(0, yBottom, 0)
  return geom
}

export class TraceRoomViewport {
  private readonly container: HTMLElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly perspCamera: THREE.PerspectiveCamera
  private readonly orthoCamera: THREE.OrthographicCamera
  private readonly rootGroup = new THREE.Group()
  private readonly gridGroup = new THREE.Group()
  private readonly floorGroup = new THREE.Group()
  private readonly sunGroup = new THREE.Group()
  private readonly wallGroup = new THREE.Group()
  private readonly itemGroup = new THREE.Group()
  private readonly overlayGroup = new THREE.Group()

  private resolution = new THREE.Vector2(800, 600)
  private doc: SceneDocument | null = null
  private callbacks: ViewportCallbacks

  // Dual-camera spherical orbit & 2D pan/zoom state
  private target = new THREE.Vector3(450, 0, 220)
  private desiredTarget = new THREE.Vector3(450, 0, 220)
  private azimuthDeg = 35
  private desiredAzimuthDeg = 35
  private pitchDeg = DEFAULT_3D_PITCH_DEG
  private desiredPitchDeg = DEFAULT_3D_PITCH_DEG
  private orbitDistance = 1280
  private desiredOrbitDistance = 1280
  private orthoZoom = 0.85
  private desiredOrthoZoom = 0.85
  private readonly orthoFrustumSize = 860

  private viewMode: ViewMode = '3d'
  private wallCutawayMode: WallCutawayMode = 'auto'
  private tool: InteractionTool = 'select'
  private selectedItemId: string | null = null
  private selectedRoomId: string | null = null
  private highlightedAddedIds = new Set<string>()

  private wallEntries: WallRenderEntry[] = []
  private cornerEntries: CornerRenderEntry[] = []
  private itemEntries = new Map<string, ItemRenderEntry>()
  private floorMeshToRoomId = new Map<THREE.Object3D, string>()

  // Pointer interaction state
  private readonly raycaster = new THREE.Raycaster()
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private isPanning = false
  private isOrbiting = false
  private orbitMoved = false
  private orbitStartClient = new THREE.Vector2()
  private orbitStartAzimuth = 35
  private orbitStartPitch = DEFAULT_3D_PITCH_DEG
  private pendingFloorRoomId: string | null = null
  private panStartClient = new THREE.Vector2()
  private panStartTarget = new THREE.Vector3()
  private draggingItemId: string | null = null
  private dragOffset = new THREE.Vector2()
  private dragOriginalPos = new THREE.Vector2()
  private dragMoved = false
  private drawWallStart: Vec2 | null = null
  private drawWallCurrent: Vec2 | null = null

  private rafId = 0
  private resizeObserver: ResizeObserver
  private disposed = false

  constructor(container: HTMLElement, callbacks: ViewportCallbacks = {}) {
    this.container = container
    this.callbacks = callbacks

    this.scene = new THREE.Scene()
    this.perspCamera = new THREE.PerspectiveCamera(DEFAULT_3D_FOV, 4 / 3, 10, 14000)
    this.orthoCamera = new THREE.OrthographicCamera(-400, 400, 300, -300, 100, 4400)

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.container.appendChild(this.renderer.domElement)

    this.rootGroup.add(
      this.gridGroup,
      this.floorGroup,
      this.sunGroup,
      this.wallGroup,
      this.itemGroup,
      this.overlayGroup,
    )
    this.scene.add(this.rootGroup)

    this.updateSize()
    this.bindEvents()

    this.resizeObserver = new ResizeObserver(() => this.updateSize())
    this.resizeObserver.observe(this.container)

    this.tick()
  }

  private get activeCamera(): THREE.Camera {
    return this.viewMode === '2d' ? this.orthoCamera : this.perspCamera
  }

  public setDocument(doc: SceneDocument, fitCamera = false): void {
    this.doc = doc
    const palette = getThemePalette(doc.meta.theme)
    this.scene.background = new THREE.Color(palette.background)

    this.rebuildScene(doc, palette)
    if (fitCamera) {
      this.fitToScene()
    }
    this.updateCameraTransform(true)
    this.updateWallCutaway()
    this.emitRoomLabels()
  }

  public setViewMode(mode: ViewMode): void {
    if (this.viewMode === mode) return
    this.viewMode = mode
    // Keep apparent framing scale roughly consistent when switching 2D <-> 3D
    const fovRad = degToRad(DEFAULT_3D_FOV)
    if (mode === '2d') {
      const visibleHeight = 2 * this.desiredOrbitDistance * Math.tan(fovRad / 2)
      this.desiredOrthoZoom = Math.max(
        0.35,
        Math.min(3.2, this.orthoFrustumSize / Math.max(200, visibleHeight)),
      )
      this.orthoZoom = this.desiredOrthoZoom
    } else {
      const visibleHeight = this.orthoFrustumSize / Math.max(0.35, this.desiredOrthoZoom)
      this.desiredOrbitDistance = Math.max(
        320,
        Math.min(3600, visibleHeight / (2 * Math.tan(fovRad / 2))),
      )
      this.orbitDistance = this.desiredOrbitDistance
    }
    this.updateCameraTransform(true)
    this.updateWallCutaway()
    this.emitRoomLabels()
  }

  public rotateQuarter(deltaSteps: 1 | -1): void {
    if (this.viewMode === '2d') {
      // In 2D mode, switch smoothly to 3D when user explicitly asks to orbit, or rotate in 3D
      this.desiredAzimuthDeg += deltaSteps * 90
    } else {
      const snapped = Math.round((this.desiredAzimuthDeg - 35) / 90) * 90 + 35
      this.desiredAzimuthDeg = snapped + deltaSteps * 90
    }
  }

  public setWallCutawayMode(mode: WallCutawayMode): void {
    this.wallCutawayMode = mode
    this.updateWallCutaway()
  }

  public setTool(tool: InteractionTool): void {
    this.tool = tool
    this.drawWallStart = null
    this.drawWallCurrent = null
    this.rebuildOverlay()
    this.callbacks.onDrawPreviewChange?.(null)
    this.renderer.domElement.style.cursor = tool === 'draw_wall' ? 'crosshair' : 'default'
  }

  public setSelection(itemId: string | null, roomId: string | null = null): void {
    this.selectedItemId = itemId
    this.selectedRoomId = roomId
    this.rebuildOverlay()
  }

  public setHighlightedAddedItems(ids: readonly string[]): void {
    this.highlightedAddedIds = new Set(ids)
    this.rebuildOverlay()
  }

  public fitToScene(): void {
    if (!this.doc || this.doc.floorplan.corners.length === 0) return
    const bounds = polygonBounds(this.doc.floorplan.corners)
    const cx = (bounds.minX + bounds.maxX) / 2
    const cy = (bounds.minY + bounds.maxY) / 2
    this.desiredTarget.set(cx, 0, cy)

    const span = Math.max(bounds.width, bounds.depth, 400)
    this.desiredOrthoZoom = Math.max(0.45, Math.min(1.6, 620 / span))
    this.desiredOrbitDistance = Math.max(520, Math.min(2800, span * 1.48))
    this.desiredPitchDeg = DEFAULT_3D_PITCH_DEG
  }

  public zoomBy(factor: number): void {
    if (this.viewMode === '2d') {
      this.desiredOrthoZoom = Math.max(0.35, Math.min(3.5, this.desiredOrthoZoom * factor))
    } else {
      this.desiredOrbitDistance = Math.max(240, Math.min(4200, this.desiredOrbitDistance / factor))
    }
  }

  public capturePng(): string {
    this.renderer.render(this.scene, this.activeCamera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  public getMemoryStats(): { geometries: number; textures: number } {
    return {
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    }
  }

  public dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.resizeObserver.disconnect()
    this.unbindEvents()
    disposeObject3D(this.rootGroup)
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  // --- Scene construction ---

  private rebuildScene(doc: SceneDocument, palette: ThemePalette): void {
    this.clearGroup(this.gridGroup)
    this.clearGroup(this.floorGroup)
    this.clearGroup(this.sunGroup)
    this.clearGroup(this.wallGroup)
    this.clearGroup(this.itemGroup)
    this.wallEntries = []
    this.cornerEntries = []
    this.itemEntries.clear()
    this.floorMeshToRoomId.clear()

    this.buildPaperGrid(doc, palette)
    this.buildFloors(doc, palette)
    this.buildSunPatches(doc, palette)
    this.buildWallsAndJoints(doc, palette)
    this.buildItems(doc, palette)
    this.rebuildOverlay()
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0]
      if (!child) break
      group.remove(child)
      disposeObject3D(child)
    }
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
      const clipped = clipPolygonToPolygon(quad, roomPoly)
      if (clipped.length < 3) continue

      const shape = new THREE.Shape(clipped.map((p) => new THREE.Vector2(p.x, -p.y)))
      const shapeGeom = new THREE.ShapeGeometry(shape)
      shapeGeom.rotateX(-Math.PI / 2)
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(palette.sunPatchColor),
        transparent: true,
        opacity: palette.sunPatchOpacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(shapeGeom, mat)
      mesh.position.y = -0.18
      mesh.renderOrder = 1
      this.sunGroup.add(mesh)
    }
  }

  private buildWallsAndJoints(doc: SceneDocument, palette: ThemePalette): void {
    const joints = computeWallJoints(doc)

    // 1. Watertight Corner Joint Core Prisms
    for (const cj of joints.cornerJoints) {
      const fullGroup = new THREE.Group()
      const cutawayGroup = new THREE.Group()
      const plan2dGroup = new THREE.Group()

      const fillColor =
        doc.meta.theme === 'blueprint' || doc.meta.theme === 'pure_ink'
          ? palette.wallFill
          : cj.color
      const lineW = cj.isStructural ? 2.2 : 1.7

      const buildJointPrism = (
        target: THREE.Group,
        height: number,
        topColor: string,
        edgeColor: string,
        lw: number,
        drawVerticals: boolean,
      ) => {
        const prismGeom = createExtrudedPrism(cj.polygon, -0.35, height + 0.35)
        const mesh = new THREE.Mesh(prismGeom, createThreeToneMaterial(topColor))
        target.add(mesh)

        const edgeY = height + 0.08
        const edgeVerts: number[] = []
        for (const edge of cj.edges) {
          if (edge.attachedWallId) continue
          edgeVerts.push(edge.a.x, edgeY, edge.a.y, edge.b.x, edgeY, edge.b.y)
          if (drawVerticals) {
            edgeVerts.push(edge.a.x, 0, edge.a.y, edge.b.x, 0, edge.b.y)
          }
        }
        if (drawVerticals) {
          const exposedVerts = new Map<string, { pt: Vec2; count: number }>()
          for (const edge of cj.edges) {
            if (edge.attachedWallId) continue
            for (const p of [edge.a, edge.b]) {
              const key = `${Math.round(p.x * 10)},${Math.round(p.y * 10)}`
              const prev = exposedVerts.get(key)
              if (prev) prev.count++
              else exposedVerts.set(key, { pt: p, count: 1 })
            }
          }
          for (const { pt, count } of exposedVerts.values()) {
            if (count >= 2) {
              edgeVerts.push(pt.x, 0, pt.y, pt.x, height, pt.y)
            }
          }
        }

        if (edgeVerts.length > 0) {
          target.add(createWideLineFromSegments(edgeVerts, edgeColor, lw, this.resolution))
        }
      }

      buildJointPrism(fullGroup, cj.height, fillColor, palette.structuralLine, lineW, true)
      buildJointPrism(
        cutawayGroup,
        CUTAWAY_HEIGHT,
        palette.wallTop,
        palette.wallCutawayLine,
        1.6,
        true,
      )
      buildJointPrism(
        plan2dGroup,
        PLAN2D_WALL_HEIGHT,
        palette.wallTop,
        palette.structuralLine,
        2.2,
        false,
      )

      this.wallGroup.add(fullGroup, cutawayGroup, plan2dGroup)
      this.cornerEntries.push({
        joint: cj,
        fullGroup,
        cutawayGroup,
        plan2dGroup,
      })
    }

    // 2. Trimmed Wall Segments + Full 3D / Cutaway 3D / 2D Plan opening symbols
    for (const wall of doc.floorplan.walls) {
      const geom = getWallGeometry(doc, wall.id)
      if (!geom) continue
      const trim = joints.wallTrims.get(wall.id)
      const segStart = trim?.trimStart ?? 0
      const segEnd = geom.length - (trim?.trimEnd ?? 0)
      if (segEnd - segStart < 1) continue

      const wallOpenings = doc.openings
        .filter((o) => o.wallId === wall.id)
        .sort((a, b) => a.offsetCm - b.offsetCm)

      const fullGroup = new THREE.Group()
      const cutawayGroup = new THREE.Group()
      const plan2dGroup = new THREE.Group()

      const angle = Math.atan2(geom.tangent.y, geom.tangent.x)
      const placeTransform = (g: THREE.Group) => {
        g.position.set(geom.start.x, 0, geom.start.y)
        g.rotation.y = -angle
      }
      placeTransform(fullGroup)
      placeTransform(cutawayGroup)
      placeTransform(plan2dGroup)

      const wallColor =
        doc.meta.theme === 'blueprint' || doc.meta.theme === 'pure_ink'
          ? palette.wallFill
          : wall.frontSurface.color
      const halfT = wall.thickness / 2
      const structLineW = wall.isStructural ? 2.2 : 1.7

      // --- Layer A: Full 3D Wall with real punched holes ---
      const wallShape = new THREE.Shape([
        new THREE.Vector2(segStart, -0.35),
        new THREE.Vector2(segEnd, -0.35),
        new THREE.Vector2(segEnd, wall.height),
        new THREE.Vector2(segStart, wall.height),
      ])

      const holeRects: Array<{ s: number; e: number; b: number; top: number }> = []
      for (const op of wallOpenings) {
        const s = Math.max(segStart + 1, op.offsetCm - op.width / 2)
        const e = Math.min(segEnd - 1, op.offsetCm + op.width / 2)
        const b = op.placementType === 'in_wall_floor' ? 0 : Math.max(1, op.sillHeight)
        const top = Math.min(wall.height - 4, op.sillHeight + op.height)
        if (e > s + 2 && top > b + 2) {
          wallShape.holes.push(
            new THREE.Path([
              new THREE.Vector2(s, b),
              new THREE.Vector2(e, b),
              new THREE.Vector2(e, top),
              new THREE.Vector2(s, top),
            ]),
          )
          holeRects.push({ s, e, b, top })
        }
      }

      const extrudeGeom = new THREE.ExtrudeGeometry(wallShape, {
        depth: wall.thickness,
        bevelEnabled: false,
      })
      extrudeGeom.translate(0, 0, -halfT)
      fullGroup.add(new THREE.Mesh(extrudeGeom, createThreeToneMaterial(wallColor)))

      const fullEdgeVerts: number[] = [
        segStart,
        wall.height + 0.08,
        -halfT,
        segEnd,
        wall.height + 0.08,
        -halfT,
        segStart,
        wall.height + 0.08,
        halfT,
        segEnd,
        wall.height + 0.08,
        halfT,
        segStart,
        0,
        -halfT,
        segEnd,
        0,
        -halfT,
        segStart,
        0,
        halfT,
        segEnd,
        0,
        halfT,
      ]
      if (!trim?.hasStartJoint) {
        fullEdgeVerts.push(
          segStart,
          wall.height,
          -halfT,
          segStart,
          wall.height,
          halfT,
          segStart,
          0,
          -halfT,
          segStart,
          0,
          halfT,
          segStart,
          0,
          -halfT,
          segStart,
          wall.height,
          -halfT,
          segStart,
          0,
          halfT,
          segStart,
          wall.height,
          halfT,
        )
      }
      if (!trim?.hasEndJoint) {
        fullEdgeVerts.push(
          segEnd,
          wall.height,
          -halfT,
          segEnd,
          wall.height,
          halfT,
          segEnd,
          0,
          -halfT,
          segEnd,
          0,
          halfT,
          segEnd,
          0,
          -halfT,
          segEnd,
          wall.height,
          -halfT,
          segEnd,
          0,
          halfT,
          segEnd,
          wall.height,
          halfT,
        )
      }
      for (const h of holeRects) {
        for (const zSide of [-halfT, halfT]) {
          fullEdgeVerts.push(
            h.s,
            h.b,
            zSide,
            h.e,
            h.b,
            zSide,
            h.e,
            h.b,
            zSide,
            h.e,
            h.top,
            zSide,
            h.e,
            h.top,
            zSide,
            h.s,
            h.top,
            zSide,
            h.s,
            h.top,
            zSide,
            h.s,
            h.b,
            zSide,
          )
        }
      }
      fullGroup.add(
        createWideLineFromSegments(
          fullEdgeVerts,
          palette.structuralLine,
          structLineW,
          this.resolution,
        ),
      )

      for (const op of wallOpenings) {
        this.add3DOpeningGeometry(fullGroup, op, wall.thickness, palette)
      }

      // Compute solid spans (wall intervals excluding door & window openings)
      const solidSpans: Array<[number, number]> = []
      let cursor = segStart
      for (const op of wallOpenings) {
        const os = Math.max(segStart, op.offsetCm - op.width / 2)
        const oe = Math.min(segEnd, op.offsetCm + op.width / 2)
        if (os > cursor + 0.5) solidSpans.push([cursor, os])
        cursor = Math.max(cursor, oe)
      }
      if (segEnd > cursor + 0.5) solidSpans.push([cursor, segEnd])

      // --- Layer B: Cutaway 3D Low Wall (18cm, broken cleanly at openings) ---
      const cutLineY = CUTAWAY_HEIGHT + 0.08
      for (const [s, e] of solidSpans) {
        const spanLen = e - s
        const boxGeom = new THREE.BoxGeometry(spanLen, CUTAWAY_HEIGHT + 0.35, wall.thickness)
        boxGeom.translate(s + spanLen / 2, (CUTAWAY_HEIGHT - 0.35) / 2, 0)
        cutawayGroup.add(new THREE.Mesh(boxGeom, createThreeToneMaterial(palette.wallTop, 1)))

        const cutVerts: number[] = [
          s,
          cutLineY,
          -halfT,
          e,
          cutLineY,
          -halfT,
          s,
          cutLineY,
          halfT,
          e,
          cutLineY,
          halfT,
          s,
          0,
          -halfT,
          e,
          0,
          -halfT,
          s,
          0,
          halfT,
          e,
          0,
          halfT,
        ]
        if (s > segStart + 0.5 || !trim?.hasStartJoint) {
          cutVerts.push(
            s,
            cutLineY,
            -halfT,
            s,
            cutLineY,
            halfT,
            s,
            0,
            -halfT,
            s,
            cutLineY,
            -halfT,
            s,
            0,
            halfT,
            s,
            cutLineY,
            halfT,
          )
        }
        if (e < segEnd - 0.5 || !trim?.hasEndJoint) {
          cutVerts.push(
            e,
            cutLineY,
            -halfT,
            e,
            cutLineY,
            halfT,
            e,
            0,
            -halfT,
            e,
            cutLineY,
            -halfT,
            e,
            0,
            halfT,
            e,
            cutLineY,
            halfT,
          )
        }
        cutawayGroup.add(
          createWideLineFromSegments(cutVerts, palette.wallCutawayLine, 1.5, this.resolution),
        )
      }
      for (const op of wallOpenings) {
        this.addCutawayOpeningSymbol(cutawayGroup, op, wall.thickness, palette)
      }

      // --- Layer C: Architectural 2D Blueprint Plan Layer ---
      const planLineY = PLAN2D_WALL_HEIGHT + 0.08
      for (const [s, e] of solidSpans) {
        const spanLen = e - s
        const slabGeom = new THREE.BoxGeometry(spanLen, PLAN2D_WALL_HEIGHT + 0.35, wall.thickness)
        slabGeom.translate(s + spanLen / 2, (PLAN2D_WALL_HEIGHT - 0.35) / 2, 0)
        plan2dGroup.add(new THREE.Mesh(slabGeom, createThreeToneMaterial(palette.wallTop, 1)))

        const planVerts: number[] = [
          s,
          planLineY,
          -halfT,
          e,
          planLineY,
          -halfT,
          s,
          planLineY,
          halfT,
          e,
          planLineY,
          halfT,
        ]
        if (s > segStart + 0.5 || !trim?.hasStartJoint) {
          planVerts.push(s, planLineY, -halfT, s, planLineY, halfT)
        }
        if (e < segEnd - 0.5 || !trim?.hasEndJoint) {
          planVerts.push(e, planLineY, -halfT, e, planLineY, halfT)
        }
        plan2dGroup.add(
          createWideLineFromSegments(planVerts, palette.structuralLine, 2.2, this.resolution),
        )
      }
      for (const op of wallOpenings) {
        this.addPlan2DOpeningSymbol(plan2dGroup, op, wall.thickness, palette)
      }

      this.wallGroup.add(fullGroup, cutawayGroup, plan2dGroup)

      // Compute exact exterior outward normal (null for shared interior partition walls)
      const mid = {
        x: (geom.start.x + geom.end.x) / 2,
        y: (geom.start.y + geom.end.y) / 2,
      }
      const frontIn = findRoomContainingPoint(doc, {
        x: mid.x + geom.frontNormal.x * 24,
        y: mid.y + geom.frontNormal.y * 24,
      })
      const backIn = findRoomContainingPoint(doc, {
        x: mid.x + geom.backNormal.x * 24,
        y: mid.y + geom.backNormal.y * 24,
      })
      let exteriorNormal: Vec2 | null = null
      if (frontIn && !backIn) {
        exteriorNormal = geom.backNormal
      } else if (backIn && !frontIn) {
        exteriorNormal = geom.frontNormal
      }

      this.wallEntries.push({
        wallId: wall.id,
        mid,
        exteriorNormal,
        fullGroup,
        cutawayGroup,
        plan2dGroup,
      })
    }
  }

  private add3DOpeningGeometry(
    wallLocalGroup: THREE.Group,
    op: Opening,
    wallThickness: number,
    palette: ThemePalette,
  ): void {
    const def = getCatalogItem(op.catalogId)
    if (!def) return
    const parts = def.buildParts({
      width: op.width,
      depth: wallThickness,
      height: op.height,
    })
    const opGroup = new THREE.Group()
    opGroup.position.set(op.offsetCm, op.sillHeight, 0)
    for (const part of parts) {
      const box = new THREE.BoxGeometry(part.width, part.height, part.depth)
      const color =
        part.colorSlot === 'frame'
          ? (def.defaultColors.frame ?? palette.detailLine)
          : def.defaultColors.primary
      const mesh = new THREE.Mesh(box, createThreeToneMaterial(color, 1))
      mesh.position.set(part.x, part.z + part.height / 2, part.y)
      const edges = createWideEdges(
        box,
        part.edgeLevel === 'primary' ? palette.primaryLine : palette.detailLine,
        part.edgeLevel === 'primary' ? 1.3 : 0.9,
        this.resolution,
      )
      edges.position.copy(mesh.position)
      opGroup.add(mesh, edges)
    }

    if (op.placementType === 'in_wall') {
      const glassGeom = new THREE.PlaneGeometry(
        Math.max(4, op.width - 8),
        Math.max(4, op.height - 8),
      )
      const glassMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#CBE6F4'),
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const glass = new THREE.Mesh(glassGeom, glassMat)
      glass.position.set(0, op.height / 2, 0)
      glass.renderOrder = 3
      opGroup.add(glass)
    }

    wallLocalGroup.add(opGroup)
  }

  private addCutawayOpeningSymbol(
    wallLocalGroup: THREE.Group,
    op: Opening,
    wallThickness: number,
    palette: ThemePalette,
  ): void {
    const halfT = wallThickness / 2
    const s = op.offsetCm - op.width / 2
    const e = op.offsetCm + op.width / 2

    if (op.placementType === 'in_wall') {
      const sillH = 6
      const sillGeom = new THREE.BoxGeometry(op.width, sillH, wallThickness - 2)
      sillGeom.translate(op.offsetCm, sillH / 2, 0)
      wallLocalGroup.add(new THREE.Mesh(sillGeom, createThreeToneMaterial('#E3EFF4', 1)))
      const verts = [
        s,
        sillH + 0.08,
        -halfT + 1,
        e,
        sillH + 0.08,
        -halfT + 1,
        s,
        sillH + 0.08,
        halfT - 1,
        e,
        sillH + 0.08,
        halfT - 1,
        s,
        sillH + 0.25,
        -2,
        e,
        sillH + 0.25,
        -2,
        s,
        sillH + 0.25,
        2,
        e,
        sillH + 0.25,
        2,
      ]
      wallLocalGroup.add(
        createWideLineFromSegments(verts, palette.wallCutawayLine, 1.3, this.resolution),
      )
      return
    }

    if (op.catalogId === 'door_single') {
      this.addDoorPlanSymbolLocal(wallLocalGroup, op, wallThickness, palette, 0.25, false)
    }
  }

  private addPlan2DOpeningSymbol(
    wallLocalGroup: THREE.Group,
    op: Opening,
    wallThickness: number,
    palette: ThemePalette,
  ): void {
    const halfT = wallThickness / 2
    const s = op.offsetCm - op.width / 2
    const e = op.offsetCm + op.width / 2
    const yTop = PLAN2D_WALL_HEIGHT + 0.1

    if (op.placementType === 'in_wall') {
      const sillColor = palette.id === 'blueprint' ? '#244C7A' : '#FFFFFF'
      const sillGeom = new THREE.BoxGeometry(op.width, PLAN2D_WALL_HEIGHT, wallThickness)
      sillGeom.translate(op.offsetCm, PLAN2D_WALL_HEIGHT / 2, 0)
      wallLocalGroup.add(new THREE.Mesh(sillGeom, createThreeToneMaterial(sillColor, 1)))

      const sillEdges = [s, yTop, -halfT, e, yTop, -halfT, s, yTop, halfT, e, yTop, halfT]
      wallLocalGroup.add(
        createWideLineFromSegments(sillEdges, palette.detailLine, 1.1, this.resolution),
      )

      const glassOffset = op.catalogId === 'window_floor' ? 3.2 : 2.2
      const glassVerts = [
        s,
        yTop + 0.08,
        -glassOffset,
        e,
        yTop + 0.08,
        -glassOffset,
        s,
        yTop + 0.08,
        glassOffset,
        e,
        yTop + 0.08,
        glassOffset,
      ]
      wallLocalGroup.add(
        createWideLineFromSegments(
          glassVerts,
          palette.structuralLine,
          op.catalogId === 'window_floor' ? 1.8 : 1.4,
          this.resolution,
        ),
      )
      return
    }

    if (op.catalogId === 'door_single') {
      this.addDoorPlanSymbolLocal(
        wallLocalGroup,
        op,
        wallThickness,
        palette,
        PLAN2D_WALL_HEIGHT,
        true,
      )
      return
    }

    const mid = op.offsetCm
    const leafLen = op.width / 2 + 4
    const leaf1 = new THREE.BoxGeometry(leafLen, PLAN2D_WALL_HEIGHT, 3.2)
    leaf1.translate(s + leafLen / 2, PLAN2D_WALL_HEIGHT / 2, -2.5)
    const leaf2 = new THREE.BoxGeometry(leafLen, PLAN2D_WALL_HEIGHT, 3.2)
    leaf2.translate(e - leafLen / 2, PLAN2D_WALL_HEIGHT / 2, 2.5)
    const leafColor = palette.id === 'blueprint' ? '#2B5B8C' : '#E7DEC8'
    wallLocalGroup.add(
      new THREE.Mesh(leaf1, createThreeToneMaterial(leafColor, 1)),
      new THREE.Mesh(leaf2, createThreeToneMaterial(leafColor, 1)),
      createWideEdges(leaf1, palette.structuralLine, 1.4, this.resolution),
      createWideEdges(leaf2, palette.structuralLine, 1.4, this.resolution),
    )
    wallLocalGroup.add(
      createWideLineFromSegments(
        [s, 0.2, 0, e, 0.2, 0, mid, 0.2, -halfT, mid, 0.2, halfT],
        palette.auxLine,
        1,
        this.resolution,
        true,
      ),
    )
  }

  private addDoorPlanSymbolLocal(
    wallLocalGroup: THREE.Group,
    op: Opening,
    wallThickness: number,
    palette: ThemePalette,
    leafHeight: number,
    showSolidLeaf: boolean,
  ): void {
    const halfT = wallThickness / 2
    const opStart = op.offsetCm - op.width / 2
    const opEnd = op.offsetCm + op.width / 2
    const jambW = 4
    const clearW = Math.max(20, op.width - jambW * 2)
    const normalSign = (op.swing?.side ?? 'front') === 'front' ? 1 : -1
    const isStartHinge = (op.swing?.hinge ?? 'start') === 'start'
    const tanSign = isStartHinge ? 1 : -1

    const pivotX = isStartHinge ? opStart + jambW : opEnd - jambW
    const pivotZ = normalSign * halfT
    const frameColor = palette.id === 'blueprint' ? '#2B5B8C' : '#C9B89D'
    const leafColor = palette.id === 'blueprint' ? '#3671AD' : '#E2D3BC'

    if (showSolidLeaf) {
      for (const jx of [opStart + jambW / 2, opEnd - jambW / 2]) {
        const jambGeom = new THREE.BoxGeometry(jambW, leafHeight, wallThickness + 1)
        jambGeom.translate(jx, leafHeight / 2, 0)
        wallLocalGroup.add(
          new THREE.Mesh(jambGeom, createThreeToneMaterial(frameColor, 1)),
          createWideEdges(jambGeom, palette.structuralLine, 1.5, this.resolution),
        )
      }

      const threshY = leafHeight * 0.25
      wallLocalGroup.add(
        createWideLineFromSegments(
          [
            opStart + jambW,
            threshY,
            -halfT,
            opEnd - jambW,
            threshY,
            -halfT,
            opStart + jambW,
            threshY,
            halfT,
            opEnd - jambW,
            threshY,
            halfT,
          ],
          palette.auxLine,
          1,
          this.resolution,
          true,
          0.65,
        ),
      )

      const leafThick = 4
      const leafGeom = new THREE.BoxGeometry(leafThick, leafHeight, clearW)
      leafGeom.translate(
        pivotX + (tanSign * leafThick) / 2,
        leafHeight / 2,
        pivotZ + (normalSign * clearW) / 2,
      )
      wallLocalGroup.add(
        new THREE.Mesh(leafGeom, createThreeToneMaterial(leafColor, 1)),
        createWideEdges(leafGeom, palette.structuralLine, 1.5, this.resolution),
      )
    } else {
      const leafLine = [pivotX, 1.5, pivotZ, pivotX, 1.5, pivotZ + normalSign * clearW]
      wallLocalGroup.add(
        createWideLineFromSegments(leafLine, palette.detailLine, 1.3, this.resolution),
      )
    }

    const arcY = showSolidLeaf ? leafHeight + 0.08 : 1.55
    const arcVerts: number[] = []
    const steps = 24
    for (let i = 0; i < steps; i++) {
      const a0 = (i / steps) * (Math.PI / 2)
      const a1 = ((i + 1) / steps) * (Math.PI / 2)
      const x0 = pivotX + tanSign * Math.cos(a0) * clearW
      const z0 = pivotZ + normalSign * Math.sin(a0) * clearW
      const x1 = pivotX + tanSign * Math.cos(a1) * clearW
      const z1 = pivotZ + normalSign * Math.sin(a1) * clearW
      arcVerts.push(x0, arcY, z0, x1, arcY, z1)
    }
    wallLocalGroup.add(
      createWideLineFromSegments(
        arcVerts,
        showSolidLeaf ? palette.primaryLine : palette.detailLine,
        showSolidLeaf ? 1.25 : 1.0,
        this.resolution,
        true,
        showSolidLeaf ? 0.85 : 0.65,
      ),
    )
  }

  private buildItems(doc: SceneDocument, palette: ThemePalette): void {
    for (const item of doc.items) {
      const group = new THREE.Group()
      const baseY = item.placementType === 'floor_mat' ? 0.12 : item.transform.z
      group.position.set(item.transform.x, baseY, item.transform.y)
      group.rotation.y = -degToRad(item.transform.rotationDeg)
      group.userData.itemId = item.id

      const def = getCatalogItem(item.catalogId)
      const parts = def
        ? def.buildParts(item.dimensions)
        : [
            {
              kind: 'box' as const,
              x: 0,
              y: 0,
              z: 0,
              width: item.dimensions.width,
              depth: item.dimensions.depth,
              height: item.dimensions.height,
              colorSlot: 'primary' as const,
              edgeLevel: 'primary' as const,
            },
          ]

      for (const part of parts) {
        const geometry =
          part.kind === 'cylinder'
            ? new THREE.CylinderGeometry(
                Math.max(1, part.width / 2),
                Math.max(1, part.width / 2),
                Math.max(0.2, part.height),
                14,
              )
            : new THREE.BoxGeometry(
                Math.max(0.5, part.width),
                Math.max(0.2, part.height),
                Math.max(0.5, part.depth),
              )
        if (part.kind === 'cylinder' && Math.abs(part.width - part.depth) > 0.5) {
          geometry.scale(1, 1, part.depth / Math.max(1, part.width))
        }

        const slotHex = this.resolveItemColor(item, part.colorSlot, doc.meta.theme, palette)
        const mat = createThreeToneMaterial(slotHex, 1)
        const mesh = new THREE.Mesh(geometry, mat)
        mesh.position.set(part.x, part.z + part.height / 2, part.y)
        mesh.userData.itemId = item.id
        group.add(mesh)

        const edgeColor = part.edgeLevel === 'primary' ? palette.primaryLine : palette.detailLine
        const edgeWidth = part.edgeLevel === 'primary' ? 1.45 : 0.95
        const edges = createWideEdges(geometry, edgeColor, edgeWidth, this.resolution)
        edges.position.copy(mesh.position)
        group.add(edges)
      }

      this.itemGroup.add(group)
      this.itemEntries.set(item.id, { item, group })
    }
  }

  private resolveItemColor(
    item: SceneItem,
    slot: 'primary' | 'secondary' | 'accent' | 'frame',
    theme: SceneDocument['meta']['theme'],
    palette: ThemePalette,
  ): string {
    if (theme === 'blueprint') {
      return slot === 'frame' ? '#275385' : '#214873'
    }
    if (theme === 'pure_ink') {
      return slot === 'frame' ? '#E4E4E4' : slot === 'accent' ? '#EAEAEA' : '#F8F8F8'
    }
    return item.colors[slot] ?? item.colors.primary ?? palette.wallFill
  }

  private rebuildOverlay(): void {
    this.clearGroup(this.overlayGroup)
    if (!this.doc) return
    const palette = getThemePalette(this.doc.meta.theme)

    if (this.selectedItemId) {
      const entry = this.itemEntries.get(this.selectedItemId)
      if (entry) {
        const { item } = entry
        const pad = 4
        const geom = new THREE.BoxGeometry(
          item.dimensions.width + pad * 2,
          Math.max(4, item.dimensions.height + pad),
          item.dimensions.depth + pad * 2,
        )
        const boxLine = createWideEdges(geom, palette.selectionAccent, 2.2, this.resolution, true)
        geom.dispose()
        boxLine.position.set(
          item.transform.x,
          item.transform.z + Math.max(4, item.dimensions.height + pad) / 2,
          item.transform.y,
        )
        boxLine.rotation.y = -degToRad(item.transform.rotationDeg)
        this.overlayGroup.add(boxLine)
      }
    }

    if (this.selectedRoomId && !this.selectedItemId) {
      const room = this.doc.floorplan.rooms.find((r) => r.id === this.selectedRoomId)
      if (room) {
        const poly = getRoomPolygon(this.doc, room)
        if (poly.length >= 3) {
          const verts: number[] = []
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i]
            const b = poly[(i + 1) % poly.length]
            if (!a || !b) continue
            verts.push(a.x, 1.4, a.y, b.x, 1.4, b.y)
          }
          this.overlayGroup.add(
            createWideLineFromSegments(verts, palette.selectionAccent, 2.4, this.resolution, true),
          )
        }
      }
    }

    for (const id of this.highlightedAddedIds) {
      const entry = this.itemEntries.get(id)
      if (!entry) continue
      const { item } = entry
      const hw = item.dimensions.width / 2 + 6
      const hd = item.dimensions.depth / 2 + 6
      const ring = new THREE.Group()
      ring.position.set(item.transform.x, 1.6, item.transform.y)
      ring.rotation.y = -degToRad(item.transform.rotationDeg)
      const verts = [
        -hw,
        0,
        -hd,
        hw,
        0,
        -hd,
        hw,
        0,
        -hd,
        hw,
        0,
        hd,
        hw,
        0,
        hd,
        -hw,
        0,
        hd,
        -hw,
        0,
        hd,
        -hw,
        0,
        -hd,
      ]
      ring.add(createWideLineFromSegments(verts, palette.diffAdded, 2.2, this.resolution, true))
      this.overlayGroup.add(ring)
    }

    if (this.tool === 'draw_wall' && this.drawWallStart && this.drawWallCurrent) {
      const verts = [
        this.drawWallStart.x,
        4,
        this.drawWallStart.y,
        this.drawWallCurrent.x,
        4,
        this.drawWallCurrent.y,
      ]
      this.overlayGroup.add(
        createWideLineFromSegments(verts, palette.selectionAccent, 2.6, this.resolution, true),
      )
    }
  }

  /**
   * Smart wall cutaway in 3D perspective: evaluates each exterior wall's outward normal
   * against the actual 3D camera-to-wall direction vector so orbiting 360° smoothly reveals interiors.
   */
  private updateWallCutaway(): void {
    if (!this.doc) return
    const is2dPlan = this.viewMode === '2d'

    this.sunGroup.visible = !is2dPlan

    const camPos = this.perspCamera.position
    const cutWallIds = new Set<string>()

    for (const entry of this.wallEntries) {
      if (is2dPlan) {
        entry.fullGroup.visible = false
        entry.cutawayGroup.visible = false
        entry.plan2dGroup.visible = true
        continue
      }

      entry.plan2dGroup.visible = false
      let cut = false
      if (this.wallCutawayMode === 'half') {
        cut = true
      } else if (this.wallCutawayMode === 'full') {
        cut = false
      } else if (entry.exteriorNormal) {
        const toCamX = camPos.x - entry.mid.x
        const toCamY = camPos.z - entry.mid.y
        const len = Math.hypot(toCamX, toCamY) || 1
        const dot =
          (toCamX / len) * entry.exteriorNormal.x + (toCamY / len) * entry.exteriorNormal.y
        if (dot > 0.16) {
          cut = true
        }
      }

      entry.fullGroup.visible = !cut
      entry.cutawayGroup.visible = cut
      if (cut) cutWallIds.add(entry.wallId)
    }

    for (const cEntry of this.cornerEntries) {
      if (is2dPlan) {
        cEntry.fullGroup.visible = false
        cEntry.cutawayGroup.visible = false
        cEntry.plan2dGroup.visible = true
      } else {
        cEntry.plan2dGroup.visible = false
        const allIncidentCut = cEntry.joint.incidentWallIds.every((id) => cutWallIds.has(id))
        cEntry.fullGroup.visible = !allIncidentCut
        cEntry.cutawayGroup.visible = allIncidentCut
      }
    }

    for (const entry of this.itemEntries.values()) {
      const { item, group } = entry
      if (!is2dPlan && item.placementType === 'wall_mounted' && item.host.type === 'wall') {
        group.visible = !cutWallIds.has(item.host.wallId)
      } else {
        group.visible = true
      }
    }
  }

  // --- Camera & Render Loop ---

  private updateSize(): void {
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    this.resolution.set(width, height)
    this.renderer.setSize(width, height, false)

    const aspect = width / height
    this.perspCamera.aspect = aspect
    this.perspCamera.updateProjectionMatrix()

    this.orthoCamera.left = (-this.orthoFrustumSize * aspect) / 2
    this.orthoCamera.right = (this.orthoFrustumSize * aspect) / 2
    this.orthoCamera.top = this.orthoFrustumSize / 2
    this.orthoCamera.bottom = -this.orthoFrustumSize / 2
    this.orthoCamera.updateProjectionMatrix()

    this.rootGroup.traverse((obj) => {
      const maybeLine = obj as { material?: LineMaterial }
      if (
        maybeLine.material &&
        'resolution' in maybeLine.material &&
        maybeLine.material.resolution
      ) {
        maybeLine.material.resolution.set(width, height)
      }
    })
  }

  private updateCameraTransform(force = false): void {
    const lerp = force ? 1 : 0.18
    const changed =
      force ||
      Math.abs(this.azimuthDeg - this.desiredAzimuthDeg) > 0.04 ||
      Math.abs(this.pitchDeg - this.desiredPitchDeg) > 0.04 ||
      Math.abs(this.orbitDistance - this.desiredOrbitDistance) > 0.2 ||
      Math.abs(this.orthoZoom - this.desiredOrthoZoom) > 0.001 ||
      this.target.distanceToSquared(this.desiredTarget) > 0.05

    this.azimuthDeg += (this.desiredAzimuthDeg - this.azimuthDeg) * lerp
    this.pitchDeg += (this.desiredPitchDeg - this.pitchDeg) * lerp
    this.orbitDistance += (this.desiredOrbitDistance - this.orbitDistance) * lerp
    this.orthoZoom += (this.desiredOrthoZoom - this.orthoZoom) * lerp
    this.target.lerp(this.desiredTarget, lerp)

    // Update 3D Perspective Camera (free spherical orbit around floor target)
    const azRad = degToRad(this.azimuthDeg)
    const pitchRad = degToRad(this.pitchDeg)
    const horiz = this.orbitDistance * Math.cos(pitchRad)
    const py = this.orbitDistance * Math.sin(pitchRad)
    const px = this.target.x + Math.sin(azRad) * horiz
    const pz = this.target.z + Math.cos(azRad) * horiz
    this.perspCamera.position.set(px, py, pz)
    this.perspCamera.lookAt(this.target.x, 40, this.target.z)

    // Update 2D Orthographic Top-Down Blueprint Camera (clean north-up)
    this.orthoCamera.position.set(this.target.x, 1800, this.target.z + 0.01)
    this.orthoCamera.lookAt(this.target.x, 0, this.target.z)
    this.orthoCamera.zoom = this.orthoZoom
    this.orthoCamera.updateProjectionMatrix()

    if (changed) {
      this.updateWallCutaway()
      this.emitRoomLabels()
    }
  }

  private emitRoomLabels(): void {
    if (!this.doc || !this.callbacks.onRoomLabelsChange) return
    const width = this.resolution.x
    const height = this.resolution.y
    const cam = this.activeCamera
    const labels: RoomLabelProjection[] = []
    for (const room of this.doc.floorplan.rooms) {
      const poly = getRoomPolygon(this.doc, room)
      if (poly.length < 3) continue
      const c = polygonCentroid(poly)
      const areaSqm = quantize(Math.abs(polygonSignedArea(poly)) / 10000, 0.1)
      const v = new THREE.Vector3(c.x, 6, c.y).project(cam)
      if (v.z > 1) continue
      labels.push({
        roomId: room.id,
        name: room.name,
        areaSqm,
        screenX: ((v.x + 1) / 2) * width,
        screenY: ((-v.y + 1) / 2) * height,
      })
    }
    this.callbacks.onRoomLabelsChange(labels)
  }

  private tick = (): void => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.tick)
    this.updateCameraTransform()
    this.renderer.render(this.scene, this.activeCamera)
  }

  // --- Pointer Events ---

  private getGroundIntersection(e: PointerEvent): Vec2 | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.activeCamera)
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null
    return { x: hit.x, y: hit.z }
  }

  private snapDrawPoint(raw: Vec2, anchor: Vec2 | null, freeAngle: boolean): Vec2 {
    if (this.doc) {
      for (const c of this.doc.floorplan.corners) {
        if (Math.hypot(c.x - raw.x, c.y - raw.y) < 18) {
          return { x: c.x, y: c.y }
        }
      }
    }
    let sx = quantize(raw.x, 10)
    let sy = quantize(raw.y, 10)
    if (anchor && !freeAngle) {
      const dx = sx - anchor.x
      const dy = sy - anchor.y
      if (Math.abs(dx) > Math.abs(dy) * 2.2) {
        sy = anchor.y
      } else if (Math.abs(dy) > Math.abs(dx) * 2.2) {
        sx = anchor.x
      }
    }
    return { x: sx, y: sy }
  }

  private onPointerDown = (e: PointerEvent): void => {
    const dom = this.renderer.domElement
    dom.setPointerCapture(e.pointerId)

    // Right button, middle button, or Alt/Shift+Left -> Pan
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
      this.isPanning = true
      this.panStartClient.set(e.clientX, e.clientY)
      this.panStartTarget.copy(this.desiredTarget)
      dom.style.cursor = 'grabbing'
      return
    }

    if (e.button !== 0) return

    if (this.tool === 'draw_wall') {
      const pt = this.getGroundIntersection(e)
      if (!pt) return
      const snapped = this.snapDrawPoint(pt, this.drawWallStart, e.shiftKey)
      if (!this.drawWallStart) {
        this.drawWallStart = snapped
        this.drawWallCurrent = snapped
        this.rebuildOverlay()
      } else {
        const len = Math.hypot(snapped.x - this.drawWallStart.x, snapped.y - this.drawWallStart.y)
        if (len >= 20) {
          this.callbacks.onAddWallCommit?.(
            this.drawWallStart.x,
            this.drawWallStart.y,
            snapped.x,
            snapped.y,
          )
        }
        this.drawWallStart = null
        this.drawWallCurrent = null
        this.callbacks.onDrawPreviewChange?.(null)
        this.rebuildOverlay()
      }
      return
    }

    const rect = dom.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.activeCamera)

    const itemHits = this.raycaster.intersectObjects(this.itemGroup.children, true)
    const hitItemMesh = itemHits.find((h) => h.object.visible && h.object.userData.itemId)
    if (hitItemMesh) {
      const itemId = String(hitItemMesh.object.userData.itemId)
      const entry = this.itemEntries.get(itemId)
      this.selectedItemId = itemId
      this.selectedRoomId = null
      this.callbacks.onSelectItem?.(itemId)
      this.callbacks.onSelectRoom?.(null)
      this.rebuildOverlay()

      if (entry && !entry.item.locked && entry.item.placementType !== 'surface') {
        const groundPt = this.getGroundIntersection(e)
        if (groundPt) {
          this.draggingItemId = itemId
          this.dragOffset.set(
            entry.item.transform.x - groundPt.x,
            entry.item.transform.y - groundPt.y,
          )
          this.dragOriginalPos.set(entry.item.transform.x, entry.item.transform.y)
          this.dragMoved = false
          dom.style.cursor = 'move'
        }
      }
      return
    }

    // Check which room was clicked (deferred until pointerup in 3D mode so left-drag orbits freely!)
    const floorHits = this.raycaster.intersectObjects(this.floorGroup.children, false)
    let clickedRoomId: string | null = null
    for (const fh of floorHits) {
      const rid = this.floorMeshToRoomId.get(fh.object)
      if (rid) {
        clickedRoomId = rid
        break
      }
    }

    if (this.viewMode === '3d') {
      this.isOrbiting = true
      this.orbitMoved = false
      this.orbitStartClient.set(e.clientX, e.clientY)
      this.orbitStartAzimuth = this.desiredAzimuthDeg
      this.orbitStartPitch = this.desiredPitchDeg
      this.pendingFloorRoomId = clickedRoomId
      dom.style.cursor = 'grab'
      return
    }

    // In 2D mode, immediate room selection / clear
    this.selectedItemId = null
    this.selectedRoomId = clickedRoomId
    this.callbacks.onSelectItem?.(null)
    this.callbacks.onSelectRoom?.(clickedRoomId)
    this.rebuildOverlay()
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.isOrbiting && this.viewMode === '3d') {
      const dx = e.clientX - this.orbitStartClient.x
      const dy = e.clientY - this.orbitStartClient.y
      if (Math.hypot(dx, dy) > 3) {
        this.orbitMoved = true
        this.renderer.domElement.style.cursor = 'grabbing'
      }
      this.desiredAzimuthDeg = this.orbitStartAzimuth - dx * 0.42
      this.desiredPitchDeg = Math.max(
        MIN_3D_PITCH_DEG,
        Math.min(MAX_3D_PITCH_DEG, this.orbitStartPitch + dy * 0.34),
      )
      return
    }

    if (this.isPanning) {
      const dx = e.clientX - this.panStartClient.x
      const dy = e.clientY - this.panStartClient.y
      const worldPerPx =
        this.viewMode === '2d'
          ? this.orthoFrustumSize / (this.resolution.y * this.orthoZoom)
          : (2 * this.orbitDistance * Math.tan(degToRad(DEFAULT_3D_FOV) / 2)) / this.resolution.y

      const cam = this.activeCamera
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)
      right.y = 0
      right.normalize()
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
      forward.y = 0
      if (forward.lengthSq() < 1e-4) {
        forward.set(0, 0, -1)
      } else {
        forward.normalize()
      }

      this.desiredTarget
        .copy(this.panStartTarget)
        .addScaledVector(right, -dx * worldPerPx)
        .addScaledVector(forward, dy * worldPerPx * 1.15)
      return
    }

    if (this.tool === 'draw_wall' && this.drawWallStart) {
      const pt = this.getGroundIntersection(e)
      if (!pt) return
      const snapped = this.snapDrawPoint(pt, this.drawWallStart, e.shiftKey)
      this.drawWallCurrent = snapped
      this.rebuildOverlay()
      this.callbacks.onDrawPreviewChange?.({
        start: this.drawWallStart,
        end: snapped,
        lengthCm: quantize(
          Math.hypot(snapped.x - this.drawWallStart.x, snapped.y - this.drawWallStart.y),
          1,
        ),
      })
      return
    }

    if (this.draggingItemId && this.doc) {
      const entry = this.itemEntries.get(this.draggingItemId)
      const pt = this.getGroundIntersection(e)
      if (!entry || !pt) return
      const nx = quantize(pt.x + this.dragOffset.x, 5)
      const ny = quantize(pt.y + this.dragOffset.y, 5)
      const deltaX = nx - entry.item.transform.x
      const deltaY = ny - entry.item.transform.y

      entry.group.position.x = nx
      entry.group.position.z = ny
      entry.item = {
        ...entry.item,
        transform: { ...entry.item.transform, x: nx, y: ny },
      }

      if (deltaX !== 0 || deltaY !== 0) {
        for (const childEntry of this.itemEntries.values()) {
          if (
            childEntry.item.host.type === 'item' &&
            childEntry.item.host.itemId === this.draggingItemId
          ) {
            const cx = childEntry.item.transform.x + deltaX
            const cy = childEntry.item.transform.y + deltaY
            childEntry.group.position.x = cx
            childEntry.group.position.z = cy
            childEntry.item = {
              ...childEntry.item,
              transform: { ...childEntry.item.transform, x: cx, y: cy },
            }
          }
        }
      }

      this.dragMoved =
        Math.abs(nx - this.dragOriginalPos.x) > 1 || Math.abs(ny - this.dragOriginalPos.y) > 1
      this.rebuildOverlay()
    }
  }

  private onPointerUp = (e: PointerEvent): void => {
    const dom = this.renderer.domElement
    if (dom.hasPointerCapture(e.pointerId)) {
      dom.releasePointerCapture(e.pointerId)
    }

    if (this.isOrbiting) {
      const wasClick = !this.orbitMoved
      const roomId = this.pendingFloorRoomId
      this.isOrbiting = false
      this.orbitMoved = false
      this.pendingFloorRoomId = null
      dom.style.cursor = this.tool === 'draw_wall' ? 'crosshair' : 'default'
      if (wasClick) {
        this.selectedItemId = null
        this.selectedRoomId = roomId
        this.callbacks.onSelectItem?.(null)
        this.callbacks.onSelectRoom?.(roomId)
        this.rebuildOverlay()
      }
    }

    if (this.isPanning) {
      this.isPanning = false
      dom.style.cursor = this.tool === 'draw_wall' ? 'crosshair' : 'default'
    }

    if (this.draggingItemId) {
      const id = this.draggingItemId
      const entry = this.itemEntries.get(id)
      this.draggingItemId = null
      dom.style.cursor = 'default'
      if (entry && this.dragMoved) {
        this.callbacks.onMoveItemCommit?.(id, entry.item.transform.x, entry.item.transform.y)
      }
      this.dragMoved = false
    }
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.12 : 0.89
    this.zoomBy(factor)
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault()
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement
    dom.addEventListener('pointerdown', this.onPointerDown)
    dom.addEventListener('pointermove', this.onPointerMove)
    dom.addEventListener('pointerup', this.onPointerUp)
    dom.addEventListener('wheel', this.onWheel, { passive: false })
    dom.addEventListener('contextmenu', this.onContextMenu)
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement
    dom.removeEventListener('pointerdown', this.onPointerDown)
    dom.removeEventListener('pointermove', this.onPointerMove)
    dom.removeEventListener('pointerup', this.onPointerUp)
    dom.removeEventListener('wheel', this.onWheel)
    dom.removeEventListener('contextmenu', this.onContextMenu)
  }
}

export { getWallRoomSide, pointInPolygon, pointToSegmentDistance }
