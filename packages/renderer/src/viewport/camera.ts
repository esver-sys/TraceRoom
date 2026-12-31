import { type Vec2, degToRad, polygonBounds } from '@traceroom/core'
import type { SceneDocument } from '@traceroom/schema'
import * as THREE from 'three'
import type { ProjectionMode, ViewMode } from './types.js'

const DEFAULT_3D_PITCH_DEG = 38
const MIN_3D_PITCH_DEG = 12
const MAX_3D_PITCH_DEG = 84
const DEFAULT_3D_FOV = 42

export class ViewportCamera {
  private readonly perspCamera = new THREE.PerspectiveCamera(DEFAULT_3D_FOV, 4 / 3, 10, 14000)
  private readonly isoCamera = new THREE.OrthographicCamera(-400, 400, 300, -300, 10, 18000)
  private readonly orthoCamera = new THREE.OrthographicCamera(-400, 400, 300, -300, 100, 4400)
  // Dual-camera spherical orbit & 2D pan/zoom state
  private target = new THREE.Vector3(450, 0, 220)
  private desiredTarget = new THREE.Vector3(450, 0, 220)
  private azimuthDeg = 35
  private desiredAzimuthDeg = 35
  private pitchDeg = DEFAULT_3D_PITCH_DEG
  private desiredPitchDeg = DEFAULT_3D_PITCH_DEG
  private orbitDistance = 1280
  private desiredOrbitDistance = 1280
  private orthoZoom = 0.85
  private desiredOrthoZoom = 0.85
  private readonly orthoFrustumSize = 860

  private viewMode: ViewMode = '3d'
  private projectionMode: ProjectionMode = 'perspective'
  private orbitStartAzimuth = 35
  private orbitStartPitch = DEFAULT_3D_PITCH_DEG
  private readonly panStartTarget = new THREE.Vector3()

  constructor(private readonly resolution: THREE.Vector2) {}

  get mode(): ViewMode {
    return this.viewMode
  }

  get projection(): ProjectionMode {
    return this.projectionMode
  }

  get active(): THREE.Camera {
    if (this.viewMode === '2d') return this.orthoCamera
    return this.projectionMode === 'isometric' ? this.isoCamera : this.perspCamera
  }

  get planCmPerPixel(): number {
    return this.orthoFrustumSize / (this.resolution.y * this.orthoZoom)
  }

  get planOrigin(): Vec2 {
    return {
      x: this.resolution.x / 2 - this.target.x / this.planCmPerPixel,
      y: this.resolution.y / 2 - this.target.z / this.planCmPerPixel,
    }
  }

  focusPlan(points: readonly Vec2[]): void {
    if (!points.length) return
    const { minX, maxX, minY, maxY, width, depth } = polygonBounds(points)
    this.desiredTarget.set((minX + maxX) / 2, 0, (minY + maxY) / 2)
    const aspect = this.resolution.x / this.resolution.y
    const span = Math.max(360, (width + 120) / aspect, depth + 160)
    this.desiredOrthoZoom = this.orthoFrustumSize / span
  }

  resize(width: number, height: number): void {
    const aspect = width / height
    this.perspCamera.aspect = aspect
    this.perspCamera.updateProjectionMatrix()

    for (const cam of [this.orthoCamera, this.isoCamera]) {
      cam.left = (-this.orthoFrustumSize * aspect) / 2
      cam.right = (this.orthoFrustumSize * aspect) / 2
      cam.top = this.orthoFrustumSize / 2
      cam.bottom = -this.orthoFrustumSize / 2
      cam.updateProjectionMatrix()
    }
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode = mode
    // Keep apparent framing scale roughly consistent when switching 2D <-> 3D
    const fovRad = degToRad(DEFAULT_3D_FOV)
    if (mode === '2d') {
      const visibleHeight = 2 * this.desiredOrbitDistance * Math.tan(fovRad / 2)
      this.desiredOrthoZoom = Math.max(
        0.35,
        Math.min(3.2, this.orthoFrustumSize / Math.max(200, visibleHeight)),
      )
      this.orthoZoom = this.desiredOrthoZoom
    } else {
      const visibleHeight = this.orthoFrustumSize / Math.max(0.35, this.desiredOrthoZoom)
      this.desiredOrbitDistance = Math.max(
        320,
        Math.min(3600, visibleHeight / (2 * Math.tan(fovRad / 2))),
      )
      this.orbitDistance = this.desiredOrbitDistance
    }
  }

  setProjectionMode(mode: ProjectionMode): void {
    this.projectionMode = mode
  }

  public rotateQuarter(deltaSteps: 1 | -1): void {
    if (this.viewMode === '2d') {
      this.desiredAzimuthDeg += deltaSteps * 90
    } else {
      const snapped = Math.round((this.desiredAzimuthDeg - 35) / 90) * 90 + 35
      this.desiredAzimuthDeg = snapped + deltaSteps * 90
    }
  }

