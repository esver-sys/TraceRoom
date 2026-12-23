import { getThemePalette } from '@traceroom/catalog'
import { createBlankRoomDoc } from '@traceroom/core'
import { Mesh, ShaderMaterial, Vector2 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { disposeObject3D } from '../../src/materials.js'
import { WallLayer } from '../../src/wall-layer.js'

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
})
