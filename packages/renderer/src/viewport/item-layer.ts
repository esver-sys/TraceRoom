import { type ThemePalette, getCatalogItem } from '@traceroom/catalog'
import { degToRad, quantize } from '@traceroom/core'
import type { SceneDocument, SceneItem } from '@traceroom/schema'
import * as THREE from 'three'
import { createThreeToneMaterial, createWideEdges, disposeObject3D } from '../materials.js'

interface ItemRenderEntry {
  item: SceneItem
  original: SceneItem
  group: THREE.Group
}

function moveEntry(entry: ItemRenderEntry, x: number, y: number) {
  entry.group.position.x = x
  entry.group.position.z = y
  entry.item = { ...entry.item, transform: { ...entry.item.transform, x, y } }
}

export class ItemLayer {
  readonly group = new THREE.Group()
  readonly entries = new Map<string, ItemRenderEntry>()

  constructor(private readonly resolution: THREE.Vector2) {}

  build(doc: SceneDocument, palette: ThemePalette): void {
    disposeObject3D(this.group)
    this.group.clear()
    this.entries.clear()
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

      this.group.add(group)
      this.entries.set(item.id, { item, original: item, group })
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

  pickHit(raycaster: THREE.Raycaster): { id: string; distance: number } | null {
    const hits = raycaster.intersectObjects(this.group.children, true)
    const hit = hits.find((h) => {
      if (!h.object.userData.itemId) return false
      let cur: THREE.Object3D | null = h.object
      while (cur) {
        if (!cur.visible) return false
        cur = cur.parent
      }
      return true
    })
    return hit ? { id: String(hit.object.userData.itemId), distance: hit.distance } : null
  }

  pick(raycaster: THREE.Raycaster): string | null {
    return this.pickHit(raycaster)?.id ?? null
  }

  // Only move render entries. The host application commits the final position on release.
  previewMove(id: string, x: number, y: number): boolean {
    const entry = this.entries.get(id)
    if (!entry) return false
    const dx = x - entry.item.transform.x
    const dy = y - entry.item.transform.y
    moveEntry(entry, x, y)
    if (dx !== 0 || dy !== 0) {
      for (const child of this.entries.values()) {
        const { host, transform } = child.item
        if (host.type === 'item' && host.itemId === id) {
          moveEntry(child, transform.x + dx, transform.y + dy)
        }
      }
    }
    return true
  }

  previewElevation(id: string, z: number): boolean {
    const entry = this.entries.get(id)
    if (!entry) return false
    const nextZ = quantize(Math.max(0, z), 0.1)
    entry.group.position.y = entry.item.placementType === 'floor_mat' ? 0.12 : nextZ
    entry.item = { ...entry.item, transform: { ...entry.item.transform, z: nextZ } }
    for (const child of this.entries.values()) {
      if (child.item.host.type === 'item' && child.item.host.itemId === id) {
        const childZ = quantize(nextZ + entry.item.dimensions.height, 0.1)
        child.group.position.y = childZ
        child.item = { ...child.item, transform: { ...child.item.transform, z: childZ } }
      }
    }
    return true
  }

  previewHeight(id: string, height: number): boolean {
    return this.previewResize(id, { height })
  }

  previewResize(
    id: string,
    patch: {
      x?: number
      y?: number
      z?: number
      width?: number
      depth?: number
      height?: number
    },
  ): boolean {
    const entry = this.entries.get(id)
    if (!entry) return false
    const orig = entry.original
    const nextX = patch.x !== undefined ? quantize(patch.x, 0.1) : entry.item.transform.x
    const nextY = patch.y !== undefined ? quantize(patch.y, 0.1) : entry.item.transform.y
    const nextZ =
      patch.z !== undefined ? quantize(Math.max(0, patch.z), 0.1) : entry.item.transform.z
    const nextW =
      patch.width !== undefined
        ? quantize(Math.max(1, patch.width), 0.1)
        : entry.item.dimensions.width
    const nextD =
      patch.depth !== undefined
        ? quantize(Math.max(1, patch.depth), 0.1)
        : entry.item.dimensions.depth
    const nextH =
      patch.height !== undefined
        ? quantize(Math.max(0.5, patch.height), 0.1)
        : entry.item.dimensions.height

    const baseY = orig.placementType === 'floor_mat' ? 0.12 : nextZ
    entry.group.position.set(nextX, baseY, nextY)
    entry.group.scale.set(
      Math.max(0.05, nextW / Math.max(0.5, orig.dimensions.width)),
      Math.max(0.05, nextH / Math.max(0.2, orig.dimensions.height)),
      Math.max(0.05, nextD / Math.max(0.5, orig.dimensions.depth)),
    )
    entry.item = {
      ...entry.item,
      transform: { ...entry.item.transform, x: nextX, y: nextY, z: nextZ },
      dimensions: { width: nextW, depth: nextD, height: nextH },
    }
    const dx = nextX - orig.transform.x
    const dy = nextY - orig.transform.y
    for (const child of this.entries.values()) {
      if (child.original.host.type === 'item' && child.original.host.itemId === id) {
        const cx = quantize(child.original.transform.x + dx, 0.1)
        const cy = quantize(child.original.transform.y + dy, 0.1)
        const cz = quantize(nextZ + nextH, 0.1)
        child.group.position.set(cx, cz, cy)
        child.item = {
          ...child.item,
          transform: { ...child.item.transform, x: cx, y: cy, z: cz },
        }
      }
    }
    return true
  }

  restorePreview(id: string): void {
    const entry = this.entries.get(id)
    if (!entry) return
    const orig = entry.original
    const baseY = orig.placementType === 'floor_mat' ? 0.12 : orig.transform.z
    entry.group.position.set(orig.transform.x, baseY, orig.transform.y)
    entry.group.scale.set(1, 1, 1)
    entry.item = orig
    for (const child of this.entries.values()) {
      if (child.original.host.type === 'item' && child.original.host.itemId === id) {
        const co = child.original
        child.group.position.set(co.transform.x, co.transform.z, co.transform.y)
        child.group.scale.set(1, 1, 1)
        child.item = co
      }
    }
  }
}
