import { polygonBounds, quantize } from '@traceroom/core'
import type { FloorplanUnderlay } from '@traceroom/renderer'
import type { SceneDocument } from '@traceroom/schema'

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
      else reject(new Error('读取底图文件失败'))
    }
    reader.onerror = () => reject(new Error('读取底图文件失败'))
    reader.readAsDataURL(file)
  })
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('无法解析图片，请确认文件为有效的 PNG / JPG / WebP'))
    img.src = dataUrl
  })
}

export async function loadUnderlayImageFile(file: File): Promise<LoadedUnderlayImage> {
  if (file.type && !SUPPORTED_TYPES.has(file.type)) {
    throw new Error('仅支持 PNG、JPG 或 WebP 格式的户型底图')
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('底图文件过大（上限 20 MB），请先压缩后上传')
  }
  const rawUrl = await readFileAsDataUrl(file)
  const img = await loadImageElement(rawUrl)
  const srcW = img.naturalWidth || img.width
  const srcH = img.naturalHeight || img.height
  if (srcW < 16 || srcH < 16) {
    throw new Error('图片尺寸过小，无法作为户型底图')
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
    throw new Error('实测长度需在 10–10000 cm 之间')
  }
  if (!Number.isFinite(calibration.pixelDistance) || calibration.pixelDistance < 1) {
    throw new Error('标定两点距离过近，请重新选择底图上的两端点')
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
