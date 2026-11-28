import type { FaceMetrics, FaceOval } from '../vision'

/** 在画布上画一个柔边椭圆（坐标是 0..1 的归一化值） */
function fillEllipse(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  angle = 0
): void {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(
    x * size,
    y * size,
    Math.max(rx * size, 1),
    Math.max(ry * size, 1),
    angle,
    0,
    Math.PI * 2
  )
  ctx.fill()
}

function clearCanvas(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, size, size)
}

/** 人脸椭圆遮罩：限制磨皮/美白只在脸上生效 */
export function drawFaceMask(
  ctx: CanvasRenderingContext2D,
  size: number,
  face: FaceOval
): void {
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, size, size)
  if (!face.points.length) return

  ctx.save()
  // 羽化，避免磨皮区域出现生硬的“面具边”
  ctx.filter = `blur(${Math.max(4, Math.round(size * 0.04))}px)`
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  face.points.forEach((point, index) => {
    const x = point.x * size
    const y = point.y * size
    if (index === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/**
 * 妆容遮罩（三个 256×256 画布）：
 * A：R=嘴唇 G=口腔 B=眼下
 * B：R=法令纹 G=鼻梁 B=腮红
 * C：R=眼区 G=眉毛 B=美瞳（虹膜）
 */
export function drawMakeupMasks(
  ctxA: CanvasRenderingContext2D,
  ctxB: CanvasRenderingContext2D,
  ctxC: CanvasRenderingContext2D,
  size: number,
  metrics: FaceMetrics,
  face: FaceOval
): void {
  if (!metrics.valid) return

  // ---- A：嘴唇 / 口腔 / 眼下 ----
  ctxA.filter = 'blur(3px)'
  clearCanvas(ctxA, size)
  fillEllipse(ctxA, size, metrics.mouth.x, metrics.mouth.y, metrics.mouth.halfW * 1.05, metrics.mouth.halfH * 1.15, '#f00')
  fillEllipse(ctxA, size, metrics.mouth.x, metrics.mouth.y, metrics.mouth.halfW * 0.7, metrics.mouth.halfH * 0.55, '#0f0')
  fillEllipse(
    ctxA,
    size,
    metrics.leftEye.x,
    metrics.leftEye.y + metrics.leftEye.r * 1.5,
    metrics.leftEye.r * 1.5,
    metrics.leftEye.r * 0.8,
    '#00f'
  )
  fillEllipse(
    ctxA,
    size,
    metrics.rightEye.x,
    metrics.rightEye.y + metrics.rightEye.r * 1.5,
    metrics.rightEye.r * 1.5,
    metrics.rightEye.r * 0.8,
    '#00f'
  )

  // ---- B：法令纹 / 鼻梁 / 腮红 ----
  ctxB.filter = 'blur(4px)'
  clearCanvas(ctxB, size)
  const nasoAngle = Math.atan2(metrics.mouth.y - metrics.nose.y, metrics.mouth.x - metrics.nose.x)
  const nasoMidX = (metrics.nose.x + metrics.mouth.x) / 2
  const nasoMidY = (metrics.nose.y + metrics.mouth.y) / 2
  const nasoHalfH = Math.abs(metrics.mouth.y - metrics.nose.y) * 0.5
  fillEllipse(ctxB, size, nasoMidX - metrics.nose.halfW * 0.9, nasoMidY, metrics.nose.halfW * 0.55, nasoHalfH, '#f00', nasoAngle + Math.PI / 2)
  fillEllipse(ctxB, size, nasoMidX + metrics.nose.halfW * 0.9, nasoMidY, metrics.nose.halfW * 0.55, nasoHalfH, '#f00', nasoAngle + Math.PI / 2)
  fillEllipse(
    ctxB,
    size,
    (metrics.nose.bridgeTop.x + metrics.nose.x) / 2,
    (metrics.nose.bridgeTop.y + metrics.nose.y) / 2,
    metrics.nose.halfW * 0.42,
    Math.abs(metrics.nose.y - metrics.nose.bridgeTop.y) * 0.55,
    '#0f0'
  )
  fillEllipse(ctxB, size, metrics.cheekLeft.x, metrics.cheekLeft.y, face.rx * 0.42, face.ry * 0.3, '#00f')
  fillEllipse(ctxB, size, metrics.cheekRight.x, metrics.cheekRight.y, face.rx * 0.42, face.ry * 0.3, '#00f')

  // ---- C：眼区 / 眉毛 / 美瞳 ----
  ctxC.filter = 'blur(2px)'
  clearCanvas(ctxC, size)
  fillEllipse(ctxC, size, metrics.leftEye.x, metrics.leftEye.y, metrics.leftEye.r * 1.15, metrics.leftEye.r * 0.95, '#f00')
  fillEllipse(ctxC, size, metrics.rightEye.x, metrics.rightEye.y, metrics.rightEye.r * 1.15, metrics.rightEye.r * 0.95, '#f00')
  fillEllipse(ctxC, size, metrics.browLeft.x, metrics.browLeft.y, face.rx * 0.5, face.ry * 0.12, '#0f0')
  fillEllipse(ctxC, size, metrics.browRight.x, metrics.browRight.y, face.rx * 0.5, face.ry * 0.12, '#0f0')
  fillEllipse(ctxC, size, metrics.leftIris.x, metrics.leftIris.y, metrics.leftEye.r * 0.62, metrics.leftEye.r * 0.62, '#00f')
  fillEllipse(ctxC, size, metrics.rightIris.x, metrics.rightIris.y, metrics.rightEye.r * 0.62, metrics.rightEye.r * 0.62, '#00f')
}
