import { FaceLandmarker, FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision'

/** FilesetResolver.forVisionTasks 的返回值类型（该类型未直接导出） */
type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>

import { resolveMediapipeAssetUrls } from '../mediapipeAssetUrls'

let wasmDir = ''
let segmentModelUrl = ''
let faceModelUrl = ''
let hairModelUrl = ''

async function ensureAssetPaths(): Promise<void> {
  if (wasmDir) return
  const urls = await resolveMediapipeAssetUrls()
  wasmDir = urls.wasmDir
  segmentModelUrl = urls.segmentModel
  faceModelUrl = urls.faceModel
  hairModelUrl = urls.hairModel
}
/**
 * 头发补边开关（实测结论：在散乱发丝素材上提升不明显，默认关闭）。
 * 原因：瓶颈不是 alpha 覆盖，而是发丝像素本身混入了背景颜色——
 * 256² 的蒙版把 1~2px 的发丝抹掉后，任何 alpha 技巧都救不回颜色。
 * 留作开关，换成长直发/纯色背景素材时可以再评估。
 */
export const ENABLE_HAIR_REFINE = false

/** MediaPipe FaceMesh 人脸轮廓点位（用于生成美颜作用区域） */
const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152,
  148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109
]

export interface FaceOval {
  /** 椭圆中心（图像坐标 0..1，y 向下） */
  cx: number
  cy: number
  /** 椭圆半径（占画面比例） */
  rx: number
  ry: number
  /** 是否稳定检测到人脸 0..1 */
  weight: number
  /** 轮廓点，用于绘制作用区域遮罩 */
  points: { x: number; y: number }[]
}

/** 眉毛/眼睛/嘴等部位几何量，塑形与妆容都要用 */
export const EMPTY_METRICS: FaceMetrics = {
  valid: false,
  leftEye: { x: 0.5, y: 0.5, r: 0.03 },
  rightEye: { x: 0.5, y: 0.5, r: 0.03 },
  leftIris: { x: 0.5, y: 0.5 },
  rightIris: { x: 0.5, y: 0.5 },
  mouth: { x: 0.5, y: 0.5, halfW: 0.05, halfH: 0.02 },
  mouthLeft: { x: 0.45, y: 0.5 },
  mouthRight: { x: 0.55, y: 0.5 },
  nose: { x: 0.5, y: 0.5, halfW: 0.04, bridgeTop: { x: 0.5, y: 0.4 } },
  chin: { x: 0.5, y: 0.6 },
  forehead: { x: 0.5, y: 0.3 },
  cheekLeft: { x: 0.42, y: 0.45 },
  cheekRight: { x: 0.58, y: 0.45 },
  browLeft: { x: 0.44, y: 0.38 },
  browRight: { x: 0.56, y: 0.38 },
  lipTop: { x: 0.5, y: 0.48 },
  lipBottom: { x: 0.5, y: 0.52 }
}

export type VisionStatus = 'idle' | 'loading' | 'ready' | 'error'

/**
 * 媒体管线里的人体分割 + 人脸关键点封装。
 *
 * 两类推理都跑在 MediaPipe 的 Wasm GPU delegate 上：
 * - ImageSegmenter（selfie_segmenter）：输出 256×256 的人物置信度蒙版
 * - FaceLandmarker：输出 478 个归一化关键点，用来定位人脸椭圆与下颌
 *
 * 推理按时间片节流（分割 ~30fps、关键点 ~10fps），并做帧间平滑，
 * 避免逐帧全跑把渲染帧率拖垮。
 */
export class VisionRunner {
  private fileset: VisionFileset | null = null
  private segmenter: ImageSegmenter | null = null
  private hairSegmenter: ImageSegmenter | null = null
  private landmarker: FaceLandmarker | null = null

