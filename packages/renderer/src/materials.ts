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

/**
 * Creates a crisp screen-space width LineSegments2 mesh (works reliably on Windows/ANGLE WebGL).
 */
export function createWideEdges(
  sourceGeometry: THREE.BufferGeometry,
  color: string,
  linewidth: number,
  resolution: THREE.Vector2,
  dashed = false,
): LineSegments2 {
  const edges = new THREE.EdgesGeometry(sourceGeometry, 24)
  const positions = edges.attributes.position
  const lineGeom = new LineSegmentsGeometry()
  if (positions) {
    lineGeom.setPositions(positions.array as Float32Array)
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
): LineSegments2 {
  const lineGeom = new LineSegmentsGeometry()
  lineGeom.setPositions(flatPositions)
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
