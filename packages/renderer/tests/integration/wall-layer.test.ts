import { getThemePalette } from '@traceroom/catalog'
import { createBlankRoomDoc, createOpenLPlanDoc, createThreeBedroomDoc } from '@traceroom/core'
import { Mesh, ShaderMaterial, Vector2 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { WallLayer } from '../../src/layers/wall-layer.js'
import { disposeObject3D } from '../../src/shared/materials.js'

describe('Wall layer', () => {
  it('builds both wall finishes and releases the previous geometry when rebuilding', () => {
    const layer = new WallLayer(new Vector2(800, 600))
    const doc = createBlankRoomDoc()
    const palette = getThemePalette(doc.meta.theme)
    layer.build(doc, palette)
    const entry = layer.entries[0]
    const mesh = entry?.fullGroup.children[0]
    if (!entry || !(mesh instanceof Mesh) || !(mesh.material instanceof ShaderMaterial))
      throw new Error('missing wall mesh')
    expect(mesh.material.uniforms.uColor?.value.getHexString()).toBe(
      entry.geom.wall.frontSurface.color.slice(1).toLowerCase(),
    )
    expect(mesh.material.uniforms.uBackColor?.value.getHexString()).toBe(
      entry.geom.wall.backSurface.color.slice(1).toLowerCase(),
    )
    const release = vi.fn()
    mesh.geometry.addEventListener('dispose', release)
    layer.build(doc, palette)
    expect(release).toHaveBeenCalledOnce()
    expect(layer.entries).toHaveLength(doc.floorplan.walls.length)
    disposeObject3D(layer.group)
  })

  it('renders virtual dividers at floor height and builds double door, archway and bay window symbols cleanly', () => {
    const layer = new WallLayer(new Vector2(1024, 768))
    const openPlan = createOpenLPlanDoc()
    layer.build(openPlan, getThemePalette(openPlan.meta.theme))
    const dividerWall = openPlan.floorplan.walls.find((w) => w.kind === 'divider')
    expect(dividerWall).toBeDefined()
    if (dividerWall) {
      expect(layer.getWallDisplayHeight(dividerWall.id, dividerWall.height)).toBe(0.5)
      expect(layer.entries.find((e) => e.wallId === dividerWall.id)?.exteriorNormal).toBeNull()
    }

    const threeBed = createThreeBedroomDoc()
    layer.build(threeBed, getThemePalette(threeBed.meta.theme))
    expect(layer.entries).toHaveLength(threeBed.floorplan.walls.length)
    disposeObject3D(layer.group)
  })
})