  /** 分割蒙版（0..255），供管线上传纹理 */
  maskBytes: Uint8Array | null = null
  maskWidth = 0
  maskHeight = 0
  /** 每次拿到新蒙版自增，管线据此决定是否重新上传 */
  maskSerial = 0

  /**
   * ROI 精修蒙版：粗分割只用来框出人物，再把这个人像区域单独送进同一个人物
   * 分割模型跑第二次。256×256 的蒙版覆盖的范围从"整帧"缩小到"人像框"，
   * 等效分辨率提升约 4~6 倍，边缘细节明显更细。
   */
  refineBytes: Uint8Array | null = null
  refineWidth = 0
  refineHeight = 0
  refineSerial = 0
  /** 头发蒙版（与 refine 同尺寸，用于补发丝） */
  hairBytes: Uint8Array | null = null
  hairSerial = 0
  private hairFloat: Float32Array | null = null
  private hairLogged = false
  /** 精修蒙版当前是否有效（人物离开画面后要立刻失效，避免残留轮廓） */
  refineValid = false
  /** 人像裁剪框（图像坐标 0..1） */
  cropRect = { x: 0.15, y: 0.05, w: 0.7, h: 0.7 }
  private readonly cropCanvas: HTMLCanvasElement
  private readonly cropContext: CanvasRenderingContext2D
  private cropSmooth: { cx: number; cy: number; side: number } | null = null

  /** 人脸椭圆（已做时间平滑） */
  face: FaceOval = { cx: 0.5, cy: 0.5, rx: 0.2, ry: 0.25, weight: 0, points: [] }

  /** 部位几何量（帧间平滑后） */
  metrics: FaceMetrics = { ...EMPTY_METRICS }

  status: VisionStatus = 'idle'
  error = ''
  /** 最近一次分割/关键点推理耗时（毫秒），用于界面自诊断 */
  segmentMs = 0
  refineMs = 0
  landmarkMs = 0

  private maskFloat: Float32Array | null = null
  private refineFloat: Float32Array | null = null
  private lastSegmentAt = 0
  private lastLandmarkAt = 0
  private lastRefineAt = 0
  private lastTimestamp = 0

  constructor() {
    this.cropCanvas = document.createElement('canvas')
    this.cropCanvas.width = 256
    this.cropCanvas.height = 256
    this.cropContext = this.cropCanvas.getContext('2d', { willReadFrequently: false })!
  }

  async init(): Promise<void> {
    if (this.status === 'ready' || this.status === 'loading') return
    this.status = 'loading'
    try {
      await ensureAssetPaths()
      this.fileset = await FilesetResolver.forVisionTasks(wasmDir)
      const [segmentModel, faceModel] = await Promise.all([
        fetchBytes(segmentModelUrl),
        fetchBytes(faceModelUrl)
      ])

      this.segmenter = await createSegmenter(this.fileset, segmentModel)
      if (ENABLE_HAIR_REFINE) {
        this.hairSegmenter = await createSegmenter(this.fileset, await fetchBytes(hairModelUrl))
      }
      this.landmarker = await createLandmarker(this.fileset, faceModel)

      this.status = 'ready'
      this.error = ''
    } catch (err) {
      this.status = 'error'
      this.error = err instanceof Error ? err.message : String(err)
      console.error('[VisionRunner] 初始化失败', err)
    }
  }

  /** 每帧调用；内部自行节流。needSegmentation=false 时只跑关键点，省掉分割的算力 */
  process(video: HTMLVideoElement, timestamp: number, needSegmentation = true): void {
    if (this.status !== 'ready') return
    if (video.readyState < 2 || video.videoWidth === 0) return

    // MediaPipe 要求时间戳严格递增
    const ts = Math.max(timestamp | 0, this.lastTimestamp + 1)
    this.lastTimestamp = ts

    if (needSegmentation) {
      if (ts - this.lastSegmentAt >= 50) {
        this.lastSegmentAt = ts
        this.runSegment(video, ts)
      }
      // ROI 精修：拿到粗蒙版之后立刻跑一次，之后按 33ms 节流
      if (this.maskFloat && ts - this.lastRefineAt >= 33) {
        this.lastRefineAt = ts
        this.runRefine(video, ts + 1)
      }
    }
    if (ts - this.lastLandmarkAt >= 90) {
      this.lastLandmarkAt = ts
      this.runLandmark(video, ts + 2)
    }
  }

