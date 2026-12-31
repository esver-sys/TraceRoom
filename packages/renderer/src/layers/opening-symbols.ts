import { type ThemePalette, getCatalogItem } from '@traceroom/catalog'
import { DEFAULT_BAY_DEPTH_CM } from '@traceroom/core'
import type { Opening } from '@traceroom/schema'
import * as THREE from 'three'
import {
  createThreeToneMaterial,
  createWideEdges,
  createWideLineFromSegments,
} from '../shared/materials.js'

export const PLAN2D_WALL_HEIGHT = 2.4

export class OpeningSymbols {
  constructor(private readonly resolution: THREE.Vector2) {}

  public add3DOpeningGeometry(
    wallLocalGroup: THREE.Group,
    op: Opening,
    wallThickness: number,
    palette: ThemePalette,
    bayOutSign: 1 | -1 = -1,
    sketchy = false,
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
    opGroup.userData.openingId = op.id
    for (const part of parts) {
      const box = new THREE.BoxGeometry(part.width, part.height, part.depth)
      const color =
        part.colorSlot === 'frame'
          ? (def.defaultColors.frame ?? palette.detailLine)
          : part.colorSlot === 'secondary'
            ? (def.defaultColors.secondary ?? def.defaultColors.primary)
            : def.defaultColors.primary
      const mesh = new THREE.Mesh(box, createThreeToneMaterial(color, 1))
      mesh.position.set(part.x, part.z + part.height / 2, part.y)
      mesh.userData.openingId = op.id
      const edges = createWideEdges(
        box,
        part.edgeLevel === 'primary' ? palette.primaryLine : palette.detailLine,
        part.edgeLevel === 'primary' ? 1.3 : 0.9,
        this.resolution,
        false,
        sketchy,
      )
      edges.position.copy(mesh.position)
      opGroup.add(mesh, edges)
    }

    if (op.catalogId === 'window_bay') {
      const bayDepth = op.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM
      const halfT = wallThickness / 2
      const frameColor = def.defaultColors.frame ?? palette.detailLine
      const sillColor =
        palette.id === 'blueprint' ? '#244C7A' : (def.defaultColors.secondary ?? palette.wallTop)
      const slabH = 6
      const topH = 5
      const seatZCenter = bayOutSign * (bayDepth / 2)
      const seatDepth = wallThickness + bayDepth
      const addBayBox = (
        w: number,
        h: number,
        d: number,
        x: number,
        y: number,
        z: number,
        color: string,
        lineW: number,
        edgeColor: string,
      ) => {
        const geom = new THREE.BoxGeometry(w, h, d)
        const mesh = new THREE.Mesh(geom, createThreeToneMaterial(color, 1))
        mesh.position.set(x, y, z)
        mesh.userData.openingId = op.id
        const edges = createWideEdges(geom, edgeColor, lineW, this.resolution, false, sketchy)
        edges.position.copy(mesh.position)
        opGroup.add(mesh, edges)
      }

      // Cantilevered bay seat slab & outer soffit roof
      addBayBox(
        op.width + 4,
        slabH,
        seatDepth + 2,
        0,
        slabH / 2,
        seatZCenter,
        sillColor,
        1.4,
        palette.structuralLine,
      )
      addBayBox(
        op.width + 4,
        topH,
        bayDepth + 4,
        0,
        op.height - topH / 2,
        bayOutSign * (halfT + bayDepth / 2),
        sillColor,
        1.4,
        palette.structuralLine,
      )
      // Exterior base skirt underneath bay window down to floor
      if (op.sillHeight > 4) {
        addBayBox(
          op.width,
          op.sillHeight,
          bayDepth,
          0,
          -op.sillHeight / 2,
          bayOutSign * (halfT + bayDepth / 2),
          palette.id === 'blueprint' || palette.id === 'pure_ink'
            ? palette.wallFill
            : palette.wallTop,
          1.3,
          palette.structuralLine,
        )
      }

      // Corner mullions & outer horizontal rails
      const mullionH = Math.max(8, op.height - slabH - topH)
      const mullionY = slabH + mullionH / 2
      const outerZ = bayOutSign * (halfT + bayDepth - 2.5)
      for (const sx of [-1, 1]) {
        addBayBox(
          5,
          mullionH,
          5,
          sx * (op.width / 2 - 2.5),
          mullionY,
          outerZ,
          frameColor,
          1.2,
          palette.primaryLine,
        )
      }
      // Three-sided translucent glazing (front + two side returns)
      const glassMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#CBE6F4'),
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const frontGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.max(8, op.width - 10), mullionH),
        glassMat,
      )
      frontGlass.position.set(0, mullionY, outerZ)
      frontGlass.renderOrder = 3
      frontGlass.userData.openingId = op.id
      opGroup.add(frontGlass)

