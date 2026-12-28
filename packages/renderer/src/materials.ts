import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'

const FLAT_THREE_TONE_VERTEX = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vViewNormal;
  varying float vLocalZ;
  void main() {
    vLocalZ = normal.z;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FLAT_THREE_TONE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uBackColor;
  varying float vLocalZ;
  uniform float uOpacity;
  varying vec3 vWorldNormal;
  varying vec3 vViewNormal;

  void main() {
    float shade;
    if (vWorldNormal.y > 0.55) {
      shade = 1.0;
    } else if (vWorldNormal.y < -0.55) {
      shade = 0.84;
    } else {
      // Smooth camera-relative left/right architectural shading — zero flicker or shadow flipping on rotation
      float sideFactor = smoothstep(-0.18, 0.18, -vViewNormal.x);
      shade = mix(0.87, 0.95, sideFactor);
    }
    vec3 color = vLocalZ < -0.99 ? uBackColor : uColor;
    gl_FragColor = vec4(color * shade, uOpacity);
  }
`

/**
 * Architectural three-face luminance flat shading material:
 * - Strictly FrontSide on solid meshes (eliminates backface dark shadow bleeding & Z-fighting)
 * - Opaque by default (depthWrite=true, never enters Three.js transparent sorting queue)
 * - Camera-relative smooth left/right tone gradient (no shadow artifacts during 2.5D movement/rotation)
 */
export function createThreeToneMaterial(
  hexColor: string,
  opacity = 1,
  doubleSided = false,
  backColor = hexColor,
): THREE.ShaderMaterial {
  const isTransparent = opacity < 0.999
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uBackColor: { value: new THREE.Color(backColor) },
      uOpacity: { value: opacity },
    },
    vertexShader: FLAT_THREE_TONE_VERTEX,
    fragmentShader: FLAT_THREE_TONE_FRAGMENT,
    transparent: isTransparent,
    depthWrite: !isTransparent,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  })
}

function hashSketchy3D(seed: number, step: number, channel: number): number {
  const x = Math.sin(seed * 12.9898 + step * 78.233 + channel * 37.719) * 43758.5453
  return (x - Math.floor(x)) * 2 - 1
}

/**
 * Subdivides 3D line segments `[x1,y1,z1, x2,y2,z2, ...]` and applies subtle,
 * endpoint-canonical deterministic perpendicular pen jitter so sketchy lines
 * never flicker between frames and always keep corner joints tightly closed.
 */
export function sketchifyLineSegments(flatPositions: ArrayLike<number>): number[] {
  const out: number[] = []
  for (let idx = 0; idx + 5 < flatPositions.length; idx += 6) {
    const x1 = flatPositions[idx] ?? 0
    const y1 = flatPositions[idx + 1] ?? 0
    const z1 = flatPositions[idx + 2] ?? 0
    const x2 = flatPositions[idx + 3] ?? 0
    const y2 = flatPositions[idx + 4] ?? 0
    const z2 = flatPositions[idx + 5] ?? 0
    const dx = x2 - x1
    const dy = y2 - y1
    const dz = z2 - z1
    const len = Math.hypot(dx, dy, dz)

    if (len < 8) {
      out.push(x1, y1, z1, x2, y2, z2)
      continue
    }

    // Order endpoints canonically so A->B and B->A hash identically.
    const swap =
      x1 > x2 + 1e-4 ||
      (Math.abs(x1 - x2) <= 1e-4 &&
        (y1 > y2 + 1e-4 || (Math.abs(y1 - y2) <= 1e-4 && z1 > z2 + 1e-4)))
    const ax = swap ? x2 : x1
    const ay = swap ? y2 : y1
    const az = swap ? z2 : z1
    const bx = swap ? x1 : x2
    const by = swap ? y1 : y2
    const bz = swap ? z1 : z2

    const sdx = bx - ax
    const sdy = by - ay
    const sdz = bz - az
    const tx = sdx / len
    const ty = sdy / len
    const tz = sdz / len

    // Build deterministic orthonormal basis (u, v) perpendicular to segment direction.
    const refX = Math.abs(ty) < 0.9 ? 0 : 1
    const refY = Math.abs(ty) < 0.9 ? 1 : 0
    const refZ = 0
    let ux = ty * refZ - tz * refY
    let uy = tz * refX - tx * refZ
    let uz = tx * refY - ty * refX
    const uLen = Math.hypot(ux, uy, uz) || 1
    ux /= uLen
    uy /= uLen
    uz /= uLen
    const vx = ty * uz - tz * uy
    const vy = tz * ux - tx * uz
    const vz = tx * uy - ty * ux

    const seed =
      Math.round(ax * 10) * 0.31 +
      Math.round(ay * 10) * 0.59 +
      Math.round(az * 10) * 0.83 +
      Math.round(bx * 10) * 1.17 +
      Math.round(by * 10) * 1.49 +
      Math.round(bz * 10) * 1.93
    const steps = Math.min(16, Math.max(2, Math.round(len / 28)))
    const amp = Math.min(1.25, len * 0.012)

    let px = ax
    let py = ay
    let pz = az
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      let nx = ax + sdx * t
      let ny = ay + sdy * t
      let nz = az + sdz * t
      if (i < steps) {
        const env = Math.sin(Math.PI * t) * amp
        const ju = hashSketchy3D(seed, i, 1) * env
        const jv = hashSketchy3D(seed, i, 2) * env * 0.45
        nx += ux * ju + vx * jv
        ny += uy * ju + vy * jv
        nz += uz * ju + vz * jv
      }
      out.push(px, py, pz, nx, ny, nz)
      px = nx
      py = ny
      pz = nz
    }
  }
  return out
}

/**
 * Creates a crisp screen-space width LineSegments2 mesh (works reliably on Windows/ANGLE WebGL).
 */
export function createWideEdges(
  sourceGeometry: THREE.BufferGeometry,
  color: string,
  linewidth: number,
  resolution: THREE.Vector2,
  dashed = false,
  sketchy = false,
): LineSegments2 {
  const edges = new THREE.EdgesGeometry(sourceGeometry, 24)
  const positions = edges.attributes.position
  const lineGeom = new LineSegmentsGeometry()
  if (positions) {
    const raw = positions.array as Float32Array
    lineGeom.setPositions(sketchy ? sketchifyLineSegments(raw) : raw)
  }
  edges.dispose()

  const lineMat = new LineMaterial({
    color: new THREE.Color(color).getHex(),
    linewidth,
    resolution: resolution.clone(),
    dashed,
    dashSize: dashed ? 10 : 1,
    gapSize: dashed ? 6 : 1,
    transparent: dashed,
    opacity: dashed ? 0.9 : 1,
  })
  const seg = new LineSegments2(lineGeom, lineMat)
  if (dashed) seg.computeLineDistances()
  return seg
}

export function createWideLineFromSegments(
  flatPositions: number[],
  color: string,
  linewidth: number,
  resolution: THREE.Vector2,
  dashed = false,
  opacity = 1,
  sketchy = false,
): LineSegments2 {
  const lineGeom = new LineSegmentsGeometry()
  lineGeom.setPositions(sketchy ? sketchifyLineSegments(flatPositions) : flatPositions)
  const isTransparent = opacity < 0.999 || dashed
  const lineMat = new LineMaterial({
    color: new THREE.Color(color).getHex(),
    linewidth,
    resolution: resolution.clone(),
    dashed,
    dashSize: dashed ? 12 : 1,
    gapSize: dashed ? 8 : 1,
    transparent: isTransparent,
    depthWrite: !isTransparent,
    opacity,
  })
  const seg = new LineSegments2(lineGeom, lineMat)
  if (dashed) seg.computeLineDistances()
  return seg
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.geometry) {
      mesh.geometry.dispose()
    }
    const mat = mesh.material
    if (Array.isArray(mat)) {
      for (const m of mat) m.dispose()
    } else if (mat) {
      mat.dispose()
    }
  })
}
