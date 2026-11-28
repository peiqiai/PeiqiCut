/** 摄像头处理管线的全部 GLSL ES 3.0 着色器 */

/** 直接按 UV 采样（配合形变顶点着色器把画面真正搬过去） */export const SAMPLE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uTex;
void main() {
  vec4 color = texture(uTex, vUV);
  fragColor = vec4(color.rgb, 1.0);
}`

/** 单通道采样（形变后的蒙版保留 alpha 无关数据） */
export const SAMPLE_MASK_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uTex;
void main() {
  float value = texture(uTex, vUV).r;
  fragColor = vec4(value, value, value, 1.0);
}`

/** 全屏三角形顶点着色器 */
export const QUAD_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUV;
void main() {
  vUV = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

/**
 * 瘦脸网格顶点着色器。
 * 在“图像坐标系”（y 向下）里围绕人脸椭圆做径向外扩采样，
 * 输出画面里的人脸即被横向收紧；椭圆外不受影响。
 */
export const WARP_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUV;

uniform vec2 uFaceCenter;
uniform vec2 uFaceRadius;
uniform float uSlim;

// 局部形变基元：眼眶、瞳孔、鼻翼、嘴、嘴角、下巴、额头、整脸……
// rect.xy = 中心（图像坐标），rect.zw = 半径；amt.xy = 缩放，amt.zw = 平移
uniform int uWarpCount;
uniform vec4 uWarpRect[24];
uniform vec4 uWarpAmt[24];

void main() {
  vec2 uv = aPos * 0.5 + 0.5;
  vec2 p = vec2(uv.x, 1.0 - uv.y);

  for (int i = 0; i < 24; i++) {
    if (i >= uWarpCount) break;
    vec4 rect = uWarpRect[i];
    vec4 amt = uWarpAmt[i];
    if (abs(amt.x) + abs(amt.y) + abs(amt.z) + abs(amt.w) < 1e-5) continue;

    vec2 d = (p - rect.xy) / max(rect.zw, vec2(1e-4));
    float rho = dot(d, d);
    if (rho > 6.0) continue;
    float fall = exp(-rho * 1.7);

    // 采样点向中心收 => 内容放大；向外散 => 内容收窄
    p.x -= d.x * rect.z * fall * amt.x;
    p.y -= d.y * rect.w * fall * amt.y;
    p.x += amt.z * fall * rect.z;
    p.y += amt.w * fall * rect.w;
  }

  // 轮廓环带瘦脸（与五官形变叠加）
  vec2 d2 = (p - uFaceCenter) / max(uFaceRadius, vec2(1e-4));
  float rho2 = dot(d2, d2);
  float band = exp(-pow((rho2 - 0.92) / 0.58, 2.0));
  float side = smoothstep(0.10, 0.85, abs(d2.x));
  float jaw = smoothstep(-0.35, 0.75, d2.y);
  float amount = uSlim * 0.3 * band * (0.32 + 0.68 * side) * (0.42 + 0.58 * jaw);
  vec2 delta = p - uFaceCenter;
  delta.x *= 1.0 + amount;
  delta.y *= 1.0 + amount * 0.12;
  p = uFaceCenter + delta;

  vUV = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

/**
 * 保边磨皮（可分离，全分辨率）。
 * 权重同时看空间距离和颜色距离（不只是亮度），
 * 这样跨过眼镜框、眉毛、嘴唇这类色差边界时不会被抹平。
 */
export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform vec2 uDir;
uniform float uRadius;
uniform float uSigma;

void main() {
  vec3 center = texture(uTex, vUV).rgb;
  vec3 acc = center * 1.5;
  float wsum = 1.5;

  for (int i = 1; i <= 6; i++) {
    float fi = float(i);
    float spatial = exp(-(fi * fi) / 20.0);
    vec2 offset = uDir * uTexel * uRadius * (fi / 6.0);
    vec3 a = texture(uTex, vUV + offset).rgb;
    vec3 b = texture(uTex, vUV - offset).rgb;
    float wa = exp(-pow(length(a - center) * uSigma, 2.0));
    float wb = exp(-pow(length(b - center) * uSigma, 2.0));
    acc += (a * wa + b * wb) * spatial;
    wsum += (wa + wb) * spatial;
  }
  fragColor = vec4(acc / wsum, 1.0);
}`

/** 背景虚化专用高斯模糊（低分辨率下跑，追求平滑） */
export const GAUSS_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform vec2 uDir;
uniform float uRadius;

void main() {
  vec3 acc = texture(uTex, vUV).rgb * 0.2270270270;
  float weights[4] = float[4](0.1945945946, 0.1216216216, 0.0540540541, 0.0162162162);
  for (int i = 0; i < 4; i++) {
    float fi = float(i + 1);
    vec2 offset = uDir * uTexel * uRadius * fi;
    acc += texture(uTex, vUV + offset).rgb * weights[i];
    acc += texture(uTex, vUV - offset).rgb * weights[i];
  }
  fragColor = vec4(acc, 1.0);
}`

/**
 * 美颜合成：磨皮 + 美白 + 红润。
 * 肤色概率 × 人脸椭圆遮罩决定作用范围，避免糊到头发/眼睛/嘴唇。
 */
export const BEAUTY_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uSrc;
uniform sampler2D uSmooth;
uniform sampler2D uFace;
uniform float uSmoothAmount;
uniform float uWhiten;
uniform float uRosy;
// 妆容遮罩：R=嘴唇 G=口腔(牙齿) B=眼下 A=腮红
uniform sampler2D uMakeupA;
// 妆容遮罩二：R=法令纹 G=鼻梁 B=额头 A=下巴
uniform sampler2D uMakeupB;
// R=眼睛区域（亮眼用）
uniform sampler2D uMakeupC;
uniform vec3 uLipColor;
uniform vec3 uBlushColor;
uniform float uEyeBright;
uniform float uMatte;
uniform float uBrowTint;
uniform vec3 uBrowColor;
uniform float uLens;
uniform vec3 uLensColor;
uniform float uLipstick;
uniform float uTeeth;
uniform float uBlush;
uniform float uDarkCircle;
uniform float uNasolabial;
uniform float uContour;

float skinProbability(vec3 c) {
  // 用"暖色 + 饱和度 + 亮度"三重软门限，比固定 YCbCr 窗口更宽容：
  // 过曝的皮肤饱和度很低，固定窗口会把整张脸判成非皮肤
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  float maxc = max(c.r, max(c.g, c.b));
  float minc = min(c.r, min(c.g, c.b));
  float sat = (maxc - minc) / max(maxc, 1e-3);

  float warm = smoothstep(-0.02, 0.06, c.r - c.b);       // 红多于蓝
  float satGate = 1.0 - smoothstep(0.45, 0.72, sat);     // 过饱和（嘴唇/腮红）弱化
  float darkGate = smoothstep(0.10, 0.26, luma);         // 压掉眉毛/睫毛/镜框
  return clamp(warm * satGate * darkGate, 0.0, 1.0);
}

void main() {
  vec3 base = texture(uSrc, vUV).rgb;
  vec3 smoothColor = texture(uSmooth, vUV).rgb;
  float face = texture(uFace, vUV).r;
  // 肤色门限只作为"区域权重"，不做硬裁剪：中心区域保留 45% 兜底，
  // 免得高光/偏色处突然失效，出现一块块没磨到的皮肤
  float skin = face * mix(0.45, 1.0, skinProbability(base));

  // 磨皮
  vec3 color = mix(base, smoothColor, clamp(uSmoothAmount, 0.0, 1.0) * skin);

  float lum = dot(color, vec3(0.299, 0.587, 0.114));

  // 美白：向白色做乘性提亮（不会像加法那样把皮肤推到死白），中间调最明显
  float midMask = 1.0 - pow(abs(lum - 0.5) * 2.0, 2.0);
  color += (vec3(1.0) - color) * (0.28 * uWhiten * skin * midMask);

  // 红润：向暖粉偏移，暗部更明显
  vec3 rosyColor = vec3(1.0, 0.78, 0.76);
  color = mix(color, rosyColor, uRosy * 0.22 * skin * (1.0 - lum));

  // ---- 妆容 ----
  vec4 mkA = texture(uMakeupA, vUV);
  vec4 mkB = texture(uMakeupB, vUV);
  float lips = mkA.r;
  float innerMouth = mkA.g;
  float underEye = mkA.b;
  float nasolabial = mkB.r;
  float noseBridge = mkB.g;
  float cheek = mkB.b;

  float curLum = dot(color, vec3(0.299, 0.587, 0.114));

  // 口红：保留唇部明暗，只上色
  color = mix(color, uLipColor * (0.55 + 0.95 * curLum), clamp(uLipstick, 0.0, 1.0) * lips * 0.9);
  curLum = dot(color, vec3(0.299, 0.587, 0.114));

  // 白牙：口腔区域里挑亮点（牙齿）去黄提白，避免把舌头也刷白
  float tooth = smoothstep(0.40, 0.72, curLum);
  color = mix(color, vec3(1.0) * (curLum * 0.25 + 0.78), clamp(uTeeth, 0.0, 1.0) * innerMouth * tooth);
  curLum = dot(color, vec3(0.299, 0.587, 0.114));

  // 腮红
  color = mix(color, uBlushColor, clamp(uBlush, 0.0, 1.0) * cheek * 0.34 * (0.45 + 0.55 * skin));

  // 黑眼圈：提亮 + 轻微去紫
  float dc = clamp(uDarkCircle, 0.0, 1.0) * underEye;
  color += (vec3(1.0) - color) * dc * 0.26;
  color.b += dc * 0.03;

  // 法令纹：局部平化 + 提亮
  float nl = clamp(uNasolabial, 0.0, 1.0) * nasolabial;
  color = mix(color, smoothColor, nl * 0.75);
  color += (vec3(1.0) - color) * nl * 0.12;

  // 画眉：加深眉毛区域
  float browArea = texture(uMakeupC, vUV).g;
  color = mix(color, uBrowColor, clamp(uBrowTint, 0.0, 1.0) * browArea * 0.55);

  // 美瞳：虹膜上色，但保留高光（眼神光）
  float lensArea = texture(uMakeupC, vUV).b;
  float spec = smoothstep(0.70, 0.95, dot(color, vec3(0.299, 0.587, 0.114)));
  color = mix(color, uLensColor * (0.45 + 0.8 * curLum), clamp(uLens, 0.0, 1.0) * lensArea * (1.0 - spec) * 0.85);

  // 亮眼：眼区提亮 + 轻微加对比（眼白更白、眼神更亮）
  float eyeArea = texture(uMakeupC, vUV).r;
  float eb = clamp(uEyeBright, 0.0, 1.0) * eyeArea;
  color += (vec3(1.0) - color) * eb * 0.28;
  color = mix(color, (color - 0.5) * 1.12 + 0.5, eb * 0.5);

  // 去油光：压掉高光区的镜面反射
  float shine = smoothstep(0.70, 0.95, dot(color, vec3(0.299, 0.587, 0.114))) * skin;
  color -= color * shine * clamp(uMatte, 0.0, 1.0) * 0.38;

  // 立体：鼻梁/下巴提亮，颧骨外侧压暗
  float ct = clamp(uContour, 0.0, 1.0);
  color += (vec3(1.0) - color) * ct * noseBridge * 0.34;
  color += (vec3(1.0) - color) * ct * cheek * 0.06;

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}`

/**
 * 最终合成：人物（已美颜/已变形）与背景按蒙版混合。
 * uMode: 0 原背景不处理 / 1 虚化 / 2 纯色 / 3 图片
 */
export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uPerson;
uniform sampler2D uMask;
uniform sampler2D uBackground;
uniform int uMode;
uniform vec3 uColor;
uniform vec2 uBgScale;
uniform vec2 uBgOffset;
uniform vec2 uMaskTexel;
uniform float uFeatherLow;
uniform float uFeatherHigh;
uniform vec3 uKeyColor;
uniform float uDespill;
uniform float uMaskBias;
// 全局滤镜：0 原图 1 冷白 2 奶油 3 复古 4 胶片 5 黑白
uniform int uFilter;
uniform float uFilterStrength;
uniform float uPreviewZoom;

vec2 contentUV(vec2 uv) {
  float z = clamp(uPreviewZoom, 1.0, 2.5);
  return clamp((uv - 0.5) / z + 0.5, vec2(0.001), vec2(0.999));
}

/** 3×3 高斯：把 256×256 的蒙版放大到 720p 后的锯齿抹平 */
float sampleMask(vec2 uv) {
  vec2 t = uMaskTexel;
  float sum = 0.0;
  sum += texture(uMask, uv + vec2(-t.x, -t.y)).r * 0.0625;
  sum += texture(uMask, uv + vec2(0.0, -t.y)).r * 0.125;
  sum += texture(uMask, uv + vec2(t.x, -t.y)).r * 0.0625;
  sum += texture(uMask, uv + vec2(-t.x, 0.0)).r * 0.125;
  sum += texture(uMask, uv).r * 0.25;
  sum += texture(uMask, uv + vec2(t.x, 0.0)).r * 0.125;
  sum += texture(uMask, uv + vec2(-t.x, t.y)).r * 0.0625;
  sum += texture(uMask, uv + vec2(0.0, t.y)).r * 0.125;
  sum += texture(uMask, uv + vec2(t.x, t.y)).r * 0.0625;
  return sum;
}

void main() {
  vec2 uv = contentUV(vUV);
  vec3 person = texture(uPerson, uv).rgb;

  // 绿幕模式下做去溢色（despill）：把键色通道压到另外两个通道的均值
  if (uDespill > 0.0) {
    vec3 key = uKeyColor;
    if (key.g >= key.r && key.g >= key.b) {
      person.g = min(person.g, mix(person.g, (person.r + person.b) * 0.5, uDespill));
    } else if (key.b >= key.r && key.b >= key.g) {
      person.b = min(person.b, mix(person.b, (person.r + person.g) * 0.5, uDespill));
    } else {
      person.r = min(person.r, mix(person.r, (person.g + person.b) * 0.5, uDespill));
    }
  }

  if (uMode == 0) {
    fragColor = vec4(person, 1.0);
    return;
  }

  float mask = sampleMask(uv);
  // 轻微收边：抵消分割蒙版外沿那圈背景色，减轻“贴纸感”
  float alpha = smoothstep(uFeatherLow, uFeatherHigh, mask - uMaskBias);

  // 透明背景：只输出人物，alpha 交给窗口合成（预乘，避免边缘发亮）
  if (uMode == 4) {
    fragColor = vec4(person * alpha, alpha);
    return;
  }

  vec3 background;
  if (uMode == 2) {
    background = uColor;
  } else {
    vec2 bgUv = uv * uBgScale + uBgOffset;
    background = texture(uBackground, clamp(bgUv, vec2(0.001), vec2(0.999))).rgb;
  }

  // 边缘做一点色温贴合，减轻“人贴在背景上”的割裂感
  vec3 result = mix(background, person, alpha);
  vec3 original = result;

  // ---- 全局滤镜（人像与背景一起调色）----
  if (uFilter == 1) {
    // 冷白：轻微去饱和 + 提亮 + 冷调
    float l = dot(result, vec3(0.299, 0.587, 0.114));
    result = mix(vec3(l), result, 0.88);
    result = result * 1.06 + vec3(0.0, 0.008, 0.022);
  } else if (uFilter == 2) {
    // 奶油：暖调 + 抬黑位 + 降对比
    result = mix(result, vec3(1.0, 0.95, 0.90), 0.12);
    result = result * 0.94 + 0.05;
  } else if (uFilter == 3) {
    // 复古：棕调 + 降饱和
    float l = dot(result, vec3(0.299, 0.587, 0.114));
    result = mix(vec3(l), result, 0.72);
    result *= vec3(1.10, 0.96, 0.80);
    result += vec3(0.03, 0.015, 0.0);
  } else if (uFilter == 4) {
    // 胶片：青绿暗部 + 橙暖高光（分离色调）
    float l = dot(result, vec3(0.299, 0.587, 0.114));
    vec3 shadowTint = vec3(0.90, 1.02, 1.06);
    vec3 highTint = vec3(1.06, 1.01, 0.93);
    result *= mix(shadowTint, highTint, smoothstep(0.15, 0.85, l));
    result = mix(vec3(l), result, 0.9);
  } else if (uFilter == 5) {
    // 黑白：灰度 + 提对比
    float l = dot(result, vec3(0.299, 0.587, 0.114));
    l = clamp((l - 0.5) * 1.18 + 0.5, 0.0, 1.0);
    result = vec3(l);
  }

  result = mix(original, result, clamp(uFilterStrength, 0.0, 1.0));
  fragColor = vec4(clamp(result, 0.0, 1.0), 1.0);
}`

/**
 * 导向滤波（guided filter）第 1 步：沿一个方向累计
 * [I, p, I*I, I*p] 的窗口和。I 取引导图亮度，p 是待细化 alpha。
 * 两次（横 + 纵）即得到 13×13 的盒式和。
 */
export const GF_SUM_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uGuide;
uniform sampler2D uAlpha;
uniform vec2 uStep;

void main() {
  float sumI = 0.0;
  float sumP = 0.0;
  float sumII = 0.0;
  float sumIP = 0.0;
  for (int i = -6; i <= 6; i++) {
    vec2 uv = vUV + uStep * float(i);
    float I = dot(texture(uGuide, uv).rgb, vec3(0.299, 0.587, 0.114));
    float p = texture(uAlpha, uv).r;
    sumI += I;
    sumP += p;
    sumII += I * I;
    sumIP += I * p;
  }
  fragColor = vec4(sumI, sumP, sumII, sumIP);
}`

/** 导向滤波第 2 步：由均值/方差算出线性系数 a、b */
export const GF_AB_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uSums;
uniform float uEps;

void main() {
  vec4 s = texture(uSums, vUV);
  float inv = 1.0 / 169.0;              // 13 x 13
  float mI = s.x * inv;
  float mP = s.y * inv;
  float mII = s.z * inv;
  float mIP = s.w * inv;
  float variance = mII - mI * mI;
  float covariance = mIP - mI * mP;
  float a = covariance / (variance + uEps);
  float b = mP - a * mI;
  fragColor = vec4(a, b, 0.0, 1.0);
}`

/** 导向滤波第 3 步：四通道可分离盒式和（既可平滑统计量，也可平滑 a/b） */
export const GF_BOX_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uAB;
uniform vec2 uStep;

void main() {
  vec4 acc = vec4(0.0);
  for (int i = -6; i <= 6; i++) {
    acc += texture(uAB, vUV + uStep * float(i));
  }
  fragColor = acc;
}`

/** 导向滤波第 4 步：q = a * I + b，再和原始蒙版混合，避免过度柔化 */
export const GF_APPLY_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uABMean;
uniform sampler2D uGuide;
uniform sampler2D uAlphaRaw;
uniform float uBlend;

void main() {
  vec2 ab = texture(uABMean, vUV).xy / 169.0;
  float I = dot(texture(uGuide, vUV).rgb, vec3(0.299, 0.587, 0.114));
  float guided = clamp(ab.x * I + ab.y, 0.0, 1.0);
  float raw = texture(uAlphaRaw, vUV).r;
  float q = mix(raw, guided, uBlend);
  fragColor = vec4(q, q, q, 1.0);
}`

/**
 * 绿幕抠像（chroma key）。
 *
 * 用 YCbCr 的 Cb/Cr 平面算与键色的距离：亮度变化不影响判定，
 * 阴影/褶皱的绿布也能一并抠掉。距离越近越透明。
 */
export const CHROMA_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec3 uKeyColor;
uniform float uTolerance;
uniform float uFeather;

vec2 chromaOf(vec3 c) {
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  float cb = (c.b - y) * 0.564 + 0.5;
  float cr = (c.r - y) * 0.713 + 0.5;
  return vec2(cb, cr);
}

void main() {
  vec3 color = texture(uTex, vUV).rgb;
  float dist = distance(chromaOf(color), chromaOf(uKeyColor));
  // 距离小于容差 => 判定为背景（alpha 0）
  float alpha = smoothstep(uTolerance, uTolerance + max(uFeather, 0.001), dist);
  fragColor = vec4(alpha, alpha, alpha, 1.0);
}`