  private runSegment(video: HTMLVideoElement, ts: number): void {
    if (!this.segmenter) return
    const started = performance.now()
    try {
      const result = this.segmenter.segmentForVideo(video, ts)
      const mask = result.confidenceMasks?.[0]
      if (mask) {
        const data = mask.getAsFloat32Array()
        const width = mask.width
        const height = mask.height
        if (!this.maskFloat || this.maskWidth !== width || this.maskHeight !== height) {
          this.maskWidth = width
          this.maskHeight = height
          this.maskFloat = new Float32Array(data.length)
          this.maskBytes = new Uint8Array(data.length)
          this.maskFloat.set(data)
        } else {
          // 帧间 EMA：边缘更稳，减少面部轮廓的呼吸性抖动
          const smooth = this.maskFloat
          for (let i = 0; i < data.length; i++) {
            smooth[i] += (data[i] - smooth[i]) * 0.45
          }
        }
        const bytes = this.maskBytes!
        for (let i = 0; i < this.maskFloat.length; i++) {
          const value = this.maskFloat[i]
          bytes[i] = value <= 0 ? 0 : value >= 1 ? 255 : (value * 255) | 0
        }
        this.maskSerial++
        // 首帧粗蒙版一到就跑精修，减少「糊边 → 细边」的可见跳变
        if (!this.refineValid) {
          this.runRefine(video, ts + 1)
        }
      }
      releaseSegmentResult(result)
      this.segmentMs = performance.now() - started
    } catch (err) {
      console.warn('[VisionRunner] 分割失败', err)
    }
  }

  /**
   * ROI 精修：用粗蒙版框出人物，把人像区域放大到 256×256 再推理一次。
   * 蒙版覆盖范围从整帧缩小到人像框，等效分辨率提升约 4~6 倍。
   */
  private runRefine(video: HTMLVideoElement, ts: number): void {
    if (!this.segmenter || !this.maskFloat) return
    const bounds = this.personBounds()
    if (!bounds) {
      // 画面里已经没有人物：让上层回退到粗蒙版，别把上一帧的轮廓留在画面上
      this.refineValid = false
      return
    }

    // 方形裁剪框 + 时间平滑，避免框体抖动导致边缘呼吸
    const side = Math.min(1, Math.max(bounds.w, bounds.h) * 1.38)
    const cx = bounds.x + bounds.w / 2
    const cy = bounds.y + bounds.h / 2
    if (!this.cropSmooth) {
      this.cropSmooth = { cx, cy, side }
    } else {
      const alpha = 0.2
      this.cropSmooth.cx += (cx - this.cropSmooth.cx) * alpha
      this.cropSmooth.cy += (cy - this.cropSmooth.cy) * alpha
      this.cropSmooth.side += (side - this.cropSmooth.side) * alpha
    }
    const cropSide = Math.min(1, Math.max(0.2, this.cropSmooth.side))
    const x = Math.min(Math.max(this.cropSmooth.cx - cropSide / 2, 0), 1 - cropSide)
    const y = Math.min(Math.max(this.cropSmooth.cy - cropSide / 2, 0), 1 - cropSide)
    this.cropRect = { x, y, w: cropSide, h: cropSide }

    const vw = video.videoWidth
    const vh = video.videoHeight
    if (!vw || !vh) return
    try {
      this.cropContext.drawImage(
        video,
        x * vw,
        y * vh,
        cropSide * vw,
        cropSide * vh,
        0,
        0,
        256,
        256
      )
    } catch {
      return
    }

    const started = performance.now()
    try {
      const result = this.segmenter.segmentForVideo(this.cropCanvas, ts)
      const mask = result.confidenceMasks?.[0]
      if (mask) {
        const data = mask.getAsFloat32Array()
        if (!this.refineFloat || this.refineWidth !== mask.width || this.refineHeight !== mask.height) {
          this.refineWidth = mask.width
          this.refineHeight = mask.height
          this.refineFloat = new Float32Array(data.length)
          this.refineBytes = new Uint8Array(data.length)
          this.refineFloat.set(data)
        } else {
          const smooth = this.refineFloat
          for (let i = 0; i < data.length; i++) {
            smooth[i] += (data[i] - smooth[i]) * 0.5
          }
        }
        const bytes = this.refineBytes!
        for (let i = 0; i < this.refineFloat.length; i++) {
          const value = this.refineFloat[i]
          bytes[i] = value <= 0 ? 0 : value >= 1 ? 255 : (value * 255) | 0
        }
        this.refineSerial++
        this.refineValid = true
      }
      releaseSegmentResult(result)
      this.runHair(this.cropCanvas, ts + 1)
      this.refineMs = performance.now() - started
    } catch (err) {
      console.warn('[VisionRunner] ROI 精修失败', err)
    }
  }

