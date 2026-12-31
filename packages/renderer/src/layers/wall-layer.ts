import type { ThemePalette } from '@traceroom/catalog'
import {
  type CornerJoint,
  type Vec2,
  type WallGeometry,
  type WallJointSolution,
  computeWallJoints,
  findRoomContainingPoint,
  getWallGeometry,
  isWallDivider,
  polygonSignedArea,
} from '@traceroom/core'
import type { Opening, SceneDocument } from '@traceroom/schema'
import * as THREE from 'three'
import {
  createThreeToneMaterial,
  createWideLineFromSegments,
  disposeObject3D,
} from '../shared/materials.js'
import { pickOpening } from '../shared/plan-geometry.js'
import { CUTAWAY_HEIGHT } from '../shared/wall-display.js'
import { OpeningSymbols, PLAN2D_WALL_HEIGHT } from './opening-symbols.js'

interface WallRenderEntry {
  geom: WallGeometry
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

export class WallLayer {
  readonly group = new THREE.Group()
  readonly entries: WallRenderEntry[] = []
  readonly corners: CornerRenderEntry[] = []
  readonly symbols: OpeningSymbols
  trims: WallJointSolution['wallTrims'] = new Map()
  constructor(private readonly resolution: THREE.Vector2) {
    this.symbols = new OpeningSymbols(resolution)
  }
  public build(doc: SceneDocument, palette: ThemePalette): void {
    disposeObject3D(this.group)
    this.group.clear()
    this.entries.length = 0
    this.corners.length = 0
    const joints = computeWallJoints(doc)
    this.trims = joints.wallTrims
    const sketchy = Boolean(doc.meta.sketchyMode)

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
          target.add(
            createWideLineFromSegments(
              edgeVerts,
              edgeColor,
              lw,
              this.resolution,
              false,
              1,
              sketchy,
            ),
          )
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

      this.group.add(fullGroup, cutawayGroup, plan2dGroup)
      this.corners.push({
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

      const mid = {
        x: (geom.start.x + geom.end.x) / 2,
        y: (geom.start.y + geom.end.y) / 2,
      }

      if (isWallDivider(wall)) {
        const hitMat = new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
        const addDividerVisual = (
          target: THREE.Group,
          yLine: number,
          lw: number,
          opacity: number,
        ) => {
          const hitGeom = new THREE.PlaneGeometry(geom.length, 14)
          hitGeom.rotateX(-Math.PI / 2)
          hitGeom.translate(geom.length / 2, 0.2, 0)
          const hitMesh = new THREE.Mesh(hitGeom, hitMat.clone())
          hitMesh.userData.wallId = wall.id
          target.add(hitMesh)
          target.add(
            createWideLineFromSegments(
              [0, yLine, 0, geom.length, yLine, 0],
              palette.detailLine,
              lw,
              this.resolution,
              true,
              opacity,
              sketchy,
            ),
          )
        }
        addDividerVisual(fullGroup, 0.45, 1.35, 0.72)
        addDividerVisual(cutawayGroup, 0.45, 1.35, 0.72)
        addDividerVisual(plan2dGroup, PLAN2D_WALL_HEIGHT + 0.15, 1.7, 0.9)
        hitMat.dispose()

        this.group.add(fullGroup, cutawayGroup, plan2dGroup)
        this.entries.push({
          geom,
          wallId: wall.id,
          mid,
          exteriorNormal: null,
          fullGroup,
          cutawayGroup,
          plan2dGroup,
        })
        continue
      }

      // Compute exact exterior outward normal (null for shared interior partition walls)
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
      const bayOutSign: 1 | -1 =
        exteriorNormal &&
        exteriorNormal.x * geom.frontNormal.x + exteriorNormal.y * geom.frontNormal.y >= 0
          ? 1
          : -1

      const useTheme = doc.meta.theme === 'blueprint' || doc.meta.theme === 'pure_ink'
      const wallColor = useTheme ? palette.wallFill : wall.frontSurface.color
      const backColor = useTheme ? palette.wallFill : wall.backSurface.color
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
      const fullMesh = new THREE.Mesh(
        extrudeGeom,
        createThreeToneMaterial(wallColor, 1, false, backColor),
      )
      fullMesh.userData.wallId = wall.id
      fullGroup.add(fullMesh)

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
          false,
          1,
          sketchy,
        ),
      )

      for (const op of wallOpenings) {
        this.symbols.add3DOpeningGeometry(
          fullGroup,
          op,
          wall.thickness,
          palette,
          bayOutSign,
          sketchy,
        )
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
        const cutMesh = new THREE.Mesh(boxGeom, createThreeToneMaterial(palette.wallTop, 1))
        cutMesh.userData.wallId = wall.id
        cutawayGroup.add(cutMesh)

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
          createWideLineFromSegments(
            cutVerts,
            palette.wallCutawayLine,
            1.5,
            this.resolution,
            false,
            1,
            sketchy,
          ),
        )
      }
      for (const op of wallOpenings) {
        this.symbols.addCutawayOpeningSymbol(
          cutawayGroup,
          op,
          wall.thickness,
          palette,
          bayOutSign,
          sketchy,
        )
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
          createWideLineFromSegments(
            planVerts,
            palette.structuralLine,
            2.2,
            this.resolution,
            false,
            1,
            sketchy,
          ),
        )
      }
      for (const op of wallOpenings) {
        this.symbols.addPlan2DOpeningSymbol(
          plan2dGroup,
          op,
          wall.thickness,
          palette,
          bayOutSign,
          sketchy,
        )
      }

