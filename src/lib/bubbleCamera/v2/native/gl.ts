/**
 * 轻量 WebGL2 封装：程序、纹理、帧缓冲、全屏三角与网格。
 * 只服务摄像头处理管线，不做通用引擎。
 */
export type GL = WebGL2RenderingContext

/** 创建 WebGL2 上下文（禁用抗锯齿/深度，省带宽） */
export function createGL(canvas: HTMLCanvasElement): GL {
  const gl = canvas.getContext('webgl2', {
    // 开启 alpha：抠像后可以让人物之外的地方透出桌面（透明背景模式）
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    // 透明模式下输出预乘颜色，这里保持与之一致
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance'
  }) as GL | null
  if (!gl) throw new Error('当前设备不支持 WebGL2')
  // 导向滤波要往 RGBA16F 目标里渲染，必须先启用浮点颜色缓冲扩展，
  // 否则 framebuffer 不完整（GL_INVALID_FRAMEBUFFER_OPERATION）
  gl.getExtension('EXT_color_buffer_float')
  gl.getExtension('EXT_color_buffer_half_float')
  gl.getExtension('OES_texture_float_linear')
  // 视频/图片/画布统一按“图像坐标”采样，避免各处理阶段反复上下翻转
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  return gl
}

function compile(gl: GL, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader)
    gl.deleteShader(shader)
    throw new Error(`着色器编译失败: ${log}`)
  }
  return shader
}

export class ShaderProgram {
  private readonly gl: GL
  readonly program: WebGLProgram
  private readonly locations = new Map<string, WebGLUniformLocation | null>()

  constructor(gl: GL, vertexSource: string, fragmentSource: string) {
    this.gl = gl
    const vs = compile(gl, gl.VERTEX_SHADER, vertexSource)
    const fs = compile(gl, gl.FRAGMENT_SHADER, fragmentSource)
    const program = gl.createProgram()!
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program)
      gl.deleteProgram(program)
      throw new Error(`着色器链接失败: ${log}`)
    }
    this.program = program
  }

  use(): this {
    this.gl.useProgram(this.program)
    return this
  }

  private loc(name: string): WebGLUniformLocation | null {
    if (!this.locations.has(name)) {
      this.locations.set(name, this.gl.getUniformLocation(this.program, name))
    }
    return this.locations.get(name)!
  }

  u1f(name: string, v: number): this {
    this.gl.uniform1f(this.loc(name), v)
    return this
  }

  u1i(name: string, v: number): this {
    this.gl.uniform1i(this.loc(name), v)
    return this
  }

  u2f(name: string, x: number, y: number): this {
    this.gl.uniform2f(this.loc(name), x, y)
    return this
  }

  u3f(name: string, x: number, y: number, z: number): this {
    this.gl.uniform3f(this.loc(name), x, y, z)
    return this
  }

  /** 上传 vec4 数组（形变基元用） */
  u4fv(name: string, data: Float32Array): this {
    const location = this.loc(name)
    if (location) this.gl.uniform4fv(location, data)
    return this
  }

  /** 绑定纹理到指定纹理单元 */
  texture(name: string, unit: number, texture: WebGLTexture): this {
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(this.loc(name), unit)
    return this
  }
}

/** 离屏渲染目标：纹理 + 帧缓冲 */
export class RenderTarget {
  private readonly gl: GL
  private readonly internalFormat: number
  private readonly format: number
  private readonly type: number
  texture: WebGLTexture
  framebuffer: WebGLFramebuffer
  width: number
  height: number

  constructor(
    gl: GL,
    width: number,
    height: number,
    internalFormat: number = gl.RGBA8,
    format: number = gl.RGBA,
    type: number = gl.UNSIGNED_BYTE
  ) {
    this.gl = gl
    this.internalFormat = internalFormat
    this.format = format
    this.type = type
    this.width = Math.max(1, Math.floor(width))
    this.height = Math.max(1, Math.floor(height))
    this.texture = gl.createTexture()!
    this.framebuffer = gl.createFramebuffer()!
    this.allocate()
  }

  private allocate(): void {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      this.internalFormat,
      this.width,
      this.height,
      0,
      this.format,
      this.type,
      null
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width))
    const h = Math.max(1, Math.floor(height))
    if (w === this.width && h === this.height) return
    this.width = w
    this.height = h
    this.allocate()
  }

  bind(): void {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer)
    gl.viewport(0, 0, this.width, this.height)
  }

  dispose(): void {
    const gl = this.gl
    gl.deleteTexture(this.texture)
    gl.deleteFramebuffer(this.framebuffer)
  }
}

/** 创建一张可直接用于采样的纹理 */
export function createTexture(gl: GL, filter: number = gl.LINEAR): WebGLTexture {
  const texture = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return texture
}

/** 全屏三角形（比两个三角形更省） */
export class FullscreenTriangle {
  private readonly gl: GL
  private readonly vao: WebGLVertexArrayObject
  private readonly buffer: WebGLBuffer

  constructor(gl: GL) {
    this.gl = gl
    this.vao = gl.createVertexArray()!
    this.buffer = gl.createBuffer()!
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)
  }

  draw(program: ShaderProgram): void {
    const gl = this.gl
    program.use()
    gl.bindVertexArray(this.vao)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindVertexArray(null)
  }

  dispose(): void {
    this.gl.deleteBuffer(this.buffer)
    this.gl.deleteVertexArray(this.vao)
  }
}

/**
 * 可形变网格：用于瘦脸这类顶点位移变形。
 * 顶点按 UV 空间等距排布，位移在顶点着色器里计算。
 */
export class WarpGrid {
  private readonly gl: GL
  private readonly vao: WebGLVertexArrayObject
  private readonly positionBuffer: WebGLBuffer
  private readonly indexBuffer: WebGLBuffer
  private readonly indexCount: number

  constructor(gl: GL, columns = 32, rows = 20) {
    this.gl = gl
    const vertices: number[] = []
    for (let y = 0; y <= rows; y++) {
      for (let x = 0; x <= columns; x++) {
        // -1..1 的裁剪空间坐标
        vertices.push((x / columns) * 2 - 1, (y / rows) * 2 - 1)
      }
    }
    const indices: number[] = []
    const stride = columns + 1
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const a = y * stride + x
        const b = a + 1
        const c = a + stride
        const d = c + 1
        indices.push(a, b, c, b, d, c)
      }
    }
    this.indexCount = indices.length

    this.vao = gl.createVertexArray()!
    this.positionBuffer = gl.createBuffer()!
    this.indexBuffer = gl.createBuffer()!
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW)
    gl.bindVertexArray(null)
  }

  draw(program: ShaderProgram): void {
    const gl = this.gl
    program.use()
    gl.bindVertexArray(this.vao)
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0)
    gl.bindVertexArray(null)
  }

  dispose(): void {
    this.gl.deleteBuffer(this.positionBuffer)
    this.gl.deleteBuffer(this.indexBuffer)
    this.gl.deleteVertexArray(this.vao)
  }
}