      for (const sx of [-1, 1]) {
        const sideGlass = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.max(6, bayDepth - 6), mullionH),
          glassMat.clone(),
        )
        sideGlass.rotation.y = Math.PI / 2
        sideGlass.position.set(
          sx * (op.width / 2 - 2.5),
          mullionY,
          bayOutSign * (halfT + bayDepth / 2),
        )
        sideGlass.renderOrder = 3
        sideGlass.userData.openingId = op.id
        opGroup.add(sideGlass)
      }
    } else if (op.placementType === 'in_wall') {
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
      glass.userData.openingId = op.id
      opGroup.add(glass)
    }

    wallLocalGroup.add(opGroup)
  }

  public addDoorSwingArcLocal(
    wallLocalGroup: THREE.Group,
    op: Opening,
    wallThickness: number,
    palette: ThemePalette,
  ): void {
    if (op.catalogId === 'door_single') {
      this.addDoorPlanSymbolLocal(wallLocalGroup, op, wallThickness, palette, 0.25, false)
    } else if (op.catalogId === 'door_double') {
      this.addDoubleDoorPlanSymbolLocal(wallLocalGroup, op, wallThickness, palette, 0.25, false)
    }
  }

  public addCutawayOpeningSymbol(
    wallLocalGroup: THREE.Group,
    op: Opening,
    wallThickness: number,
    palette: ThemePalette,
    bayOutSign: 1 | -1 = -1,
    sketchy = false,
  ): void {
    const halfT = wallThickness / 2
    const s = op.offsetCm - op.width / 2
    const e = op.offsetCm + op.width / 2

    if (op.catalogId === 'window_bay') {
      const bayDepth = op.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM
      const sillH = 6
      const outerZ = bayOutSign * (halfT + bayDepth)
      const innerZ = -bayOutSign * (halfT - 1)
      const sillDepth = wallThickness - 1 + bayDepth
      const sillGeom = new THREE.BoxGeometry(op.width, sillH, sillDepth)
      sillGeom.translate(op.offsetCm, sillH / 2, bayOutSign * (bayDepth / 2))
      const sillMesh = new THREE.Mesh(sillGeom, createThreeToneMaterial('#E3EFF4', 1))
      sillMesh.userData.openingId = op.id
      wallLocalGroup.add(sillMesh)
      const y = sillH + 0.12
      const verts = [
        s,
        y,
        innerZ,
        e,
        y,
        innerZ,
        s,
        y,
        innerZ,
        s,
        y,
        outerZ,
        s,
        y,
        outerZ,
        e,
        y,
        outerZ,
        e,
        y,
        outerZ,
        e,
        y,
        innerZ,
      ]
      wallLocalGroup.add(
        createWideLineFromSegments(
          verts,
          palette.wallCutawayLine,
          1.35,
          this.resolution,
          false,
          1,
          sketchy,
        ),
      )
      return
    }

    if (op.placementType === 'in_wall') {
      const sillH = 6
      const sillGeom = new THREE.BoxGeometry(op.width, sillH, wallThickness - 2)
      sillGeom.translate(op.offsetCm, sillH / 2, 0)
      const sillMesh = new THREE.Mesh(sillGeom, createThreeToneMaterial('#E3EFF4', 1))
      sillMesh.userData.openingId = op.id
      wallLocalGroup.add(sillMesh)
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
        createWideLineFromSegments(
          verts,
          palette.wallCutawayLine,
          1.3,
          this.resolution,
          false,
          1,
          sketchy,
        ),
      )
      return
    }

    if (op.catalogId === 'door_single') {
      this.addDoorPlanSymbolLocal(wallLocalGroup, op, wallThickness, palette, 0.25, false)
    } else if (op.catalogId === 'door_double') {
      this.addDoubleDoorPlanSymbolLocal(wallLocalGroup, op, wallThickness, palette, 0.25, false)
    }
  }

  public addPlan2DOpeningSymbol(
    wallLocalGroup: THREE.Group,
    op: Opening,
    wallThickness: number,
    palette: ThemePalette,
    bayOutSign: 1 | -1 = -1,
    sketchy = false,
  ): void {
    const halfT = wallThickness / 2
    const s = op.offsetCm - op.width / 2
    const e = op.offsetCm + op.width / 2
    const yTop = PLAN2D_WALL_HEIGHT + 0.1

    if (op.catalogId === 'window_bay') {
      const bayDepth = op.bayDepthCm ?? DEFAULT_BAY_DEPTH_CM
      const sillColor = palette.id === 'blueprint' ? '#244C7A' : '#FFFFFF'
      const sillDepth = wallThickness + bayDepth
      const sillGeom = new THREE.BoxGeometry(op.width, PLAN2D_WALL_HEIGHT, sillDepth)
      sillGeom.translate(op.offsetCm, PLAN2D_WALL_HEIGHT / 2, bayOutSign * (bayDepth / 2))
      wallLocalGroup.add(new THREE.Mesh(sillGeom, createThreeToneMaterial(sillColor, 1)))

      const innerZ = -bayOutSign * halfT
      const outerZ = bayOutSign * (halfT + bayDepth)
      const glassOuterZ = bayOutSign * (halfT + bayDepth - 3.5)
      const wallOutZ = bayOutSign * halfT

      const outlineVerts = [
        s,
        yTop,
        innerZ,
        e,
        yTop,
        innerZ,
        s,
        yTop,
        innerZ,
        s,
        yTop,
        outerZ,
        s,
        yTop,
        outerZ,
        e,
        yTop,
        outerZ,
        e,
        yTop,
        outerZ,
        e,
        yTop,
        innerZ,
      ]
      wallLocalGroup.add(
        createWideLineFromSegments(
          outlineVerts,
          palette.structuralLine,
          1.6,
          this.resolution,
          false,
          1,
          sketchy,
        ),
      )

      const glassVerts = [
        s + 3.5,
        yTop + 0.08,
        wallOutZ,
        s + 3.5,
        yTop + 0.08,
        glassOuterZ,
        s + 3.5,
        yTop + 0.08,
        glassOuterZ,
        e - 3.5,
        yTop + 0.08,
        glassOuterZ,
        e - 3.5,
        yTop + 0.08,
        glassOuterZ,
        e - 3.5,
        yTop + 0.08,
        wallOutZ,
      ]
      wallLocalGroup.add(
        createWideLineFromSegments(
          glassVerts,
          palette.primaryLine,
          1.35,
          this.resolution,
          false,
          1,
          sketchy,
        ),
      )
      return
    }

    if (op.placementType === 'in_wall') {
      const sillColor = palette.id === 'blueprint' ? '#244C7A' : '#FFFFFF'
      const sillGeom = new THREE.BoxGeometry(op.width, PLAN2D_WALL_HEIGHT, wallThickness)
      sillGeom.translate(op.offsetCm, PLAN2D_WALL_HEIGHT / 2, 0)
      wallLocalGroup.add(new THREE.Mesh(sillGeom, createThreeToneMaterial(sillColor, 1)))

      const sillEdges = [s, yTop, -halfT, e, yTop, -halfT, s, yTop, halfT, e, yTop, halfT]
      wallLocalGroup.add(
        createWideLineFromSegments(
          sillEdges,
          palette.detailLine,
          1.1,
          this.resolution,
          false,
          1,
          sketchy,
        ),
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
          false,
          1,
          sketchy,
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

    if (op.catalogId === 'door_double') {
      this.addDoubleDoorPlanSymbolLocal(
        wallLocalGroup,
        op,
        wallThickness,
        palette,
        PLAN2D_WALL_HEIGHT,
        true,
      )
      return
    }

    if (op.catalogId === 'door_arch') {
      const jambW = 4.5
      const frameColor = palette.id === 'blueprint' ? '#2B5B8C' : '#C9B89D'
      for (const jx of [s + jambW / 2, e - jambW / 2]) {
        const jambGeom = new THREE.BoxGeometry(jambW, PLAN2D_WALL_HEIGHT, wallThickness + 1.2)
        jambGeom.translate(jx, PLAN2D_WALL_HEIGHT / 2, 0)
        wallLocalGroup.add(
          new THREE.Mesh(jambGeom, createThreeToneMaterial(frameColor, 1)),
          createWideEdges(jambGeom, palette.structuralLine, 1.4, this.resolution),
        )
      }
      wallLocalGroup.add(
        createWideLineFromSegments(
          [
            s + jambW,
            yTop,
            -halfT,
            e - jambW,
            yTop,
            -halfT,
            s + jambW,
            yTop,
            halfT,
            e - jambW,
            yTop,
            halfT,
          ],
          palette.auxLine,
          1.1,
          this.resolution,
          true,
          0.75,
        ),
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

  private addDoubleDoorPlanSymbolLocal(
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
    const leafW = Math.max(20, (op.width - jambW * 2) / 2)
    const normalSign = (op.swing?.side ?? 'front') === 'front' ? 1 : -1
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
    }

    const arcY = showSolidLeaf ? leafHeight + 0.08 : 1.55
    const steps = 20
    for (const [pivotX, tanSign] of [
      [opStart + jambW, 1],
      [opEnd - jambW, -1],
    ] as const) {
      if (showSolidLeaf) {
        const leafThick = 3.6
        const leafGeom = new THREE.BoxGeometry(leafThick, leafHeight, leafW)
        leafGeom.translate(
          pivotX + (tanSign * leafThick) / 2,
          leafHeight / 2,
          pivotZ + (normalSign * leafW) / 2,
        )
        wallLocalGroup.add(
          new THREE.Mesh(leafGeom, createThreeToneMaterial(leafColor, 1)),
          createWideEdges(leafGeom, palette.structuralLine, 1.4, this.resolution),
        )
      } else {
        wallLocalGroup.add(
          createWideLineFromSegments(
            [pivotX, 1.5, pivotZ, pivotX, 1.5, pivotZ + normalSign * leafW],
            palette.detailLine,
            1.2,
            this.resolution,
          ),
        )
      }
      const arcVerts: number[] = []
      for (let i = 0; i < steps; i++) {
        const a0 = (i / steps) * (Math.PI / 2)
        const a1 = ((i + 1) / steps) * (Math.PI / 2)
        const x0 = pivotX + tanSign * Math.cos(a0) * leafW
        const z0 = pivotZ + normalSign * Math.sin(a0) * leafW
        const x1 = pivotX + tanSign * Math.cos(a1) * leafW
        const z1 = pivotZ + normalSign * Math.sin(a1) * leafW
        arcVerts.push(x0, arcY, z0, x1, arcY, z1)
      }
      wallLocalGroup.add(
        createWideLineFromSegments(
          arcVerts,
          showSolidLeaf ? palette.primaryLine : palette.detailLine,
          showSolidLeaf ? 1.2 : 1.0,
          this.resolution,
          true,
          showSolidLeaf ? 0.85 : 0.65,
        ),
      )
    }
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
}
