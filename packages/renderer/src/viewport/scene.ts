import { getThemePalette } from '@traceroom/catalog'
import type { SceneDocument } from '@traceroom/schema'
import * as THREE from 'three'
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { FloorLayer } from '../layers/floor-layer.js'
import { ItemLayer } from '../layers/item-layer.js'
import { OverlayLayer } from '../layers/overlay.js'
import { UnderlayLayer } from '../layers/underlay-layer.js'
import { WallLayer } from '../layers/wall-layer.js'
import { disposeObject3D } from '../shared/materials.js'
import type { ViewMode, WallCutawayMode } from './types.js'

export class ViewportScene {
  readonly scene = new THREE.Scene()
  private readonly rootGroup = new THREE.Group()
  readonly floors: FloorLayer
  readonly underlay: UnderlayLayer
  readonly walls: WallLayer
  readonly items: ItemLayer
  readonly overlay: OverlayLayer
  doc: SceneDocument | null = null
  wallCutawayMode: WallCutawayMode = 'auto'

  constructor(resolution: THREE.Vector2) {
    this.floors = new FloorLayer(resolution)
    this.underlay = new UnderlayLayer()
    this.walls = new WallLayer(resolution)
    this.items = new ItemLayer(resolution)
    this.overlay = new OverlayLayer(resolution, this.walls, this.items)
    this.rootGroup.add(
      this.floors.gridGroup,
      this.floors.floorGroup,
      this.underlay.group,
      this.floors.sunGroup,
      this.walls.group,
      this.items.group,
      this.overlay.group,
    )
    this.scene.add(this.rootGroup)
  }

  build(doc: SceneDocument, mode: ViewMode): void {
    this.doc = doc
    const palette = getThemePalette(doc.meta.theme)
    this.scene.background = new THREE.Color(palette.background)
    this.floors.build(doc, palette)
    this.walls.build(doc, palette)
    this.items.build(doc, palette)
    this.overlay.rebuild(doc, mode)
    this.scene.updateMatrixWorld(true)
  }

  resizeLines(width: number, height: number): void {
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

  /**
   * Smart wall cutaway in 3D perspective: evaluates each exterior wall's outward normal
   * against the actual 3D camera-to-wall direction vector so orbiting 360° smoothly reveals interiors.
   */
  updateWallCutaway(mode: ViewMode, camPos: THREE.Vector3): void {
    if (!this.doc) return
    const is2dPlan = mode === '2d'
    const trackedWallIds = new Set<string>(this.overlay.selectedWallIds)
    if (this.overlay.selectedOpeningIds.length) {
      const ids = new Set(this.overlay.selectedOpeningIds)
      for (const op of this.doc.openings) if (ids.has(op.id)) trackedWallIds.add(op.wallId)
    }
    const prevVisibility = new Map<string, string>()
    for (const id of trackedWallIds) {
      const entry = this.walls.entries.find((e) => e.wallId === id)
      if (entry) {
        prevVisibility.set(id, `${entry.fullGroup.visible}:${entry.cutawayGroup.visible}`)
      }
    }

    this.floors.sunGroup.visible = !is2dPlan
    this.underlay.updateVisibility(mode)

    const cutWallIds = new Set<string>()

    for (const entry of this.walls.entries) {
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

    for (const cEntry of this.walls.corners) {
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

    for (const entry of this.items.entries.values()) {
      const { item, group } = entry
      if (!is2dPlan && item.placementType === 'wall_mounted' && item.host.type === 'wall') {
        group.visible = !cutWallIds.has(item.host.wallId)
      } else {
        group.visible = true
      }
    }

    if (!is2dPlan && trackedWallIds.size > 0) {
      for (const id of trackedWallIds) {
        const entry = this.walls.entries.find((e) => e.wallId === id)
        if (!entry) continue
        if (prevVisibility.get(id) !== `${entry.fullGroup.visible}:${entry.cutawayGroup.visible}`) {
          this.overlay.rebuild(this.doc, mode)
          break
        }
      }
    }
  }

  dispose(): void {
    this.underlay.dispose()
    disposeObject3D(this.rootGroup)
  }
}
