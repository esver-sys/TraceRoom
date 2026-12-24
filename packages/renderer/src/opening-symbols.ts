import { type ThemePalette, getCatalogItem } from '@traceroom/catalog'
import type { Opening } from '@traceroom/schema'
import * as THREE from 'three'
import {
  createThreeToneMaterial,
  createWideEdges,
  createWideLineFromSegments,
} from './materials.js'
export const PLAN2D_WALL_HEIGHT = 2.4

export class OpeningSymbols {
  constructor(private readonly resolution: THREE.Vector2) {}
  public add3DOpeningGeometry(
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
    opGroup.userData.openingId = op.id
    for (const part of parts) {
      const box = new THREE.BoxGeometry(part.width, part.height, part.depth)
      const color =
        part.colorSlot === 'frame'
          ? (def.defaultColors.frame ?? palette.detailLine)
          : def.defaultColors.primary
      const mesh = new THREE.Mesh(box, createThreeToneMaterial(color, 1))
      mesh.position.set(part.x, part.z + part.height / 2, part.y)
      mesh.userData.openingId = op.id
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
    if (op.catalogId !== 'door_single') return
    this.addDoorPlanSymbolLocal(wallLocalGroup, op, wallThickness, palette, 0.25, false)
  }

  public addCutawayOpeningSymbol(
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
        createWideLineFromSegments(verts, palette.wallCutawayLine, 1.3, this.resolution),
      )
      return
    }

    if (op.catalogId === 'door_single') {
      this.addDoorPlanSymbolLocal(wallLocalGroup, op, wallThickness, palette, 0.25, false)
    }
  }

  public addPlan2DOpeningSymbol(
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
}
