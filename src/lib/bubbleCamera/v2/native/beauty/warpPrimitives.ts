import type { BeautySettings } from '../pipeline'
import type { FaceMetrics, FaceOval } from '../vision'

export interface WarpPrimitives {
  /** 每 4 个一组：中心(x,y)、半径(x,y)，图像坐标 */
  rect: Float32Array
  /** 每 4 个一组：缩放(x,y)、平移(x,y) */
  amt: Float32Array
  count: number
}

const MAX_PRIMITIVES = 24

/**
 * 依据人脸几何量生成局部形变基元。
 *
 * 约定：缩放系数为正 => 采样点向中心收 => 内容放大；
 *       为负 => 采样点向外散 => 内容收窄。
 * 平移量作用在采样坐标上，正 y 表示向下采样（内容上移）。
 */
export function buildWarpPrimitives(
  metrics: FaceMetrics,
  face: FaceOval,
  beauty: BeautySettings
): WarpPrimitives {
  const rects: number[] = []
  const amounts: number[] = []

  const norm = (value: number): number => Math.min(Math.max(value, 0), 100) / 100
  /**
   * 极点保护：把线性强度压成渐近曲线。
   * 线性拉到 100% 时采样点可能越过分界产生折叠（五官错位），
   * 这里用 1-e^-k 的形式逼近上限，永远到不了极限值。
   */
  const soft = (value: number, max: number): number => {
    const x = norm(value)
    if (x <= 0) return 0
    return (max * (1 - Math.exp(-2.6 * x))) / (1 - Math.exp(-2.6))
  }

  const push = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    kx: number,
    ky: number,
    tx: number,
    ty: number
  ): void => {
    if (Math.abs(kx) + Math.abs(ky) + Math.abs(tx) + Math.abs(ty) < 1e-4) return
    if (rects.length >= MAX_PRIMITIVES * 4) return
    rects.push(cx, cy, Math.max(rx, 1e-4), Math.max(ry, 1e-4))
    amounts.push(kx, ky, tx, ty)
  }

  if (metrics.valid && face.weight > 0.05) {
    // 眼睛（含眼距平移）
    const eye = soft(beauty.bigEye, 0.36)
    const spacing = soft(beauty.eyeSpacing, 0.06)
    push(metrics.leftEye.x, metrics.leftEye.y, metrics.leftEye.r * 1.55, metrics.leftEye.r * 1.35, eye, eye, -spacing, 0)
    push(metrics.rightEye.x, metrics.rightEye.y, metrics.rightEye.r * 1.55, metrics.rightEye.r * 1.35, eye, eye, spacing, 0)

    // 瞳孔
    const pupil = soft(beauty.pupil, 0.28)
    push(metrics.leftIris.x, metrics.leftIris.y, metrics.leftEye.r * 0.6, metrics.leftEye.r * 0.6, pupil, pupil, 0, 0)
    push(metrics.rightIris.x, metrics.rightIris.y, metrics.rightEye.r * 0.6, metrics.rightEye.r * 0.6, pupil, pupil, 0, 0)

    // 鼻子
    const nose = -(soft(beauty.noseSlim, 0.26) + soft(beauty.noseWing, 0.2))
    push(metrics.nose.x, metrics.nose.y, metrics.nose.halfW * 2.4, metrics.nose.halfW * 2.1, nose, 0, 0, 0)

    // 嘴巴（宽度 + 嘴型）
    const mouthW = -soft(beauty.mouthWidth, 0.32)
    const mouthH = soft(beauty.mouthShape, 0.22)
    push(metrics.mouth.x, metrics.mouth.y, metrics.mouth.halfW * 2.3, metrics.mouth.halfH * 2.6, mouthW, mouthH, 0, 0)

    // 微笑（两个嘴角上提）
    const smile = soft(beauty.smile, 0.3)
    const cornerR = metrics.mouth.halfW * 0.65
    push(metrics.mouthLeft.x, metrics.mouthLeft.y, cornerR, metrics.mouth.halfH * 1.8, 0, 0, 0, smile)
    push(metrics.mouthRight.x, metrics.mouthRight.y, cornerR, metrics.mouth.halfH * 1.8, 0, 0, 0, smile)

    // 下巴
    const chinK = -soft(beauty.chin, 0.28)
    push(metrics.chin.x, metrics.chin.y, face.rx * 0.8, face.ry * 0.5, 0, chinK, 0, 0)

    // 整脸 / 整头
    const smallFace = -soft(beauty.smallFace, 0.16)
    push(face.cx, face.cy, face.rx * 1.3, face.ry * 1.35, smallFace, smallFace, 0, 0)
    const smallHead = -soft(beauty.smallHead, 0.12)
    push(face.cx, face.cy - face.ry * 0.2, face.rx * 2.0, face.ry * 2.2, smallHead, smallHead, 0, 0)

    // 额头
    const foreheadK = -soft(beauty.forehead, 0.2)
    push(metrics.forehead.x, face.cy - face.ry * 0.55, face.rx * 0.9, face.ry * 0.5, 0, foreheadK, 0, 0)

    // 上唇 / 下唇厚度
    const upperLip = soft(beauty.lipUpper, 0.3)
    push(
      metrics.mouth.x,
      (metrics.lipTop.y + metrics.mouth.y) / 2,
      metrics.mouth.halfW * 0.95,
      Math.max((metrics.mouth.y - metrics.lipTop.y) * 0.9, metrics.mouth.halfH * 0.6),
      0,
      upperLip,
      0,
      0
    )
    const lowerLip = soft(beauty.lipLower, 0.3)
    push(
      metrics.mouth.x,
      (metrics.lipBottom.y + metrics.mouth.y) / 2,
      metrics.mouth.halfW * 0.95,
      Math.max((metrics.lipBottom.y - metrics.mouth.y) * 0.9, metrics.mouth.halfH * 0.6),
      0,
      lowerLip,
      0,
      0
    )

    // 人中长度
    const philtrum = soft(beauty.philtrum, 0.022)
    push(
      metrics.mouth.x,
      (metrics.lipTop.y + metrics.nose.y) / 2,
      metrics.mouth.halfW * 0.4,
      Math.abs(metrics.lipTop.y - metrics.nose.y) * 0.5,
      0,
      0,
      0,
      -philtrum
    )

    // 眉毛高度
    const browLift = soft(beauty.brow, 0.02)
    const browR = face.rx * 0.62
    push(metrics.browLeft.x, metrics.browLeft.y, browR, face.ry * 0.16, 0, 0, 0, browLift)
    push(metrics.browRight.x, metrics.browRight.y, browR, face.ry * 0.16, 0, 0, 0, browLift)
  }

  const rect = new Float32Array(MAX_PRIMITIVES * 4)
  const amt = new Float32Array(MAX_PRIMITIVES * 4)
  rect.set(rects.slice(0, MAX_PRIMITIVES * 4))
  amt.set(amounts.slice(0, MAX_PRIMITIVES * 4))
  return { rect, amt, count: Math.min(rects.length / 4, MAX_PRIMITIVES) }
}
