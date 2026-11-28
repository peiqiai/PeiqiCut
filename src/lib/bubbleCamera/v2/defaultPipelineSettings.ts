import type { BackgroundSettings, BeautySettings, PipelineSettings } from "./native/pipeline";

/** Peiqi camera defaults — native v2 bubble uses the same capability model. */
export const DEFAULT_BEAUTY: BeautySettings = {
	enabled: true,
	smooth: 45,
	whiten: 20,
	rosy: 12,
	slim: 30,
	bigEye: 0,
	pupil: 0,
	noseSlim: 0,
	noseWing: 0,
	mouthWidth: 0,
	mouthShape: 0,
	smile: 0,
	chin: 0,
	smallFace: 0,
	smallHead: 0,
	forehead: 0,
	lipstick: 0,
	teeth: 0,
	blush: 0,
	darkCircle: 0,
	nasolabial: 0,
	contour: 0,
	eyeBright: 0,
	matte: 0,
	eyeSpacing: 0,
	lipUpper: 0,
	lipLower: 0,
	philtrum: 0,
	brow: 0,
	browTint: 0,
	lens: 0,
	filterStrength: 100,
	lipColor: "#c81e3a",
	blushColor: "#f2808a",
};

export const DEFAULT_BACKGROUND: BackgroundSettings = {
	mode: "blur",
	keyer: "ai",
	keyColor: "#00b140",
	tolerance: 30,
	despill: true,
	blur: 55,
	color: "#1f2937",
	image: "",
	video: "",
	feather: 40,
	refineEdges: true,
};

export function createDefaultHudPipelineSettings(): PipelineSettings {
	return {
		beauty: { ...DEFAULT_BEAUTY },
		background: { ...DEFAULT_BACKGROUND },
		filter: 0,
		filterStrength: 100,
		previewZoom: 1,
	};
}

export const PEIQI_FEATURE_MANIFEST = [
	"美颜：磨皮 / 美白 / 红润",
	"塑形：瘦脸 / 大眼 / 瞳孔 / 瘦鼻 / 鼻翼 / 嘴型 / 微笑 / 下巴 / 小脸 / 小头 / 额头",
	"妆容：口红 / 白牙 / 腮红 / 黑眼圈 / 法令纹 / 立体 / 亮眼 / 去油光 / 眼距 / 唇厚 / 人中 / 眉型 / 美瞳",
	"抠像：AI 人物分割（ROI 精修 + 导向滤波羽化）",
	"抠像：绿幕色键（YCbCr 容差 + 去溢色）",
	"背景：虚化 / 纯色 / 图片 / 视频 / 透明",
	"全局滤镜 0–5 + 强度",
	"MediaPipe：自拍分割 + 人脸关键点（478 点塑形/妆容）",
	"可选头发分割 refine（默认关，与 Peiqi 一致）",
] as const;