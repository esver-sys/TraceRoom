import { type ThemePalette, getCatalogItem } from '@traceroom/catalog'
import { degToRad, localToWorld2D, normalizeAngleDeg, quantize } from '@traceroom/core'
import type { ColorSlots, Dimensions, SceneDocument, SceneItem } from '@traceroom/schema'
import * as THREE from 'three'
import { createThreeToneMaterial, createWideEdges, disposeObject3D } from '../shared/materials.js'

interface ItemRenderEntry {
  item: SceneItem
  original: SceneItem
  group: THREE.Group
}

function resolveSlotColor(
  colors: ColorSlots,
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
  return colors[slot] ?? colors.primary ?? palette.wallFill
}

export function buildParametricItemGroup(
  catalogId: string,
  dimensions: Dimensions,
  colors: ColorSlots,
  theme: SceneDocument['meta']['theme'],
  palette: ThemePalette,
  resolution: THREE.Vector2,
  options?: {
    itemId?: string | undefined
    opacity?: number | undefined
    overrideEdgeColor?: string | undefined
    dashed?: boolean | undefined
    sketchy?: boolean | undefined
  },
): THREE.Group {
  const group = new THREE.Group()
  const def = getCatalogItem(catalogId)
  const parts = def
    ? def.buildParts(dimensions)
    : [
        {
          kind: 'box' as const,
          x: 0,
          y: 0,
          z: 0,
          width: dimensions.width,
          depth: dimensions.depth,
          height: dimensions.height,
          colorSlot: 'primary' as const,
          edgeLevel: 'primary' as const,
        },
      ]

  const opacity = options?.opacity ?? 1
  const dashed = Boolean(options?.dashed)

  for (const part of parts) {
    const geometry =
      part.kind === 'cylinder'
        ? new THREE.CylinderGeometry(
            Math.max(0.25, (part.topWidth ?? part.width) / 2),
            Math.max(0.3, part.width / 2),
            Math.max(0.2, part.height),
            Math.max(6, Math.round(part.radialSegments ?? 16)),
          )
        : new THREE.BoxGeometry(
            Math.max(0.3, part.width),
            Math.max(0.2, part.height),
            Math.max(0.3, part.depth),
          )
    if (part.kind === 'cylinder' && Math.abs(part.width - part.depth) > 0.25) {
      geometry.scale(1, 1, Math.max(0.3, part.depth) / Math.max(0.6, part.width))
    }

    const slotHex = resolveSlotColor(colors, part.colorSlot, theme, palette)
    const mat = createThreeToneMaterial(slotHex, opacity)
    const mesh = new THREE.Mesh(geometry, mat)
    mesh.position.set(part.x, part.z + part.height / 2, part.y)
    if (part.rotXDeg || part.rotYDeg || part.rotZDeg) {
      mesh.rotation.order = 'YXZ'
      mesh.rotation.set(
        degToRad(part.rotXDeg ?? 0),
        -degToRad(part.rotZDeg ?? 0),
        -degToRad(part.rotYDeg ?? 0),
      )
    }
    if (options?.itemId) mesh.userData.itemId = options.itemId
    group.add(mesh)

    const edgeColor =
      options?.overrideEdgeColor ??
      (part.edgeLevel === 'primary' ? palette.primaryLine : palette.detailLine)
    const edgeWidth = part.edgeLevel === 'primary' ? 1.45 : 0.95
    const edges = createWideEdges(
      geometry,
      edgeColor,
      edgeWidth,
      resolution,
      dashed,
      Boolean(options?.sketchy),
    )
    edges.position.copy(mesh.position)
    edges.rotation.copy(mesh.rotation)
    group.add(edges)
  }

  return group
}

function moveEntry(entry: ItemRenderEntry, x: number, y: number, rotationDeg?: number) {
  entry.group.position.x = x
  entry.group.position.z = y
  const nextRot =
    rotationDeg !== undefined ? normalizeAngleDeg(rotationDeg) : entry.item.transform.rotationDeg
  entry.group.rotation.y = -degToRad(nextRot)
  entry.item = {
    ...entry.item,
    transform: { ...entry.item.transform, x, y, rotationDeg: nextRot },
  }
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
      const group = buildParametricItemGroup(
        item.catalogId,
        item.dimensions,
        item.colors,
        doc.meta.theme,
        palette,
        this.resolution,
        { itemId: item.id, sketchy: doc.meta.sketchyMode },
      )
      const baseY = item.placementType === 'floor_mat' ? 0.12 : item.transform.z
      group.position.set(item.transform.x, baseY, item.transform.y)
      group.rotation.y = -degToRad(item.transform.rotationDeg)
      group.userData.itemId = item.id

      this.group.add(group)
      this.entries.set(item.id, { item, original: item, group })
    }
  }

  pickHit(
    raycaster: THREE.Raycaster,
  ): { id: string; distance: number; point: THREE.Vector3 } | null {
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
    return hit
      ? { id: String(hit.object.userData.itemId), distance: hit.distance, point: hit.point }
      : null
  }

  pick(raycaster: THREE.Raycaster): string | null {
    return this.pickHit(raycaster)?.id ?? null
  }

  // Only move render entries. The host application commits the final position on release.
  previewTransforms(doc: SceneDocument): void {
    for (const {
      id,
      transform: { x, y, rotationDeg },
    } of doc.items) {
      const entry = this.entries.get(id)
      if (entry) moveEntry(entry, x, y, rotationDeg)
    }
  }

  previewMove(id: string, x: number, y: number, rotationDeg?: number): boolean {
    const entry = this.entries.get(id)
    if (!entry) return false
    const orig = entry.original
    const nextRot =
      rotationDeg !== undefined ? normalizeAngleDeg(rotationDeg) : orig.transform.rotationDeg
    const rotDelta = nextRot - orig.transform.rotationDeg
    moveEntry(entry, x, y, nextRot)

    for (const child of this.entries.values()) {
      const origChild = child.original
      if (origChild.host.type === 'item' && origChild.host.itemId === id) {
        const pos = localToWorld2D({ x, y }, nextRot, origChild.host.localX, origChild.host.localY)
        moveEntry(
          child,
          quantize(pos.x, 0.1),
          quantize(pos.y, 0.1),
          origChild.transform.rotationDeg + rotDelta,
        )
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
    entry.group.rotation.y = -degToRad(orig.transform.rotationDeg)
    entry.group.scale.set(1, 1, 1)
    entry.item = orig
    for (const child of this.entries.values()) {
      if (child.original.host.type === 'item' && child.original.host.itemId === id) {
        const co = child.original
        child.group.position.set(co.transform.x, co.transform.z, co.transform.y)
        child.group.rotation.y = -degToRad(co.transform.rotationDeg)
        child.group.scale.set(1, 1, 1)
        child.item = co
      }
    }
  }
}
