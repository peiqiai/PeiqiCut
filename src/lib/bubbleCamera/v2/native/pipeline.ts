import {
  FullscreenTriangle,
  RenderTarget,
  ShaderProgram,
  WarpGrid,
  createGL,
  createTexture,
  type GL
} from './gl'
import {
  BEAUTY_FS,
  BLUR_FS,
  CHROMA_FS,
  COMPOSITE_FS,
  GAUSS_FS,
  GF_AB_FS,
  GF_APPLY_FS,
  GF_BOX_FS,
  GF_SUM_FS,
  QUAD_VS,
  SAMPLE_FS,
  WARP_VS
} from './shaders'
import { drawFaceMask, drawMakeupMasks } from './beauty/masks'
import { renderSize } from './runtimeInfo'
import { buildWarpPrimitives as computeWarpPrimitives } from './beauty/warpPrimitives'
import { clampHudBubblePreviewZoom } from '../hudBubblePreviewZoom'
import { ENABLE_HAIR_REFINE, VisionRunner, getSharedVision } from './vision'

export interface BeautySettings {
  enabled: boolean
  /** 磨皮 0..100 */
  smooth: number
  /** 美白 0..100 */
  whiten: number
  /** 红润 0..100 */
  rosy: number
  /** 窄脸 0..100 */
  slim: number

  // ---- 塑形 ----
  /** 大眼 */
  bigEye: number
  /** 瞳孔大小 */
  pupil: number
  /** 瘦鼻 */
  noseSlim: number
  /** 鼻翼 */
  noseWing: number
  /** 嘴巴宽度 */
  mouthWidth: number
  /** 嘴型（上下） */
  mouthShape: number
  /** 微笑 */
  smile: number
  /** 下巴 */
  chin: number
  /** 小脸 */
  smallFace: number
  /** 小头 */
  smallHead: number
  /** 额头 */
  forehead: number

  // ---- 妆容 ----
  /** 口红 */
  lipstick: number
  /** 白牙 */
  teeth: number
  /** 腮红 */
  blush: number
  /** 黑眼圈 */
  darkCircle: number
  /** 法令纹 */
  nasolabial: number
  /** 立体 */
  contour: number
  /** 亮眼 */
  eyeBright: number
  /** 去油光 */
  matte: number
  /** 眼距（正=拉宽） */
  eyeSpacing: number
  /** 上唇厚度 */
  lipUpper: number
  /** 下唇厚度 */
  lipLower: number
  /** 人中长度 */
  philtrum: number
  /** 眉毛高度 */
  brow: number
  /** 画眉浓度 */
  browTint: number
  /** 美瞳 */
  lens: number
  /** 滤镜强度 0..100 */
  filterStrength: number
  /** 口红颜色 */
  lipColor: string
  /** 腮红颜色 */
  blushColor: string
}

export type BackgroundMode = 'none' | 'blur' | 'color' | 'image' | 'video' | 'transparent'

export type KeyerMode = 'ai' | 'chroma'

export interface BackgroundSettings {
  mode: BackgroundMode
  /** 抠像方式：AI 分割 / 绿幕色键 */
  keyer: KeyerMode
  /** 绿幕键色 */
  keyColor: string
  /** 绿幕容差 0..100 */
  tolerance: number
  /** 去溢色开关 */
  despill: boolean
  /** 虚化强度 0..100 */
  blur: number
  color: string
  /** 背景图（dataURL） */
  image: string
  /** 背景视频路径（存 userData/backgrounds，渲染时按路径读取） */
  video: string
  /** 边缘羽化 0..100 */
  feather: number
  /** 边缘细化（导向滤波），关闭时用原始 ROI 蒙版 */
  refineEdges: boolean
}

export interface PipelineSettings {
  beauty: BeautySettings
  background: BackgroundSettings
  /** 全局滤镜 0..5 */
  filter: number
  /** 滤镜强度 0..100 */
  filterStrength: number
  /** 画面缩放（合成阶段统一采样，1=填满方形容器） */
  previewZoom: number
}

export interface PipelineStats {
  fps: number
  width: number
  height: number
  segmentMs: number
  landmarkMs: number
  visionStatus: string
  visionError: string
}

const MODE_INDEX: Record<BackgroundMode, number> = {
  none: 0,
  blur: 1,
  color: 2,
  image: 3,
  video: 3,
  /** 4 = 透明：只输出人物，窗口之外透出桌面 */
  transparent: 4
}

/**
 * 摄像头画面处理管线（WebGL2）。
 *
 *   <video> ──上传──> srcTexture
 *                      │
 *                      ├─ 可分离保边模糊（半分辨率）──┐
 *                      │                              ├─ 美颜合成（磨皮/美白/红润）
 *                      └─ 人脸椭圆遮罩 ───────────────┘
 *                                                     │
 *                     瘦脸网格形变（顶点位移，人物与蒙版同步变形）
 *                                                     │
 *   背景（虚化 / 纯色 / 图片）──────────────────────────┴─ 蒙版合成 ──> canvas
 */