      this.group.add(fullGroup, cutawayGroup, plan2dGroup)

      this.entries.push({
        geom,
        wallId: wall.id,
        mid,
        exteriorNormal,
        fullGroup,
        cutawayGroup,
        plan2dGroup,
      })
    }
  }

  public isWallCutaway(wallId: string): boolean {
    const entry = this.entries.find((e) => e.wallId === wallId)
    return Boolean(entry?.cutawayGroup.visible && !entry.fullGroup.visible)
  }

  public getWallDisplayHeight(wallId: string, fallbackHeight: number): number {
    const entry = this.entries.find((e) => e.wallId === wallId)
    if (entry && isWallDivider(entry.geom.wall)) return 0.5
    return this.isWallCutaway(wallId) ? CUTAWAY_HEIGHT : fallbackHeight
  }

  public getBayOutSign(wallId: string): 1 | -1 {
    const entry = this.entries.find((e) => e.wallId === wallId)
    if (!entry?.exteriorNormal) return -1
    const dot =
      entry.exteriorNormal.x * entry.geom.frontNormal.x +
      entry.exteriorNormal.y * entry.geom.frontNormal.y
    return dot >= 0 ? 1 : -1
  }

  public pick3D(
    raycaster: THREE.Raycaster,
    openings: readonly Opening[],
    groundPoint: Vec2 | null,
  ): { kind: 'opening' | 'wall'; id: string; distance: number } | null {
    const visibleGroups: THREE.Object3D[] = []
    const cutawayEntries: WallRenderEntry[] = []
    for (const entry of this.entries) {
      if (entry.fullGroup.visible) visibleGroups.push(entry.fullGroup)
      else if (entry.cutawayGroup.visible) {
        visibleGroups.push(entry.cutawayGroup)
        cutawayEntries.push(entry)
      }
    }

    let best: { kind: 'opening' | 'wall'; id: string; distance: number } | null = null
    if (visibleGroups.length > 0) {
      const hits = raycaster.intersectObjects(visibleGroups, true)
      for (const hit of hits) {
        const openingId = hit.object.userData.openingId
        if (typeof openingId === 'string') {
          best = { kind: 'opening', id: openingId, distance: hit.distance }
          break
        }
        const wallId = hit.object.userData.wallId
        if (typeof wallId === 'string') {
          best = { kind: 'wall', id: wallId, distance: hit.distance }
          break
        }
      }
    }

    if (groundPoint && cutawayEntries.length > 0) {
      const cutawayIds = new Set(cutawayEntries.map((e) => e.wallId))
      const cutawayDoors = openings.filter(
        (op) => op.placementType === 'in_wall_floor' && cutawayIds.has(op.wallId),
      )
      const hitDoor = pickOpening(cutawayEntries, cutawayDoors, groundPoint, 1.5)
      if (hitDoor) {
        const distance = raycaster.ray.origin.distanceTo(
          new THREE.Vector3(groundPoint.x, 0, groundPoint.y),
        )
        if (
          !best ||
          (best.kind === 'wall' && distance <= best.distance + 25) ||
          distance < best.distance
        ) {
          best = { kind: 'opening', id: hitDoor.opening.id, distance }
        }
      }
    }

    return best
  }
}
