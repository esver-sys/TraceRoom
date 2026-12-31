import { polygonBounds, quantize } from '@traceroom/core'
import type { FloorplanUnderlay } from '@traceroom/renderer'
import type { SceneDocument } from '@traceroom/schema'
import { i18n } from '../../i18n/index.js'

const SUPPORTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const MAX_UNDERLAY_EDGE_PX = 2400
const MAX_FILE_BYTES = 20 * 1024 * 1024

export interface LoadedUnderlayImage {
  imageDataUrl: string
  naturalWidth: number
  naturalHeight: number
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error(i18n.t('underlayImage.read')))
    }
    reader.onerror = () => reject(new Error(i18n.t('underlayImage.read')))
    reader.readAsDataURL(file)
  })
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(i18n.t('underlayImage.decode')))
    img.src = dataUrl
  })
}

export async function loadUnderlayImageFile(file: File): Promise<LoadedUnderlayImage> {
  if (file.type && !SUPPORTED_TYPES.has(file.type)) {
    throw new Error(i18n.t('underlayImage.format'))
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(i18n.t('underlayImage.large'))
  }
  const rawUrl = await readFileAsDataUrl(file)
  const img = await loadImageElement(rawUrl)
  const srcW = img.naturalWidth || img.width
  const srcH = img.naturalHeight || img.height
  if (srcW < 16 || srcH < 16) {
    throw new Error(i18n.t('underlayImage.small'))
  }

  const maxEdge = Math.max(srcW, srcH)
  if (maxEdge <= MAX_UNDERLAY_EDGE_PX) {
    return { imageDataUrl: rawUrl, naturalWidth: srcW, naturalHeight: srcH }
  }

  const ratio = MAX_UNDERLAY_EDGE_PX / maxEdge
  const width = Math.max(16, Math.round(srcW * ratio))
  const height = Math.max(16, Math.round(srcH * ratio))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return { imageDataUrl: rawUrl, naturalWidth: srcW, naturalHeight: srcH }
  }
  ctx.drawImage(img, 0, 0, width, height)
  const mime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
  const imageDataUrl = canvas.toDataURL(mime, 0.9)
  return { imageDataUrl, naturalWidth: width, naturalHeight: height }
}

export function createInitialUnderlay(
  img: LoadedUnderlayImage,
  doc: SceneDocument,
): FloorplanUnderlay {
  const hasCorners = doc.floorplan.corners.length > 0
  const bounds = hasCorners
    ? polygonBounds(doc.floorplan.corners)
    : { minX: 0, minY: 0, maxX: 600, maxY: 450, width: 600, depth: 450 }
  const targetWidthCm = Math.max(700, Math.min(1400, bounds.width > 50 ? bounds.width * 1.15 : 900))
  const cmPerPixel = Number((targetWidthCm / img.naturalWidth).toFixed(6))
  return {
    imageDataUrl: img.imageDataUrl,
    naturalWidth: img.naturalWidth,
    naturalHeight: img.naturalHeight,
    cmPerPixel,
    offsetX: quantize(bounds.minX + bounds.width / 2, 0.1),
    offsetY: quantize(bounds.minY + bounds.depth / 2, 0.1),
    rotationDeg: 0,
    opacity: 0.45,
    visible: true,
    locked: false,
    showIn3D: false,
  }
}

export function applyUnderlayScaleCalibration(
  underlay: FloorplanUnderlay,
  calibration: {
    start: { x: number; y: number }
    end: { x: number; y: number }
    pixelDistance: number
  },
  realDistanceCm: number,
): FloorplanUnderlay {
  if (!Number.isFinite(realDistanceCm) || realDistanceCm < 10 || realDistanceCm > 10000) {
    throw new Error(i18n.t('underlayImage.range'))
  }
  if (!Number.isFinite(calibration.pixelDistance) || calibration.pixelDistance < 1) {
    throw new Error(i18n.t('underlayImage.points'))
  }
  const nextCmPerPixel = realDistanceCm / calibration.pixelDistance
  const scale = nextCmPerPixel / underlay.cmPerPixel
  const midX = (calibration.start.x + calibration.end.x) / 2
  const midY = (calibration.start.y + calibration.end.y) / 2
  return {
    ...underlay,
    cmPerPixel: Number(nextCmPerPixel.toFixed(6)),
    offsetX: quantize(midX + (underlay.offsetX - midX) * scale, 0.1),
    offsetY: quantize(midY + (underlay.offsetY - midY) * scale, 0.1),
    locked: true,
  }
}