/** 清晰度档位 */
export type QualityLevel = 'auto' | 'hd' | 'fhd' | 'uhd'

export class CameraPipeline {
  private readonly canvas: HTMLCanvasElement
  private readonly gl: GL
  private readonly floatSupported: boolean
  private readonly vision: VisionRunner = getSharedVision()

  private readonly quad: FullscreenTriangle
  private readonly grid: WarpGrid
  private readonly blurProgram: ShaderProgram
  private readonly gaussProgram: ShaderProgram
  private readonly beautyProgram: ShaderProgram
  private readonly compositeProgram: ShaderProgram
  private readonly warpProgram: ShaderProgram
  private readonly copyProgram: ShaderProgram
  private readonly gfSumProgram: ShaderProgram
  private readonly gfAbProgram: ShaderProgram
  private readonly gfBoxProgram: ShaderProgram
  private readonly gfApplyProgram: ShaderProgram
  private readonly chromaProgram: ShaderProgram

  private readonly srcTexture: WebGLTexture
  private readonly maskTexture: WebGLTexture
  private readonly refineTexture: WebGLTexture
  private readonly hairTexture: WebGLTexture
  private readonly faceTexture: WebGLTexture
  private readonly backTexture: WebGLTexture

  private smoothH: RenderTarget | null = null
  private smoothV: RenderTarget | null = null
  private beautyTarget: RenderTarget | null = null
  private warpTarget: RenderTarget | null = null
  private warpMaskTarget: RenderTarget | null = null
  private alphaTarget: RenderTarget | null = null
  private alphaFinal: RenderTarget | null = null
  private gfA: RenderTarget | null = null
  private gfB: RenderTarget | null = null
  private bgA: RenderTarget | null = null
  private bgB: RenderTarget | null = null

  private readonly faceCanvas: HTMLCanvasElement
  private readonly faceContext: CanvasRenderingContext2D
  private readonly makeupCanvasA: HTMLCanvasElement
  private readonly makeupContextA: CanvasRenderingContext2D
  private readonly makeupCanvasC: HTMLCanvasElement
  private readonly makeupContextC: CanvasRenderingContext2D
  private readonly makeupTextureC: WebGLTexture
  private readonly makeupCanvasB: HTMLCanvasElement
  private readonly makeupContextB: CanvasRenderingContext2D
  private readonly makeupTextureA: WebGLTexture
  private readonly makeupTextureB: WebGLTexture
  private readonly warpRect = new Float32Array(96)
  private readonly warpAmt = new Float32Array(96)
  private warpCount = 0

  private width = 0
  private height = 0

  /** 清晰度档位：auto 跟随窗口，hd 1440，fhd 1920，uhd 3840 */
  private quality: QualityLevel = 'auto'

  private maskReady = false
  private alphaReady = false
  private uploadedMaskSerial = -1
  private uploadedRefineSerial = -1
  private uploadedHairSerial = -1
  private lastFaceSignature = ''
  private lastMakeupAt = 0

  private backgroundVideo: HTMLVideoElement | null = null
  private backgroundVideoSize = { width: 0, height: 0 }
  private backgroundImage: HTMLImageElement | null = null
  private backgroundImageData = ''
  private bgScaleX = 1
  private bgScaleY = 1
  private bgOffsetX = 0
  private bgOffsetY = 0

  private frameCount = 0
  private fpsAt = 0
  private fps = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.gl = createGL(canvas)
    // 没有浮点颜色缓冲就跑不了导向滤波（8bit 存不下 169 的窗口和）
    this.floatSupported = !!this.gl.getExtension('EXT_color_buffer_float')

    this.quad = new FullscreenTriangle(this.gl)
    this.grid = new WarpGrid(this.gl, 36, 22)

    this.blurProgram = new ShaderProgram(this.gl, QUAD_VS, BLUR_FS)
    this.gaussProgram = new ShaderProgram(this.gl, QUAD_VS, GAUSS_FS)
    this.beautyProgram = new ShaderProgram(this.gl, QUAD_VS, BEAUTY_FS)
    this.compositeProgram = new ShaderProgram(this.gl, QUAD_VS, COMPOSITE_FS)
    this.warpProgram = new ShaderProgram(this.gl, WARP_VS, SAMPLE_FS)
    this.copyProgram = new ShaderProgram(this.gl, QUAD_VS, SAMPLE_FS)
    this.gfSumProgram = new ShaderProgram(this.gl, QUAD_VS, GF_SUM_FS)
    this.gfAbProgram = new ShaderProgram(this.gl, QUAD_VS, GF_AB_FS)
    this.gfBoxProgram = new ShaderProgram(this.gl, QUAD_VS, GF_BOX_FS)
    this.gfApplyProgram = new ShaderProgram(this.gl, QUAD_VS, GF_APPLY_FS)
    this.chromaProgram = new ShaderProgram(this.gl, QUAD_VS, CHROMA_FS)