  /**
   * 头发分割：专门补发丝。和人物分割跑在同一张裁剪图上，
   * 取两者的最大值即可把碎发/发梢补回来。
   */
  private runHair(source: HTMLCanvasElement, ts: number): void {
    if (!ENABLE_HAIR_REFINE || !this.hairSegmenter) return
    try {
      const result = this.hairSegmenter.segmentForVideo(source, ts)
      // hair_segmenter 输出多个类别通道（0=背景 1=头发），取最后一个才是头发
      const masks = result.confidenceMasks ?? []
      const mask = masks.length ? masks[masks.length - 1] : undefined
      if (!this.hairLogged) {
        this.hairLogged = true
        const sample = mask ? mask.getAsFloat32Array() : null
        let sum = 0
        let max = 0
        if (sample) {
          for (let i = 0; i < sample.length; i += 17) {
            sum += sample[i]
            if (sample[i] > max) max = sample[i]
          }
        }
        console.warn(
          '[hair] masks=' + masks.length +
          ' size=' + (mask ? mask.width + 'x' + mask.height : 'none') +
          ' mean=' + (sample ? (sum / Math.ceil(sample.length / 17)).toFixed(3) : '-') +
          ' max=' + max.toFixed(3)
        )
      }
      if (mask) {
        const data = mask.getAsFloat32Array()
        if (!this.hairFloat || this.hairFloat.length !== data.length) {
          this.hairFloat = new Float32Array(data.length)
          this.hairBytes = new Uint8Array(data.length)
          this.hairFloat.set(data)
        } else {
          const smooth = this.hairFloat
          for (let i = 0; i < data.length; i++) smooth[i] += (data[i] - smooth[i]) * 0.5
        }
        const bytes = this.hairBytes!
        for (let i = 0; i < this.hairFloat.length; i++) {
          const value = this.hairFloat[i]
          bytes[i] = value <= 0 ? 0 : value >= 1 ? 255 : (value * 255) | 0
        }
        this.hairSerial++
      }
      releaseSegmentResult(result)
    } catch (err) {
      console.warn('[VisionRunner] 头发分割失败', err)
    }
  }

