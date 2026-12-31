import { CATALOG_ITEMS, getThemePalette } from '@traceroom/catalog'
import { createBlankRoomDoc, createStarterStudioDoc } from '@traceroom/core'
import { Mesh, Vector2, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { buildParametricItemGroup } from '../../src/layers/item-layer.js'
import { disposeObject3D } from '../../src/shared/materials.js'
import { ViewportScene } from '../../src/viewport/scene.js'

describe('Viewport layers', () => {
  it('cuts exterior walls facing the camera, keeps partitions and links corners and mounted items', () => {
    const scene = new ViewportScene(new Vector2(800, 600))
    const doc = createStarterStudioDoc()
    scene.build(doc, '3d')
    const art = Array.from(scene.items.entries.values()).find(
      (e) => e.item.catalogId === 'wall_art',
    )
    const host = art?.item.host
    if (!art || host?.type !== 'wall') throw new Error('missing wall art')
    const wall = scene.walls.entries.find((e) => e.wallId === host.wallId)
    const partition = scene.walls.entries.find((e) => !e.exteriorNormal)
    const west = new Vector3(-900, 700, 220)
    scene.updateWallCutaway('3d', west)
    expect(wall?.cutawayGroup.visible).toBe(true)
    expect(art.group.visible).toBe(false)
    expect(partition?.fullGroup.visible).toBe(true)
    expect(scene.walls.corners.every((c) => c.fullGroup.visible)).toBe(true)
    scene.updateWallCutaway('3d', new Vector3(1800, 700, 220))
    expect(art.group.visible).toBe(true)
    scene.wallCutawayMode = 'half'
    scene.updateWallCutaway('3d', west)
    expect(scene.walls.corners.length).toBeGreaterThan(0)
    expect(scene.walls.corners.every((c) => c.cutawayGroup.visible)).toBe(true)
    expect(partition?.cutawayGroup.visible).toBe(true)
    scene.wallCutawayMode = 'full'
    scene.updateWallCutaway('3d', west)
    expect(wall?.fullGroup.visible).toBe(true)
    expect(art.group.visible).toBe(true)
    scene.updateWallCutaway('2d', west)
    expect(wall?.plan2dGroup.visible).toBe(true)
    expect(wall?.fullGroup.visible).toBe(false)
    expect(scene.floors.sunGroup.visible).toBe(false)
    scene.dispose()
  })

  it('reuses opening geometry while sliding and disposes it on replacement and teardown', () => {
    const scene = new ViewportScene(new Vector2(800, 600))
    const doc = createBlankRoomDoc()
    scene.build(doc, '2d')
    const door = doc.openings.find((o) => o.catalogId === 'door_single')
    if (!door) throw new Error('missing door')
    const overlay = scene.overlay
    overlay.updateOpening({ opening: door, error: null }, doc, '2d')
    const group = overlay.group.children[0]
    const mesh = group?.children[0]
    if (!(mesh instanceof Mesh)) throw new Error('missing preview geometry')
    const release = vi.fn()
    mesh.geometry.addEventListener('dispose', release)
    const opening = { ...door, offsetCm: 175 }
    overlay.updateOpening({ opening, error: null }, doc, '2d')
    expect(overlay.group.children[0]).toBe(group)
    expect(group?.position.x).toBeCloseTo(175)
    expect(release).not.toHaveBeenCalled()
    overlay.updateOpening({ opening, error: 'invalid' }, doc, '2d')
    expect(release).toHaveBeenCalledOnce()
    const updated = overlay.group.children[0]?.children[0]
    if (!(updated instanceof Mesh)) throw new Error('missing replacement geometry')
    const materialRelease = vi.fn()
    updated.material.addEventListener('dispose', materialRelease)
    scene.dispose()
    expect(materialRelease).toHaveBeenCalledOnce()
    expect(release).toHaveBeenCalledOnce()
  })

  it('syncs 3D wall selection overlay height when cutaway state changes and disposes old meshes', () => {
    const scene = new ViewportScene(new Vector2(800, 600))
    const doc = createBlankRoomDoc()
    scene.build(doc, '3d')
    const wall = doc.floorplan.walls[0]
    if (!wall) throw new Error('missing wall')
    scene.overlay.selectedWallId = wall.id
    scene.wallCutawayMode = 'full'
    scene.updateWallCutaway('3d', new Vector3(250, 500, 900))
    const fullMesh = scene.overlay.group.children[0]?.children[0]
    if (!(fullMesh instanceof Mesh)) throw new Error('missing 3D wall highlight')
    const released = vi.fn()
    fullMesh.geometry.addEventListener('dispose', released)
    scene.wallCutawayMode = 'half'
    scene.updateWallCutaway('3d', new Vector3(250, 500, 900))
    expect(released).toHaveBeenCalledOnce()
    expect(scene.walls.getWallDisplayHeight(wall.id, wall.height)).toBe(18)
    scene.dispose()
  })

  it('builds every catalog furniture prototype with synchronized rotated edges and clean disposal', () => {
    const palette = getThemePalette('paper_oak')
    const resolution = new Vector2(800, 600)
    const furniture = CATALOG_ITEMS.filter((item) => item.category !== 'openings')
    expect(furniture.length).toBeGreaterThanOrEqual(45)

    for (const def of furniture) {
      const group = buildParametricItemGroup(
        def.id,
        def.defaultDimensions,
        def.defaultColors,
        'paper_oak',
        palette,
        resolution,
        { itemId: `test_${def.id}` },
      )
      const parts = def.buildParts(def.defaultDimensions)
      expect(group.children.length).toBe(parts.length * 2)
      for (let i = 0; i < parts.length; i++) {
        const mesh = group.children[i * 2]
        const edges = group.children[i * 2 + 1]
        expect(mesh).toBeInstanceOf(Mesh)
        expect(edges?.position.toArray()).toEqual(mesh?.position.toArray())
        expect(edges?.rotation.toArray()).toEqual(mesh?.rotation.toArray())
      }
      const firstMesh = group.children[0]
      if (!(firstMesh instanceof Mesh)) throw new Error(`missing mesh for ${def.id}`)
      const released = vi.fn()
      firstMesh.geometry.addEventListener('dispose', released)
      disposeObject3D(group)
      expect(released).toHaveBeenCalledOnce()
    }
  })
})