    this.srcTexture = createTexture(this.gl)
    this.maskTexture = createTexture(this.gl)
    this.refineTexture = createTexture(this.gl)
    this.hairTexture = createTexture(this.gl)
    this.faceTexture = createTexture(this.gl)
    this.backTexture = createTexture(this.gl)

    this.faceCanvas = document.createElement('canvas')
    this.faceCanvas.width = 256
    this.faceCanvas.height = 256
    this.faceContext = this.faceCanvas.getContext('2d')!

    this.makeupCanvasA = document.createElement('canvas')
    this.makeupCanvasA.width = 256
    this.makeupCanvasA.height = 256
    this.makeupContextA = this.makeupCanvasA.getContext('2d')!
    this.makeupCanvasB = document.createElement('canvas')
    this.makeupCanvasB.width = 256
    this.makeupCanvasB.height = 256
    this.makeupContextB = this.makeupCanvasB.getContext('2d')!
    this.makeupTextureA = createTexture(this.gl)
    this.makeupTextureB = createTexture(this.gl)
    this.makeupCanvasC = document.createElement('canvas')
    this.makeupCanvasC.width = 256
    this.makeupCanvasC.height = 256
    this.makeupContextC = this.makeupCanvasC.getContext('2d')!
    this.makeupTextureC = createTexture(this.gl)
  }

  getVisionStatus(): string {
    return this.vision.status
  }

  getVisionError(): string {
    return this.vision.error
  }

  async initVision(): Promise<void> {
    await this.vision.init()
  }

  isVisionReady(): boolean {
    return this.vision.status === 'ready'
  }

  stats(): PipelineStats {
    return {
      fps: Math.round(this.fps),
      width: this.width,
      height: this.height,
      segmentMs: Math.round(this.vision.segmentMs * 10) / 10,
      landmarkMs: Math.round(this.vision.landmarkMs * 10) / 10,
      visionStatus: this.vision.status,
      visionError: this.vision.error
    }
  }

  /** 背景图变化时调用（dataURL）；空串表示清除 */
  setBackgroundImage(dataUrl: string): void {
    if (dataUrl === this.backgroundImageData) return
    this.backgroundImageData = dataUrl
    if (!dataUrl) {
      this.backgroundImage = null
      return
    }
    const image = new Image()
    image.onload = () => {
      this.backgroundImage = image
      const gl = this.gl
      gl.bindTexture(gl.TEXTURE_2D, this.backTexture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
      this.updateBackgroundFit()
    }
    image.onerror = () => {
      this.backgroundImage = null
    }
    image.src = dataUrl
  }

  /** 切换清晰度档位；下一帧生效（会重建离屏目标） */
  setQuality(quality: QualityLevel): void {
    if (this.quality === quality) return
    this.quality = quality
    // 触发 ensureSize 重新计算尺寸
    this.width = 0
    this.height = 0
  }

  /** 绑定背景视频元素；传 null 解除。视频帧在渲染时逐帧上传 */
  setBackgroundVideo(video: HTMLVideoElement | null): void {
    this.backgroundVideo = video
    this.backgroundVideoSize = { width: 0, height: 0 }
    if (video) {
      video.loop = true
      video.muted = true
      video.playsInline = true
      void video.play().catch(() => undefined)
    }
  }

  private updateBackgroundFit(): void {
    const image = this.backgroundImage
    const video = this.backgroundVideo
    const sourceW = video?.videoWidth || image?.width || 0
    const sourceH = video?.videoHeight || image?.height || 0
    if (!sourceW || !sourceH || !this.width || !this.height) return
    const canvasAspect = this.width / this.height
    const imageAspect = sourceW / sourceH
    this.bgScaleX = 1
    this.bgScaleY = 1
    this.bgOffsetX = 0
    this.bgOffsetY = 0
    if (imageAspect > canvasAspect) {
      // 图片更宽：裁掉左右
      this.bgScaleX = canvasAspect / imageAspect
      this.bgOffsetX = (1 - this.bgScaleX) / 2
    } else {
      // 图片更高：裁掉上下
      this.bgScaleY = imageAspect / canvasAspect
      this.bgOffsetY = (1 - this.bgScaleY) / 2
    }
  }

  /** 处理一帧；video 尚未出画面时直接跳过 */
  render(video: HTMLVideoElement, settings: PipelineSettings, timestamp: number): void {
    const gl = this.gl
    const videoWidth = video.videoWidth
    const videoHeight = video.videoHeight
    if (!videoWidth || !videoHeight || video.readyState < 2) return

    // 处理分辨率跟随窗口实际显示尺寸（含 DPR）：小窗不按 720p 白算
    const displayLong = Math.max(this.canvas.clientWidth, this.canvas.clientHeight) *
      (window.devicePixelRatio || 1)
    this.ensureSize(videoWidth, videoHeight, displayLong)

    // 1. 上传当前帧
    gl.bindTexture(gl.TEXTURE_2D, this.srcTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)

    const background = settings.background
    const chroma = background.keyer === 'chroma'
    // 只有 AI 抠像才需要分割模型：绿幕靠色度、纯美颜靠关键点，都不必跑
    const needSegmentation = !chroma && background.mode !== 'none'

    // 2. 推理（内部按时间片节流）
    this.vision.process(video, timestamp, needSegmentation)

    let maskTexture: WebGLTexture
    if (chroma) {
      // 绿幕：按颜色逐像素判定，分辨率等于画面本身，不依赖 AI 蒙版
      this.renderChroma(background)
      maskTexture = this.alphaFinal!.texture
      this.maskReady = true
      this.alphaReady = true
    } else if (!needSegmentation) {
      // 不换背景：不需要蒙版，也就跳过 ROI 精修与导向滤波
      maskTexture = this.maskTexture
      this.maskReady = false
    } else {
      this.uploadMask()
      if (this.vision.refineValid) {
        this.buildAlpha()
      } else {
        // 精修蒙版尚未就绪时不要把 256² 粗蒙版直接送进合成（发丝会被抹成糊边）
        this.buildAlphaFromCoarse()
      }
      const alphaFiltered = background.refineEdges ? this.applyGuidedFilter() : false
      maskTexture = alphaFiltered
        ? this.alphaFinal!.texture
        : this.alphaReady
          ? this.alphaTarget!.texture
          : this.maskTexture
    }
    this.updateFaceMask(settings)
    this.updateMakeupMasks()

    // 3. 美颜
    let personTexture: WebGLTexture = this.srcTexture
    if (settings.beauty.enabled) personTexture = this.applyBeauty(settings.beauty)

    // 4. 塑形（窄脸 + 五官局部形变），人物与蒙版同步变形
    const slim = settings.beauty.enabled ? Math.min(Math.max(settings.beauty.slim, 0), 100) / 100 : 0
    if (settings.beauty.enabled) this.buildWarpPrimitives(settings.beauty)
    else this.warpCount = 0
    const slimActive =
      (slim > 0 || this.warpCount > 0) && this.vision.face.weight > 0.05 && this.maskReady
    if (slimActive) {
      personTexture = this.warpTexture(personTexture, this.warpTarget!, slim)
      if (this.warpMaskTarget) {
        maskTexture = this.warpTexture(maskTexture, this.warpMaskTarget, slim)
      }
    }

    // 5. 背景
    let bgTexture = this.backTexture
    let scaleX = this.bgScaleX
    let scaleY = this.bgScaleY
    let offsetX = this.bgOffsetX
    let offsetY = this.bgOffsetY
    let mode = background.mode

    if (mode === 'blur') {
      this.renderBlurredBackground(background.blur)
      bgTexture = this.bgB!.texture
      scaleX = 1
      scaleY = 1
      offsetX = 0
      offsetY = 0
    } else if (mode === 'video') {
      const video = this.backgroundVideo
      if (video && video.readyState >= 2 && video.videoWidth) {
        gl.bindTexture(gl.TEXTURE_2D, this.backTexture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
        if (video.videoWidth !== this.backgroundVideoSize.width) {
          this.backgroundVideoSize = { width: video.videoWidth, height: video.videoHeight }
          this.backgroundImage = null
          this.updateBackgroundFit()
        }
      } else {
        // 视频还没解码出来：先按虚化兜底
        this.renderBlurredBackground(background.blur)
        bgTexture = this.bgB!.texture
        scaleX = 1
        scaleY = 1
        offsetX = 0
        offsetY = 0
      }
    } else if (mode === 'image' && !this.backgroundImage) {
      // 选了图片但还没加载出来：先按虚化呈现，比一片纯色更自然
      this.renderBlurredBackground(background.blur)
      bgTexture = this.bgB!.texture
      scaleX = 1
      scaleY = 1
      offsetX = 0
      offsetY = 0
    } else if (mode === 'none' && chroma) {
      // 绿幕但没选背景：用原始帧兜底，至少能看出抠像效果
      bgTexture = this.srcTexture
      scaleX = 1
      scaleY = 1
      offsetX = 0
      offsetY = 0
      mode = 'blur'
    }

    // 6. 合成到画布（蒙版尚未就绪时先直出人物，避免整屏变背景）
    const program = this.compositeProgram.use()
    program.texture('uPerson', 0, personTexture)
    program.texture('uMask', 1, maskTexture)
    program.texture('uBackground', 2, bgTexture)
    program.u1i('uMode', this.maskReady ? MODE_INDEX[mode] : 0)
    program.u3f('uColor', ...hexToRgb(background.color))
    program.u2f('uBgScale', scaleX, scaleY)
    program.u2f('uBgOffset', offsetX, offsetY)
    program.u2f(
      'uMaskTexel',
      this.alphaReady ? 1 / this.width : 1 / (this.vision.maskWidth || 256),
      this.alphaReady ? 1 / this.height : 1 / (this.vision.maskHeight || 256)
    )

    const feather = Math.min(Math.max(background.feather, 0), 100) / 100
    program.u1f('uFeatherLow', 0.5 - 0.34 * feather)
    program.u1f('uFeatherHigh', 0.5 + 0.34 * feather)
    program.u3f('uKeyColor', ...hexToRgb(background.keyColor))
    program.u1f('uDespill', chroma && background.despill ? 0.85 : 0)
    // 绿幕的蒙版是逐像素算的，但抗锯齿边缘会混进绿，收一点边去掉绿边
    program.u1f('uMaskBias', chroma ? 0.045 : 0.032)
    program.u1i('uFilter', Math.round(Math.min(Math.max(settings.filter ?? 0, 0), 5)))
    program.u1f('uFilterStrength', Math.min(Math.max(settings.filterStrength ?? 100, 0), 100) / 100)
    program.u1f('uPreviewZoom', clampHudBubblePreviewZoom(settings.previewZoom ?? 1))

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    this.quad.draw(program)

    this.tickFps(timestamp)
  }

  private tickFps(timestamp: number): void {
    this.frameCount++
    if (!this.fpsAt) this.fpsAt = timestamp
    if (timestamp - this.fpsAt >= 1000) {
      this.fps = (this.frameCount * 1000) / (timestamp - this.fpsAt)
      this.frameCount = 0
      this.fpsAt = timestamp
    }
  }

  private ensureSize(videoWidth: number, videoHeight: number, displayLong = 1280): void {
    /*
     * 清晰度档位：
     *   auto —— 跟随窗口实际显示像素（夹 720~1920），窗口越大越清晰
     *   hd   —— 固定 1440 长边
     *   fhd  —— 固定 1920 长边（高配显卡的清晰度优先）
     * 处理分辨率不会超过摄像头实际采集分辨率，避免无意义的放大。
     */
    const sourceLong = Math.max(videoWidth, videoHeight)
    const targetLong =
      this.quality === 'uhd'
        ? 3840
        : this.quality === 'fhd'
          ? 1920
          : this.quality === 'hd'
            ? 1440
            : Math.min(1920, Math.max(720, Math.round(displayLong)))
    const cap = Math.min(sourceLong, Math.max(420, targetLong))
    const scale = Math.min(1, cap / sourceLong)
    const width = Math.round(videoWidth * scale)
    const height = Math.round(videoHeight * scale)
    if (width === this.width && height === this.height) return

    this.width = width
    this.height = height
    renderSize.value = width + '×' + height
    this.canvas.width = width
    this.canvas.height = height

    const quarterWidth = Math.max(1, Math.round(width / 6))
    const quarterHeight = Math.max(1, Math.round(height / 6))

    this.smoothH?.dispose()
    this.smoothV?.dispose()
    this.beautyTarget?.dispose()
    this.warpTarget?.dispose()
    this.warpMaskTarget?.dispose()
    this.alphaTarget?.dispose()
    this.alphaFinal?.dispose()
    this.gfA?.dispose()
    this.gfB?.dispose()
    this.bgA?.dispose()
    this.bgB?.dispose()

    this.smoothH = new RenderTarget(this.gl, width, height)
    this.smoothV = new RenderTarget(this.gl, width, height)
    this.beautyTarget = new RenderTarget(this.gl, width, height)
    this.warpTarget = new RenderTarget(this.gl, width, height)
    this.warpMaskTarget = new RenderTarget(this.gl, width, height)
    this.alphaTarget = new RenderTarget(this.gl, width, height)
    this.alphaFinal = new RenderTarget(this.gl, width, height)
    // 导向滤波需要浮点精度，否则 a/b 系数会被 8bit 截断
    const gfFormat = this.floatSupported ? this.gl.RGBA16F : this.gl.RGBA8
    const gfType = this.floatSupported ? this.gl.HALF_FLOAT : this.gl.UNSIGNED_BYTE
    this.gfA = new RenderTarget(this.gl, width, height, gfFormat, this.gl.RGBA, gfType)
    this.gfB = new RenderTarget(this.gl, width, height, gfFormat, this.gl.RGBA, gfType)
    this.bgA = new RenderTarget(this.gl, quarterWidth, quarterHeight)
    this.bgB = new RenderTarget(this.gl, quarterWidth, quarterHeight)

    this.alphaReady = false
    this.updateBackgroundFit()
  }

  private uploadMask(): void {
    if (!this.vision.maskBytes || !this.vision.maskWidth) return
    if (this.uploadedMaskSerial === this.vision.maskSerial) return
    this.uploadedMaskSerial = this.vision.maskSerial

    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.maskTexture)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      this.vision.maskWidth,
      this.vision.maskHeight,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      this.vision.maskBytes as unknown as ArrayBufferView
    )
    this.maskReady = true
  }

  /**
   * 粗分割蒙版双线性放大到处理分辨率，作为 ROI 精修就绪前的过渡。
   * 仍不如精修+导向滤波，但比合成阶段直接用 256×256 纹理采样发丝细节多得多。
   */
  private buildAlphaFromCoarse(): void {
    if (!this.vision.maskBytes || !this.vision.maskWidth || !this.alphaTarget) {
      this.alphaReady = false
      return
    }
    const gl = this.gl
    this.alphaTarget.bind()
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.viewport(0, 0, this.width, this.height)
    const program = this.copyProgram.use()
    program.texture('uTex', 0, this.maskTexture)
    this.quad.draw(program)
    gl.viewport(0, 0, this.width, this.height)
    this.alphaReady = true
    this.maskReady = true
  }

  /**
   * 把 ROI 精修蒙版铺到全分辨率 alpha 目标上。
   * 只画裁剪框那块视口，框外清成 0（人物框外面本来就是背景）。
   */
  private buildAlpha(): void {
    if (!this.vision.refineValid || !this.vision.refineBytes || !this.vision.refineWidth) {
      this.alphaReady = false
      return
    }
    if (!this.alphaTarget) return
    const gl = this.gl
    const crop = this.vision.cropRect
    const width = this.width
    const height = this.height

    const x = Math.max(0, Math.round(crop.x * width))
    const viewWidth = Math.min(width - x, Math.round(crop.w * width))
    const yTop = Math.max(0, Math.round(crop.y * height))
    const viewHeight = Math.min(height - yTop, Math.round(crop.h * height))
    if (viewWidth <= 0 || viewHeight <= 0) return

    if (this.uploadedRefineSerial !== this.vision.refineSerial) {
      this.uploadedRefineSerial = this.vision.refineSerial
      gl.bindTexture(gl.TEXTURE_2D, this.refineTexture)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        this.vision.refineWidth,
        this.vision.refineHeight,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        this.vision.refineBytes as unknown as ArrayBufferView
      )
    }

    this.alphaTarget.bind()
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    // 图像坐标 y 向下，帧缓冲 y 向上
    gl.viewport(x, height - yTop - viewHeight, viewWidth, viewHeight)
    const program = this.copyProgram.use()
    program.texture('uTex', 0, this.refineTexture)
    this.quad.draw(program)

    // 头发蒙版用 MAX 混合叠上去（实测收益有限，默认关闭，见 vision.ts）
    if (ENABLE_HAIR_REFINE && this.uploadHair()) {
      gl.enable(gl.BLEND)
      gl.blendEquation(gl.MAX)
      gl.blendFunc(gl.ONE, gl.ONE)
      const hair = this.copyProgram.use()
      hair.texture('uTex', 0, this.hairTexture)
      this.quad.draw(hair)
      gl.disable(gl.BLEND)
    }

    this.alphaReady = true
    this.maskReady = true
  }

  /**
   * 导向滤波细化 alpha：以原始彩色帧为引导，把 ROI 蒙版的边缘"吸附"到
   * 真实的颜色边界上，得到接近 matting 的发丝级过渡。
   *
   * 6 个 pass：统计量横/纵累计 → 求 a,b → 对 a,b 横/纵平滑 → q = a·I + b
   */
  private applyGuidedFilter(): boolean {
    const gl = this.gl
    if (!this.floatSupported) return false
    if (!this.alphaReady || !this.alphaTarget || !this.gfA || !this.gfB || !this.alphaFinal) {
      return false
    }
    // 半径 3px（13 个采样跨 ±3px）：半径太大会把过渡带拉宽、发丝被背景色渗入
    const radius = 3
    const stepX = radius / 6 / this.width
    const stepY = radius / 6 / this.height

    // 1. 横向统计 [I, p, I*I, I*p]
    this.gfA.bind()
    const sum = this.gfSumProgram.use()
    sum.texture('uGuide', 0, this.srcTexture)
    sum.texture('uAlpha', 1, this.alphaTarget.texture)
    sum.u2f('uStep', stepX, 0)
    this.quad.draw(sum)

    // 2. 纵向统计 → 13×13 盒式和
    this.gfB.bind()
    const sumV = this.gfBoxProgram.use()
    sumV.texture('uAB', 0, this.gfA.texture)
    sumV.u2f('uStep', 0, stepY)
    this.quad.draw(sumV)

    // 3. 由方差/协方差求线性系数
    this.gfA.bind()
    const ab = this.gfAbProgram.use()
    ab.texture('uSums', 0, this.gfB.texture)
    ab.u1f('uEps', 0.0045)
    this.quad.draw(ab)

    // 4/5. 对 a,b 做可分离平滑
    this.gfB.bind()
    const boxH = this.gfBoxProgram.use()
    boxH.texture('uAB', 0, this.gfA.texture)
    boxH.u2f('uStep', stepX, 0)
    this.quad.draw(boxH)

    this.gfA.bind()
    const boxV = this.gfBoxProgram.use()
    boxV.texture('uAB', 0, this.gfB.texture)
    boxV.u2f('uStep', 0, stepY)
    this.quad.draw(boxV)

    // 6. q = a·I + b（和原始蒙版混合，保留发丝的硬细节）
    this.alphaFinal.bind()
    const apply = this.gfApplyProgram.use()
    apply.texture('uABMean', 0, this.gfA.texture)
    apply.texture('uGuide', 1, this.srcTexture)
    apply.texture('uAlphaRaw', 2, this.alphaTarget.texture)
    apply.u1f('uBlend', 0.82)
    this.quad.draw(apply)

    gl.viewport(0, 0, this.width, this.height)
    return true
  }

  /**
   * 绿幕色键：YCbCr 平面距离判定 + 边缘羽化。
   * 逐像素运算，边缘精度只受画面分辨率限制。
   */
  private renderChroma(background: BackgroundSettings): void {
    if (!this.alphaFinal) return
    const gl = this.gl
    const tolerance = Math.min(Math.max(background.tolerance, 0), 100) / 100
    const feather = Math.min(Math.max(background.feather, 0), 100) / 100

    this.alphaFinal.bind()
    const program = this.chromaProgram.use()
    program.texture('uTex', 0, this.srcTexture)
    program.u3f('uKeyColor', ...hexToRgb(background.keyColor))
    program.u1f('uTolerance', 0.02 + tolerance * 0.5)
    program.u1f('uFeather', 0.02 + feather * 0.12)
    this.quad.draw(program)
    gl.viewport(0, 0, this.width, this.height)
  }

  /** 上传头发蒙版，返回是否可用 */
  private uploadHair(): boolean {
    const vision = this.vision
    if (!vision.hairBytes || !vision.refineWidth) return false
    if (this.uploadedHairSerial === vision.hairSerial) return true
    this.uploadedHairSerial = vision.hairSerial
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.hairTexture)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      vision.refineWidth,
      vision.refineHeight,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      vision.hairBytes as unknown as ArrayBufferView
    )
    return true
  }

  /** 把人脸轮廓画成柔边遮罩，限制磨皮/美白只在脸上生效 */
  private updateFaceMask(settings: PipelineSettings): void {
    const face = this.vision.face
    if (!settings.beauty.enabled || !face.points.length || face.weight <= 0.01) return

    const signature = `${face.cx.toFixed(4)}|${face.cy.toFixed(4)}|${face.rx.toFixed(4)}|${face.ry.toFixed(4)}`
    if (signature === this.lastFaceSignature) return
    this.lastFaceSignature = signature

    drawFaceMask(this.faceContext, this.faceCanvas.width, face)

    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.faceTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.faceCanvas)
  }

  /**
   * 妆容遮罩：三张 256² 画布
   * A：R=嘴唇 G=口腔 B=眼下
   * B：R=法令纹 G=鼻梁 B=腮红
   * C：R=眼区 G=眉毛 B=美瞳
   */
  private updateMakeupMasks(): void {
    const metrics = this.vision.metrics
    if (!metrics.valid || this.vision.face.weight <= 0.05) return
    const now = performance.now()
    if (now - this.lastMakeupAt < 80) return
    this.lastMakeupAt = now

    const size = this.makeupCanvasA.width
    drawMakeupMasks(
      this.makeupContextA,
      this.makeupContextB,
      this.makeupContextC,
      size,
      metrics,
      this.vision.face
    )

    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.makeupTextureA)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.makeupCanvasA)
    gl.bindTexture(gl.TEXTURE_2D, this.makeupTextureB)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.makeupCanvasB)
    gl.bindTexture(gl.TEXTURE_2D, this.makeupTextureC)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.makeupCanvasC)
  }

  /** 可分离保边模糊 + 美颜合成 */
  private applyBeauty(beauty: BeautySettings): WebGLTexture {
    const smoothAmount = Math.min(Math.max(beauty.smooth, 0), 100) / 100
    const whiten = Math.min(Math.max(beauty.whiten, 0), 100) / 100
    const rosy = Math.min(Math.max(beauty.rosy, 0), 100) / 100
    const makeup = {
      lipstick: Math.min(Math.max(beauty.lipstick, 0), 100) / 100,
      teeth: Math.min(Math.max(beauty.teeth, 0), 100) / 100,
      blush: Math.min(Math.max(beauty.blush, 0), 100) / 100,
      darkCircle: Math.min(Math.max(beauty.darkCircle, 0), 100) / 100,
      nasolabial: Math.min(Math.max(beauty.nasolabial, 0), 100) / 100,
      contour: Math.min(Math.max(beauty.contour, 0), 100) / 100
    }
    const hasMakeup = Object.values(makeup).some((value) => value > 0)
    if (smoothAmount <= 0 && whiten <= 0 && rosy <= 0 && !hasMakeup) return this.srcTexture

    if (smoothAmount > 0) {
      // 全分辨率两趟。半径拉满到 ~10px：强度上限要够，不然滑到头也"没感觉"
      const radius = 1.8 + smoothAmount * 8.2
      const sigma = 6

      this.smoothH!.bind()
      const horizontal = this.blurProgram.use()
      horizontal.texture('uTex', 0, this.srcTexture)
      horizontal.u2f('uTexel', 1 / this.width, 1 / this.height)
      horizontal.u2f('uDir', 1, 0)
      horizontal.u1f('uRadius', radius)
      horizontal.u1f('uSigma', sigma)
      this.quad.draw(horizontal)

      this.smoothV!.bind()
      const vertical = this.blurProgram.use()
      vertical.texture('uTex', 0, this.smoothH!.texture)
      vertical.u2f('uTexel', 1 / this.width, 1 / this.height)
      vertical.u2f('uDir', 0, 1)
      vertical.u1f('uRadius', radius)
      vertical.u1f('uSigma', sigma)
      this.quad.draw(vertical)
    }

    this.beautyTarget!.bind()
    const program = this.beautyProgram.use()
    program.texture('uSrc', 0, this.srcTexture)
    program.texture('uSmooth', 1, smoothAmount > 0 ? this.smoothV!.texture : this.srcTexture)
    program.texture('uFace', 2, this.faceTexture)
    program.texture('uMakeupA', 3, this.makeupTextureA)
    program.texture('uMakeupB', 4, this.makeupTextureB)
    program.texture('uMakeupC', 5, this.makeupTextureC)
    program.u3f('uLipColor', ...hexToRgb(beauty.lipColor))
    program.u3f('uBlushColor', ...hexToRgb(beauty.blushColor))
    program.u1f('uEyeBright', Math.min(Math.max(beauty.eyeBright, 0), 100) / 100)
    program.u1f('uMatte', Math.min(Math.max(beauty.matte, 0), 100) / 100)
    program.u1f('uBrowTint', Math.min(Math.max(beauty.browTint, 0), 100) / 100)
    program.u3f('uBrowColor', 0.16, 0.11, 0.09)
    program.u1f('uLens', Math.min(Math.max(beauty.lens, 0), 100) / 100)
    program.u3f('uLensColor', 0.24, 0.16, 0.12)
    program.u1f('uSmoothAmount', smoothAmount)
    program.u1f('uWhiten', whiten)
    program.u1f('uRosy', rosy)
    program.u1f('uLipstick', makeup.lipstick)
    program.u1f('uTeeth', makeup.teeth)
    program.u1f('uBlush', makeup.blush)
    program.u1f('uDarkCircle', makeup.darkCircle)
    program.u1f('uNasolabial', makeup.nasolabial)
    program.u1f('uContour', makeup.contour)
    this.quad.draw(program)

    return this.beautyTarget!.texture
  }

  /**
   * 依据人脸关键点构建局部形变基元（最多 12 个）。
   * 每项：中心、半径、缩放系数（正=放大，负=收窄）、平移。
   */
  private buildWarpPrimitives(beauty: BeautySettings): void {
    const primitives = computeWarpPrimitives(this.vision.metrics, this.vision.face, beauty)
    this.warpRect.set(primitives.rect)
    this.warpAmt.set(primitives.amt)
    this.warpCount = primitives.count
  }
  /** 用网格顶点位移做瘦脸形变 */
  private warpTexture(source: WebGLTexture, target: RenderTarget, slim: number): WebGLTexture {
    const face = this.vision.face
    target.bind()
    const program = this.warpProgram.use()
    program.texture('uTex', 0, source)
    program.u2f('uFaceCenter', face.cx, face.cy)
    program.u2f('uFaceRadius', face.rx, face.ry)
    program.u1f('uSlim', slim)
    program.u1i('uWarpCount', this.warpCount)
    program.u4fv('uWarpRect', this.warpRect)
    program.u4fv('uWarpAmt', this.warpAmt)
    this.grid.draw(program)
    return target.texture
  }

  private renderBlurredBackground(amount: number): void {
    const blur = Math.min(Math.max(amount, 0), 100) / 100
    const radius = 0.8 + blur * 3.4

    this.bgA!.bind()
    const horizontal = this.gaussProgram.use()
    horizontal.texture('uTex', 0, this.srcTexture)
    horizontal.u2f('uTexel', 1 / this.width, 1 / this.height)
    horizontal.u2f('uDir', 1, 0)
    horizontal.u1f('uRadius', radius)
    this.quad.draw(horizontal)

    this.bgB!.bind()
    const vertical = this.gaussProgram.use()
    vertical.texture('uTex', 0, this.bgA!.texture)
    vertical.u2f('uTexel', 1 / this.bgA!.width, 1 / this.bgA!.height)
    vertical.u2f('uDir', 0, 1)
    vertical.u1f('uRadius', radius)
    this.quad.draw(vertical)
  }

  dispose(): void {
    // 推理实例是全局共享的（模型只加载一次），这里不销毁
    this.smoothH?.dispose()
    this.smoothV?.dispose()
    this.beautyTarget?.dispose()
    this.warpTarget?.dispose()
    this.warpMaskTarget?.dispose()
    this.alphaTarget?.dispose()
    this.bgA?.dispose()
    this.bgB?.dispose()
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value
  const int = parseInt(full, 16)
  if (Number.isNaN(int)) return [0.12, 0.16, 0.22]
  return [((int >> 16) & 255) / 255, ((int >> 8) & 255) / 255, (int & 255) / 255]
}