  /** 粗蒙版里人物的包围盒（图像坐标 0..1） */
  private personBounds(): { x: number; y: number; w: number; h: number } | null {
    const mask = this.maskFloat
    const width = this.maskWidth
    const height = this.maskHeight
    if (!mask || !width || !height) return null

    let minX = width
    let minY = height
    let maxX = -1
    let maxY = -1
    let count = 0
    for (let y = 0; y < height; y++) {
      const row = y * width
      for (let x = 0; x < width; x++) {
        if (mask[row + x] > 0.5) {
          count++
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    // 人物太小当作误检，不做精修
    if (count < width * height * 0.02 || maxX <= minX || maxY <= minY) return null
    let x = minX / width
    let y = minY / height
    let w = (maxX - minX + 1) / width
    let h = (maxY - minY + 1) / height
    const pad = Math.max(w, h) * 0.16
    const padTop = pad * 1.4
    x = Math.max(0, x - pad)
    y = Math.max(0, y - padTop)
    w = Math.min(1 - x, w + pad * 2)
    h = Math.min(1 - y, h + pad + padTop)
    return { x, y, w, h }
  }

  private runLandmark(video: HTMLVideoElement, ts: number): void {
    if (!this.landmarker) return
    const started = performance.now()
    try {
      const result = this.landmarker.detectForVideo(video, ts)
      const landmarks = result.faceLandmarks?.[0]
      if (landmarks && landmarks.length) {
        const points = FACE_OVAL_INDICES.map((index) => ({
          x: landmarks[index]?.x ?? 0,
          y: landmarks[index]?.y ?? 0
        }))
        let minX = 1
        let minY = 1
        let maxX = 0
        let maxY = 0
        for (const point of points) {
          minX = Math.min(minX, point.x)
          minY = Math.min(minY, point.y)
          maxX = Math.max(maxX, point.x)
          maxY = Math.max(maxY, point.y)
        }
        const width = maxX - minX
        const height = maxY - minY
        // 太小的检测框多半是误检，直接忽略
        if (width > 0.03 && height > 0.03) {
          const nextMetrics = computeMetrics(landmarks)
          // 与上一帧做 EMA，避免滑杆式形变抖动
          smoothMetrics(this.metrics, nextMetrics, this.metrics.valid ? 0.45 : 1)
          this.metrics.valid = true
          const target = {
            cx: (minX + maxX) / 2,
            cy: (minY + maxY) / 2,
            rx: Math.max(width / 2, 0.02) * 1.04,
            ry: Math.max(height / 2, 0.02) * 1.04,
            points
          }
          const alpha = this.face.weight > 0.2 ? 0.35 : 1
          this.face.cx += (target.cx - this.face.cx) * alpha
          this.face.cy += (target.cy - this.face.cy) * alpha
          this.face.rx += (target.rx - this.face.rx) * alpha
          this.face.ry += (target.ry - this.face.ry) * alpha
          this.face.points = target.points
          this.face.weight = Math.min(1, this.face.weight + 0.35)
        } else {
          this.face.weight *= 0.85
        }
      } else {
        this.face.weight *= 0.85
      }
      this.landmarkMs = performance.now() - started
    } catch (err) {
      console.warn('[VisionRunner] 关键点检测失败', err)
    }
  }

  dispose(): void {
    try {
      this.segmenter?.close()
      this.landmarker?.close()
    } catch {
      /* 忽略重复释放 */
    }
    this.segmenter = null
    this.landmarker = null
    this.status = 'idle'
  }
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`模型加载失败(${response.status}): ${url}`)
  return new Uint8Array(await response.arrayBuffer())
}

async function createSegmenter(
  fileset: VisionFileset,
  model: Uint8Array
): Promise<ImageSegmenter> {
  const options = {
    baseOptions: { modelAssetBuffer: model, delegate: 'GPU' as const },
    runningMode: 'VIDEO' as const,
    outputCategoryMask: false,
    outputConfidenceMasks: true
  }
  try {
    return await ImageSegmenter.createFromOptions(fileset, options)
  } catch {
    // 部分显卡/驱动不支持 GPU delegate，退回 CPU 保证功能可用
    return await ImageSegmenter.createFromOptions(fileset, {
      ...options,
      baseOptions: { modelAssetBuffer: model, delegate: 'CPU' as const }
    })
  }
}

async function createLandmarker(
  fileset: VisionFileset,
  model: Uint8Array
): Promise<FaceLandmarker> {
  const options = {
    baseOptions: { modelAssetBuffer: model, delegate: 'GPU' as const },
    runningMode: 'VIDEO' as const,
    numFaces: 1,
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrixes: false
  }
  try {
    return await FaceLandmarker.createFromOptions(fileset, options)
  } catch {
    return await FaceLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { modelAssetBuffer: model, delegate: 'CPU' as const }
    })
  }
}

