import { degToRad } from '@traceroom/core'
import * as THREE from 'three'
import type { FloorplanUnderlay, ViewMode } from '../viewport/types.js'

const UNDERLAY_Y = -0.1

export class UnderlayLayer {
  readonly group = new THREE.Group()
  private current: FloorplanUnderlay | null = null
  private currentUrl: string | null = null
  private texture: THREE.Texture | null = null
  private mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null
  private viewMode: ViewMode = '3d'

  public get underlay(): FloorplanUnderlay | null {
    return this.current
  }

  public setUnderlay(underlay: FloorplanUnderlay | null, onTextureReady?: () => void): void {
    if (!underlay) {
      this.clear()
      return
    }
    const prevUrl = this.currentUrl
    this.current = { ...underlay }

    if (!this.mesh || prevUrl !== underlay.imageDataUrl) {
      this.rebuildMesh(underlay, onTextureReady)
    }
    this.applyTransform(underlay)
    this.updateVisibility(this.viewMode)
  }

  public previewOffset(offsetX: number, offsetY: number): void {
    if (!this.mesh) return
    this.mesh.position.set(offsetX, UNDERLAY_Y, offsetY)
  }

  public restoreOffset(): void {
    if (!this.mesh || !this.current) return
    this.mesh.position.set(this.current.offsetX, UNDERLAY_Y, this.current.offsetY)
  }

  public updateVisibility(mode: ViewMode): void {
    this.viewMode = mode
    if (!this.current || !this.mesh) {
      this.group.visible = false
      return
    }
    this.group.visible = this.current.visible && (mode === '2d' || Boolean(this.current.showIn3D))
  }

  private rebuildMesh(underlay: FloorplanUnderlay, onTextureReady?: () => void): void {
    this.disposeMeshAndTexture()
    this.currentUrl = underlay.imageDataUrl

    const texture = this.createTexture(underlay.imageDataUrl, onTextureReady)
    this.texture = texture

    const geom = new THREE.PlaneGeometry(1, 1)
    geom.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: underlay.opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(geom, mat)
    mesh.renderOrder = 2
    this.mesh = mesh
    this.group.add(mesh)
  }

  private createTexture(dataUrl: string, onTextureReady?: () => void): THREE.Texture {
    if (typeof Image !== 'undefined') {
      const img = new Image()
      const tex = new THREE.Texture(img)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.minFilter = THREE.LinearFilter
      tex.magFilter = THREE.LinearFilter
      tex.generateMipmaps = false
      img.onload = () => {
        if (this.texture === tex) {
          tex.needsUpdate = true
          onTextureReady?.()
        }
      }
      img.src = dataUrl
      return tex
    }
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    fallback.needsUpdate = true
    return fallback
  }

  private applyTransform(underlay: FloorplanUnderlay): void {
    if (!this.mesh) return
    const widthCm = Math.max(1, underlay.naturalWidth * underlay.cmPerPixel)
    const heightCm = Math.max(1, underlay.naturalHeight * underlay.cmPerPixel)
    this.mesh.scale.set(widthCm, 1, heightCm)
    this.mesh.position.set(underlay.offsetX, UNDERLAY_Y, underlay.offsetY)
    this.mesh.rotation.y = -degToRad(underlay.rotationDeg)
    this.mesh.material.opacity = Math.max(0.05, Math.min(1, underlay.opacity))
    this.mesh.material.needsUpdate = true
  }

  private disposeMeshAndTexture(): void {
    if (this.mesh) {
      this.group.remove(this.mesh)
      this.mesh.geometry.dispose()
      this.mesh.material.dispose()
      this.mesh = null
    }
    if (this.texture) {
      this.texture.dispose()
      this.texture = null
    }
    this.currentUrl = null
  }

  public clear(): void {
    this.current = null
    this.disposeMeshAndTexture()
    this.group.visible = false
  }

  public dispose(): void {
    this.clear()
  }
}