  public fitToScene(doc: SceneDocument | null): void {
    if (!doc || doc.floorplan.corners.length === 0) return
    const bounds = polygonBounds(doc.floorplan.corners)
    const cx = (bounds.minX + bounds.maxX) / 2
    const cy = (bounds.minY + bounds.maxY) / 2
    this.desiredTarget.set(cx, 0, cy)

    const span = Math.max(bounds.width, bounds.depth, 400)
    this.desiredOrthoZoom = Math.max(0.45, Math.min(1.6, 620 / span))
    this.desiredOrbitDistance = Math.max(520, Math.min(2800, span * 1.48))
    this.desiredPitchDeg = DEFAULT_3D_PITCH_DEG
  }

  public zoomBy(factor: number): void {
    if (this.viewMode === '2d') {
      this.desiredOrthoZoom = Math.max(0.35, Math.min(3.5, this.desiredOrthoZoom * factor))
    } else {
      this.desiredOrbitDistance = Math.max(240, Math.min(4200, this.desiredOrbitDistance / factor))
    }
  }

  startOrbit(): void {
    this.orbitStartAzimuth = this.desiredAzimuthDeg
    this.orbitStartPitch = this.desiredPitchDeg
  }

  orbit(dx: number, dy: number): void {
    this.desiredAzimuthDeg = this.orbitStartAzimuth - dx * 0.42
    this.desiredPitchDeg = Math.max(
      MIN_3D_PITCH_DEG,
      Math.min(MAX_3D_PITCH_DEG, this.orbitStartPitch + dy * 0.34),
    )
  }

  startPan(): void {
    this.panStartTarget.copy(this.desiredTarget)
  }

  pan(dx: number, dy: number): void {
    const worldPerPx =
      this.viewMode === '2d'
        ? this.planCmPerPixel
        : (2 * this.orbitDistance * Math.tan(degToRad(DEFAULT_3D_FOV) / 2)) / this.resolution.y

    const cam = this.active
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)
    right.y = 0
    right.normalize()
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    forward.y = 0
    if (forward.lengthSq() < 1e-4) {
      forward.set(0, 0, -1)
    } else {
      forward.normalize()
    }

    this.desiredTarget
      .copy(this.panStartTarget)
      .addScaledVector(right, -dx * worldPerPx)
      .addScaledVector(forward, dy * worldPerPx * 1.15)
  }

  // Continue interpolating below the notification threshold to preserve the final framing.
  update(force = false): boolean {
    const lerp = force ? 1 : 0.18
    const changed =
      force ||
      Math.abs(this.azimuthDeg - this.desiredAzimuthDeg) > 0.04 ||
      Math.abs(this.pitchDeg - this.desiredPitchDeg) > 0.04 ||
      Math.abs(this.orbitDistance - this.desiredOrbitDistance) > 0.2 ||
      Math.abs(this.orthoZoom - this.desiredOrthoZoom) > 0.001 ||
      this.target.distanceToSquared(this.desiredTarget) > 0.05

    this.azimuthDeg += (this.desiredAzimuthDeg - this.azimuthDeg) * lerp
    this.pitchDeg += (this.desiredPitchDeg - this.pitchDeg) * lerp
    this.orbitDistance += (this.desiredOrbitDistance - this.orbitDistance) * lerp
    this.orthoZoom += (this.desiredOrthoZoom - this.orthoZoom) * lerp
    this.target.lerp(this.desiredTarget, lerp)

    // Update 3D Perspective Camera (free spherical orbit around floor target)
    const azRad = degToRad(this.azimuthDeg)
    const pitchRad = degToRad(this.pitchDeg)
    const dirX = Math.sin(azRad) * Math.cos(pitchRad)
    const dirY = Math.sin(pitchRad)
    const dirZ = Math.cos(azRad) * Math.cos(pitchRad)
    const px = this.target.x + dirX * this.orbitDistance
    const py = dirY * this.orbitDistance
    const pz = this.target.z + dirZ * this.orbitDistance
    this.perspCamera.position.set(px, py, pz)
    this.perspCamera.lookAt(this.target.x, 40, this.target.z)

    // Update 2.5D Orthographic Isometric Camera along the same spherical orbit direction
    const isoPullback = Math.max(3200, this.orbitDistance * 2)
    this.isoCamera.position.set(
      this.target.x + dirX * isoPullback,
      40 + dirY * isoPullback,
      this.target.z + dirZ * isoPullback,
    )
    this.isoCamera.lookAt(this.target.x, 40, this.target.z)
    const visibleHeight = 2 * this.orbitDistance * Math.tan(degToRad(DEFAULT_3D_FOV) / 2)
    this.isoCamera.zoom = this.orthoFrustumSize / Math.max(120, visibleHeight)
    this.isoCamera.updateProjectionMatrix()

    // Update 2D Orthographic Top-Down Blueprint Camera (clean north-up)
    this.orthoCamera.position.set(this.target.x, 1800, this.target.z + 0.01)
    this.orthoCamera.lookAt(this.target.x, 0, this.target.z)
    this.orthoCamera.zoom = this.orthoZoom
    this.orthoCamera.updateProjectionMatrix()
    return changed
  }
}