let sharedRunner: VisionRunner | null = null

/**
 * 全局共享的推理实例。
 * 模型与 wasm 编译成本高（十几 MB），页面在「镜头/设置」之间来回切换时不重复加载。
 */
export function getSharedVision(): VisionRunner {
  if (!sharedRunner) sharedRunner = new VisionRunner()
  return sharedRunner
}

/**
 * 释放分割结果持有的 GPU 资源。
 * MPMask 不 close 会每帧泄漏一张纹理，几十秒内就能把进程拖垮。
 */
function releaseSegmentResult(result: {
  confidenceMasks?: { close: () => void }[]
  categoryMask?: { close: () => void }
  close?: () => void
}): void {
  try {
    result.confidenceMasks?.forEach((mask) => mask.close())
    result.categoryMask?.close?.()
  } catch {
    /* 重复释放忽略 */
  }
  try {
    result.close?.()
  } catch {
    /* 重复释放忽略 */
  }
}
/** 关键点索引（MediaPipe FaceMesh 478 点，含虹膜 468-477） */
export const LM = {
  eyeLeftOuter: 33,
  eyeLeftInner: 133,
  eyeRightInner: 362,
  eyeRightOuter: 263,
  irisLeft: 468,
  irisRight: 473,
  mouthLeft: 61,
  mouthRight: 291,
  lipTop: 13,
  lipBottom: 14,
  noseTip: 4,
  noseBridgeTop: 168,
  noseWingLeft: 129,
  noseWingRight: 358,
  chin: 152,
  forehead: 10,
  cheekLeft: 205,
  cheekRight: 425,
  browLeft: 105,
  browRight: 334,
  lipUpperInner: 12,
  lipLowerInner: 15
} as const

/** 从关键点算出来的、供美颜/塑形使用的人脸几何量（图像坐标 0..1，y 向下） */
export interface FaceMetrics {
  valid: boolean
  leftEye: { x: number; y: number; r: number }
  rightEye: { x: number; y: number; r: number }
  leftIris: { x: number; y: number }
  rightIris: { x: number; y: number }
  mouth: { x: number; y: number; halfW: number; halfH: number }
  mouthLeft: { x: number; y: number }
  mouthRight: { x: number; y: number }
  nose: { x: number; y: number; halfW: number; bridgeTop: { x: number; y: number } }
  chin: { x: number; y: number }
  forehead: { x: number; y: number }
  cheekLeft: { x: number; y: number }
  cheekRight: { x: number; y: number }
  browLeft: { x: number; y: number }
  browRight: { x: number; y: number }
  lipTop: { x: number; y: number }
  lipBottom: { x: number; y: number }
}

/** 按关键点索引取一个点（越界时回退到中心，避免 NaN） */
function lp(landmarks: { x: number; y: number }[], index: number) {
  const p = landmarks[index]
  return { x: p?.x ?? 0.5, y: p?.y ?? 0.5 }
}

function mid(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** 从 478 个关键点推导出各部位几何量 */
export function computeMetrics(landmarks: { x: number; y: number }[]): FaceMetrics {
  const eyeLeftOuter = lp(landmarks, LM.eyeLeftOuter)
  const eyeLeftInner = lp(landmarks, LM.eyeLeftInner)
  const eyeRightInner = lp(landmarks, LM.eyeRightInner)
  const eyeRightOuter = lp(landmarks, LM.eyeRightOuter)
  const leftEye = mid(eyeLeftOuter, eyeLeftInner)
  const rightEye = mid(eyeRightInner, eyeRightOuter)
  const mouthLeft = lp(landmarks, LM.mouthLeft)
  const mouthRight = lp(landmarks, LM.mouthRight)
  const mouth = mid(mouthLeft, mouthRight)
  const lipTop = lp(landmarks, LM.lipTop)
  const lipBottom = lp(landmarks, LM.lipBottom)
  const noseWingLeft = lp(landmarks, LM.noseWingLeft)
  const noseWingRight = lp(landmarks, LM.noseWingRight)

  return {
    valid: true,
    leftEye: { ...leftEye, r: Math.max(dist(eyeLeftOuter, eyeLeftInner) / 2, 0.008) },
    rightEye: { ...rightEye, r: Math.max(dist(eyeRightInner, eyeRightOuter) / 2, 0.008) },
    leftIris: lp(landmarks, LM.irisLeft),
    rightIris: lp(landmarks, LM.irisRight),
    mouth: {
      ...mouth,
      halfW: Math.max(dist(mouthLeft, mouthRight) / 2, 0.01),
      halfH: Math.max(dist(lipTop, lipBottom) / 2, 0.008)
    },
    mouthLeft,
    mouthRight,
    nose: {
      ...lp(landmarks, LM.noseTip),
      halfW: Math.max(dist(noseWingLeft, noseWingRight) / 2, 0.012),
      bridgeTop: lp(landmarks, LM.noseBridgeTop)
    },
    chin: lp(landmarks, LM.chin),
    forehead: lp(landmarks, LM.forehead),
    cheekLeft: lp(landmarks, LM.cheekLeft),
    cheekRight: lp(landmarks, LM.cheekRight),
    browLeft: lp(landmarks, LM.browLeft),
    browRight: lp(landmarks, LM.browRight),
    lipTop: lp(landmarks, LM.lipTop),
    lipBottom: lp(landmarks, LM.lipBottom)
  }
}

/** 结构相同的对象逐字段做指数平滑 */
export function smoothMetrics(target: FaceMetrics, next: FaceMetrics, alpha: number): void {
  const blend = (a: { x: number; y: number }, b: { x: number; y: number; r?: number }): void => {
    a.x += (b.x - a.x) * alpha
    a.y += (b.y - a.y) * alpha
    if ('r' in a && typeof (a as { r?: number }).r === 'number' && typeof b.r === 'number') {
      const ar = a as { r: number }
      ar.r += (b.r - ar.r) * alpha
    }
  }
  blend(target.leftEye, next.leftEye)
  blend(target.rightEye, next.rightEye)
  blend(target.leftIris, next.leftIris)
  blend(target.rightIris, next.rightIris)
  blend(target.mouthLeft, next.mouthLeft)
  blend(target.mouthRight, next.mouthRight)
  blend(target.nose, next.nose)
  blend(target.nose.bridgeTop as { x: number; y: number }, next.nose.bridgeTop)
  blend(target.chin, next.chin)
  blend(target.forehead, next.forehead)
  blend(target.cheekLeft, next.cheekLeft)
  blend(target.cheekRight, next.cheekRight)
  blend(target.browLeft, next.browLeft)
  blend(target.browRight, next.browRight)
  blend(target.lipTop, next.lipTop)
  blend(target.lipBottom, next.lipBottom)
  target.mouth.halfW += (next.mouth.halfW - target.mouth.halfW) * alpha
  target.mouth.halfH += (next.mouth.halfH - target.mouth.halfH) * alpha
  target.nose.halfW += (next.nose.halfW - target.nose.halfW) * alpha
  target.mouth.x = (target.mouthLeft.x + target.mouthRight.x) / 2
  target.mouth.y = (target.mouthLeft.y + target.mouthRight.y) / 2
}
