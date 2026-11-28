export type ZoomDepth = 1 | 2 | 3 | 4 | 5 | 6;

export interface ZoomFocus {
	cx: number; // normalized horizontal center (0-1)
	cy: number; // normalized vertical center (0-1)
}

export type ZoomMode = "auto" | "manual";

export interface ZoomRegion {
	id: string;
	startMs: number;
	endMs: number;
	depth: ZoomDepth;
	focus: ZoomFocus;
	mode?: ZoomMode;
}

export interface CursorTelemetryPoint {
	timeMs: number;
	cx: number;
	cy: number;
	pressure?: number;
	interactionType?:
		| "move"
		| "click"
		| "double-click"
		| "right-click"
		| "middle-click"
		| "mouseup";
	cursorType?:
		| "arrow"
		| "text"
		| "pointer"
		| "crosshair"
		| "open-hand"
		| "closed-hand"
		| "resize-ew"
		| "resize-ns"
		| "not-allowed";
}

export interface CursorVisualSettings {
	size: number;
	smoothing: number;
	motionBlur: number;
	clickBounce: number;
	clickBounceDuration: number;
	clickEffect: CursorClickEffectStyle;
	clickEffectColor: string;
	clickEffectScale: number;
	clickEffectOpacity: number;
	clickEffectDurationMs: number;
	sway: number;
	style: CursorStyle;
}

export type CursorStyle =
	| "macos"
	| "tahoe"
	| "tahoe-inverted"
	| "windows11"
	| "dot"
	| "figma"
	| (string & {});
export const DEFAULT_CURSOR_STYLE: CursorStyle = "tahoe";

export type CursorClickEffectStyle = "none" | "spotlight" | "ripple" | "echo";
export const DEFAULT_CURSOR_CLICK_EFFECT: CursorClickEffectStyle = "none";
export const DEFAULT_CURSOR_CLICK_EFFECT_COLOR = "#2563EB";
export const DEFAULT_CURSOR_CLICK_EFFECT_SCALE = 1;
export const DEFAULT_CURSOR_CLICK_EFFECT_OPACITY = 1;
export const DEFAULT_CURSOR_CLICK_EFFECT_DURATION_MS = 600;

export function normalizeCursorClickEffectStyle(
	value: unknown,
	fallback: CursorClickEffectStyle = DEFAULT_CURSOR_CLICK_EFFECT,
): CursorClickEffectStyle {
	if (value === "burst") {
		return "echo";
	}

	return value === "none" || value === "spotlight" || value === "ripple" || value === "echo"
		? value
		: fallback;
}

export function normalizeCursorClickEffectColor(
	value: unknown,
	fallback: string = DEFAULT_CURSOR_CLICK_EFFECT_COLOR,
): string {
	if (typeof value !== "string") {
		return fallback;
	}

	const trimmed = value.trim();
	if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
		return fallback;
	}

	if (trimmed.length === 4) {
		const [red, green, blue] = trimmed.slice(1).split("");
		return `#${red}${red}${green}${green}${blue}${blue}`.toUpperCase();
	}

	return trimmed.toUpperCase();
}

export type EditorEffectSection =
	| "scene"
	| "music"
	| "cursor"
	| "captions"
	| "caption"
	| "webcam"
	| "settings"
	| "zoom"
	| "frame"
	| "crop"
	| "extensions"
	| "clip"
	| "audio"
	| "transitions"
	| "webcamLayout"
	| `ext:${string}`;

export type ZoomTransitionEasing = "recordly" | "glide" | "smooth" | "snappy" | "linear";

export type WebcamCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type WebcamPositionPreset =
	| WebcamCorner
	| "top-center"
	| "center-left"
	| "center"
	| "center-right"
	| "bottom-center"
	| "custom";

export interface WebcamOverlaySettings {
	enabled: boolean;
	sourcePath: string | null;
	timeOffsetMs: number;
	mirror: boolean;
	cropRegion: CropRegion;
	corner: WebcamCorner;
	positionPreset: WebcamPositionPreset;
	positionX: number;
	positionY: number;
	size: number;
	width: number;
	height: number;
	reactToZoom: boolean;
	roundness: number;
	/** Legacy pixel value retained only while loading older projects. */
	cornerRadius?: number;
	shadow: number;
	margin: number;
	/** 0 = off, 1 = strongest skin smoothing. */
	beautySmoothing?: number;
	/** 1 = unchanged. */
	beautyBrightness?: number;
	/** 1 = unchanged. */
	beautySaturation?: number;
	/** 0 = off, 1 = strongest background blur inside the bubble. */
	backdropBlur?: number;
	/** none = keep the frame, chroma = key out the backdrop colour. */
	keyerMode?: "none" | "chroma";
	chromaColor?: string;
	chromaSimilarity?: number;
	chromaSmoothness?: number;
	chromaSpill?: number;
	/** Solid colour shown where the key removed the backdrop. */
	keyerBackground?: string;
	/** Image drawn behind the subject instead of the solid colour. */
	keyerBackgroundImage?: string | null;
	/** Looping video drawn behind the subject; wins over the image when set. */
	keyerBackgroundVideo?: string | null;
}

/** How screen capture and webcam are composed during a timeline region (PeiCut-style). */
export type WebcamLayoutMode = "overlay" | "screenOnly" | "cameraOnly" | "split" | "custom";

export interface WebcamLayoutRegionLayoutOverride {
	positionPreset?: WebcamPositionPreset;
	positionX?: number;
	positionY?: number;
	size?: number;
	width?: number;
	height?: number;
}

export interface WebcamLayoutRegion {
	id: string;
	startMs: number;
	endMs: number;
	mode: WebcamLayoutMode;
	layout?: WebcamLayoutRegionLayoutOverride;
}

export const DEFAULT_WEBCAM_LAYOUT_MODE: WebcamLayoutMode = "overlay";

export const DEFAULT_CURSOR_SIZE = 3.0;
export const DEFAULT_CURSOR_SMOOTHING = 0.67;
export const DEFAULT_CURSOR_MOTION_BLUR = 0.6;
export const DEFAULT_CURSOR_CLICK_BOUNCE = 2;
export const DEFAULT_CURSOR_CLICK_BOUNCE_DURATION = 350;
export const DEFAULT_CURSOR_SWAY = 0.4;
export const DEFAULT_ZOOM_SMOOTHNESS = 0.5;
export const DEFAULT_ZOOM_MOTION_BLUR = 0.35;
export interface ZoomMotionBlurTuning {
	panVelocityThreshold: number;
	zoomVelocityThreshold: number;
	maxDirectionalBlurPx: number;
	maxRadialBlurStrength: number;
	panResponsePerSecond: number;
	zoomResponsePerSecond: number;
	zoomSafeZoneRadiusPx: number;
}

export const DEFAULT_ZOOM_MOTION_BLUR_TUNING: ZoomMotionBlurTuning = {
	panVelocityThreshold: 0,
	zoomVelocityThreshold: 0,
	maxDirectionalBlurPx: 41.8,
	maxRadialBlurStrength: 1,
	panResponsePerSecond: 11,
	zoomResponsePerSecond: 9,
	zoomSafeZoneRadiusPx: 6,
};
export const DEFAULT_ZOOM_IN_DURATION_MS = 1522.575;
export const DEFAULT_ZOOM_IN_OVERLAP_MS = 500;
export const DEFAULT_ZOOM_OUT_DURATION_MS = 1015.05;
export const DEFAULT_CONNECTED_ZOOM_GAP_MS = 1500;
export const DEFAULT_CONNECTED_ZOOM_DURATION_MS = 1000;
export const DEFAULT_ZOOM_IN_EASING: ZoomTransitionEasing = "recordly";
export const DEFAULT_ZOOM_OUT_EASING: ZoomTransitionEasing = "recordly";
export const DEFAULT_CONNECTED_ZOOM_EASING: ZoomTransitionEasing = "glide";
export const DEFAULT_WEBCAM_SIZE = 40;
export const DEFAULT_WEBCAM_REACT_TO_ZOOM = true;
export const DEFAULT_WEBCAM_ROUNDNESS = 100;
export const DEFAULT_WEBCAM_SHADOW = 0.3;
export const DEFAULT_WEBCAM_MARGIN = 24;
export const DEFAULT_WEBCAM_POSITION_PRESET: WebcamPositionPreset = "bottom-right";
export const DEFAULT_WEBCAM_POSITION_X = 1;
export const DEFAULT_WEBCAM_POSITION_Y = 1;
export const DEFAULT_WEBCAM_TIME_OFFSET_MS = 0;

export const DEFAULT_WEBCAM_OVERLAY: WebcamOverlaySettings = {
	enabled: false,
	sourcePath: null,
	timeOffsetMs: DEFAULT_WEBCAM_TIME_OFFSET_MS,
	mirror: true,
	cropRegion: { x: 0, y: 0, width: 1, height: 1 },
	corner: "bottom-right",
	positionPreset: DEFAULT_WEBCAM_POSITION_PRESET,
	positionX: DEFAULT_WEBCAM_POSITION_X,
	positionY: DEFAULT_WEBCAM_POSITION_Y,
	size: DEFAULT_WEBCAM_SIZE,
	width: DEFAULT_WEBCAM_SIZE,
	height: DEFAULT_WEBCAM_SIZE,
	reactToZoom: DEFAULT_WEBCAM_REACT_TO_ZOOM,
	roundness: DEFAULT_WEBCAM_ROUNDNESS,
	shadow: DEFAULT_WEBCAM_SHADOW,
	margin: DEFAULT_WEBCAM_MARGIN,
	beautySmoothing: 0,
	beautyBrightness: 1,
	beautySaturation: 1,
	backdropBlur: 0,
	keyerMode: "none",
	chromaColor: "#00ff00",
	chromaSimilarity: 0.4,
	chromaSmoothness: 0.1,
	chromaSpill: 0.5,
	keyerBackground: "#101418",
	keyerBackgroundImage: null,
	keyerBackgroundVideo: null,
};

export interface TrimRegion {
	id: string;
	startMs: number;
	endMs: number;
}

export interface ClipRegion {
	id: string;
	/** Position on the timeline, in display milliseconds. */
	startMs: number;
	endMs: number;
	speed: number;
	/**
	 * Where this clip starts in the source recording. Defaults to `startMs` for
	 * projects saved before timeline position was decoupled from source time.
	 *
	 * The distinction matters because deleting a clip shifts the remaining clips
	 * left (ripple), which must not change the footage they show.
	 */
	sourceStartMs?: number;
	muted?: boolean;
	showSourceAudio?: boolean;
}

export function getClipSourceStartMs(clip: ClipRegion): number {
	return Number.isFinite(clip.sourceStartMs) ? Number(clip.sourceStartMs) : clip.startMs;
}

export function getClipSourceEndMs(clip: ClipRegion): number {
	const displayDurationMs = Math.max(0, clip.endMs - clip.startMs);
	const speed = Number.isFinite(clip.speed) && clip.speed > 0 ? clip.speed : 1;
	return Math.round(getClipSourceStartMs(clip) + displayDurationMs * speed);
}

export function getTimelineDurationMs(clips: ClipRegion[], sourceDurationMs: number): number {
	if (clips.length === 0) {
		return Math.max(0, Math.round(sourceDurationMs));
	}

	// The timeline is exactly as long as the kept clips. Falling back to the source
	// duration would keep trailing empty space after a delete.
	return clips.reduce(
		(durationMs, clip) => Math.max(durationMs, Math.max(0, Math.round(clip.endMs))),
		0,
	);
}

export function sortClipRegions(clips: ClipRegion[]): ClipRegion[] {
	return [...clips].sort((left, right) => left.startMs - right.startMs);
}

export function getSafeClipSpeed(clip: ClipRegion) {
	return Number.isFinite(clip.speed) && clip.speed > 0 ? clip.speed : 1;
}

function clampToNearestClipBoundary(
	timeMs: number,
	clips: ClipRegion[],
	kind: "timeline" | "source",
) {
	let nearestTimeMs = Math.round(timeMs);
	let nearestDistance = Number.POSITIVE_INFINITY;

	for (const clip of clips) {
		const boundaries =
			kind === "timeline"
				? [clip.startMs, clip.endMs]
				: [clip.startMs, getClipSourceEndMs(clip)];

		for (const boundary of boundaries) {
			const distance = Math.abs(timeMs - boundary);
			if (distance < nearestDistance) {
				nearestDistance = distance;
				nearestTimeMs = Math.round(boundary);
			}
		}
	}

	return nearestTimeMs;
}

export function mapTimelineTimeToSourceTime(timeMs: number, clips: ClipRegion[]): number {
	const roundedTimeMs = Math.round(timeMs);
	const sortedClips = sortClipRegions(clips);

	for (const clip of sortedClips) {
		if (roundedTimeMs < clip.startMs || roundedTimeMs > clip.endMs) {
			continue;
		}

		return Math.round(
			getClipSourceStartMs(clip) + (roundedTimeMs - clip.startMs) * getSafeClipSpeed(clip),
		);
	}

	if (sortedClips.length === 0) {
		return roundedTimeMs;
	}

	return clampToNearestClipBoundary(roundedTimeMs, sortedClips, "timeline");
}

export function mapSourceTimeToTimelineTime(timeMs: number, clips: ClipRegion[]): number {
	const roundedTimeMs = Math.round(timeMs);
	const sortedClips = sortClipRegions(clips);

	for (const clip of sortedClips) {
		const sourceStartMs = getClipSourceStartMs(clip);
		const sourceEndMs = getClipSourceEndMs(clip);
		if (roundedTimeMs < sourceStartMs || roundedTimeMs > sourceEndMs) {
			continue;
		}

		return Math.round(
			clip.startMs + (roundedTimeMs - sourceStartMs) / getSafeClipSpeed(clip),
		);
	}

	if (sortedClips.length === 0) {
		return roundedTimeMs;
	}

	return clampToNearestClipBoundary(roundedTimeMs, sortedClips, "source");
}

export function findClipAtTimelineTime(timeMs: number, clips: ClipRegion[]): ClipRegion | null {
	const roundedTimeMs = Math.round(timeMs);
	return (
		sortClipRegions(clips).find(
			(clip) => roundedTimeMs >= clip.startMs && roundedTimeMs < clip.endMs,
		) ?? null
	);
}

export function extendAutoFullTrackClip(
	clips: ClipRegion[],
	autoClipId: string | null,
	previousAutoEndMs: number | null,
	nextTotalDurationMs: number,
): ClipRegion[] | null {
	if (
		!autoClipId ||
		!Number.isFinite(previousAutoEndMs) ||
		!Number.isFinite(nextTotalDurationMs) ||
		nextTotalDurationMs <= (previousAutoEndMs ?? 0) ||
		clips.length !== 1
	) {
		return null;
	}

	const [clip] = clips;
	if (
		clip.id !== autoClipId ||
		clip.startMs !== 0 ||
		clip.speed !== 1 ||
		clip.endMs !== previousAutoEndMs
	) {
		return null;
	}

	return [{ ...clip, endMs: nextTotalDurationMs }];
}

/** Convert clip regions (kept segments) to trim regions (gaps to remove). */
export function clipsToTrims(clips: ClipRegion[], totalDurationMs: number): TrimRegion[] {
	if (clips.length === 0) return [];
	// Gaps are expressed in SOURCE time: the export pipeline cuts the source video
	// with these, and after a ripple delete the timeline position no longer matches
	// where a clip sits in the recording.
	const sorted = [...clips].sort(
		(left, right) => getClipSourceStartMs(left) - getClipSourceStartMs(right),
	);
	const trims: TrimRegion[] = [];
	let cursor = 0;
	let trimId = 1;
	for (const clip of sorted) {
		const sourceStartMs = getClipSourceStartMs(clip);
		const sourceEndMs = getClipSourceEndMs(clip);
		if (sourceStartMs > cursor) {
			trims.push({ id: `trim-gap-${trimId++}`, startMs: cursor, endMs: sourceStartMs });
		}
		cursor = Math.max(cursor, sourceEndMs);
	}
	if (cursor < totalDurationMs) {
		trims.push({ id: `trim-gap-${trimId++}`, startMs: cursor, endMs: totalDurationMs });
	}
	return trims;
}

/** Convert legacy trim regions to clip regions (complement). */
export function trimsToClips(trims: TrimRegion[], totalDurationMs: number): ClipRegion[] {
	if (trims.length === 0) return [{ id: "clip-1", startMs: 0, endMs: totalDurationMs, speed: 1 }];
	const sorted = [...trims].sort((a, b) => a.startMs - b.startMs);
	const clips: ClipRegion[] = [];
	let cursor = 0;
	let clipId = 1;
	for (const trim of sorted) {
		if (trim.startMs > cursor) {
			clips.push({ id: `clip-${clipId++}`, startMs: cursor, endMs: trim.startMs, speed: 1 });
		}
		cursor = trim.endMs;
	}
	if (cursor < totalDurationMs) {
		clips.push({ id: `clip-${clipId++}`, startMs: cursor, endMs: totalDurationMs, speed: 1 });
	}
	return clips;
}

export type AnnotationType = "text" | "image" | "figure" | "blur";
export const BLUR_ANNOTATION_STRENGTH = 20;
export const BASE_PREVIEW_WIDTH = 1920;
export const BASE_PREVIEW_HEIGHT = 1080;

export type ArrowDirection =
	| "up"
	| "down"
	| "left"
	| "right"
	| "up-right"
	| "up-left"
	| "down-right"
	| "down-left";

export interface FigureData {
	arrowDirection: ArrowDirection;
	color: string;
	strokeWidth: number;
}

export interface AnnotationPosition {
	x: number;
	y: number;
}

export interface AnnotationSize {
	width: number;
	height: number;
}

export interface AnnotationTextStyle {
	color: string;
	backgroundColor: string;
	fontSize: number; // pixels
	fontFamily: string;
	fontWeight: "normal" | "bold";
	fontStyle: "normal" | "italic";
	textDecoration: "none" | "underline";
	textAlign: "left" | "center" | "right";
	borderRadius: number;
}

function getDefaultAnnotationFontFamily() {
	return '"SF Pro Display", "SF Pro Text", "Helvetica Neue", sans-serif';
}

export function getDefaultCaptionFontFamily() {
	// Put real CJK families first: the previous SF-Pro-only stack silently fell
	// back to a generic sans-serif on Windows, which is why Chinese captions
	// always rendered in the browser default.
	return '"PingFang SC", "Microsoft YaHei", "SF Pro Text", "Helvetica Neue", sans-serif';
}

export interface AnnotationRegion {
	id: string;
	startMs: number;
	endMs: number;
	type: AnnotationType;
	content: string; // Legacy - still used for current type
	textContent?: string; // Separate storage for text
	imageContent?: string; // Separate storage for image data URL
	position: AnnotationPosition;
	size: AnnotationSize;
	style: AnnotationTextStyle;
	zIndex: number;
	trackIndex?: number;
	figureData?: FigureData;
	blurIntensity?: number;
	blurColor?: string;
}

export const DEFAULT_ANNOTATION_POSITION: AnnotationPosition = {
	x: 50,
	y: 50,
};

export const DEFAULT_ANNOTATION_SIZE: AnnotationSize = {
	width: 30,
	height: 20,
};

export const DEFAULT_ANNOTATION_STYLE: AnnotationTextStyle = {
	color: "#ffffff",
	backgroundColor: "transparent",
	fontSize: 32,
	fontFamily: getDefaultAnnotationFontFamily(),
	fontWeight: "bold",
	fontStyle: "normal",
	textDecoration: "none",
	textAlign: "center",
	borderRadius: 8,
};

export const DEFAULT_FIGURE_DATA: FigureData = {
	arrowDirection: "right",
	color: "#2563EB",
	strokeWidth: 4,
};

export interface CropRegion {
	x: number;
	y: number;
	width: number;
	height: number;
}

export const DEFAULT_CROP_REGION: CropRegion = {
	x: 0,
	y: 0,
	width: 1,
	height: 1,
};

export const ADVANCED_VERTICAL_PADDING_MAX = 250;

export interface Padding {
	top: number;
	bottom: number;
	left: number;
	right: number;
	linked?: boolean;
}

export const DEFAULT_PADDING: Padding = {
	top: 20,
	bottom: 20,
	left: 20,
	right: 20,
	linked: true,
};
export type {
	SourceAudioTrackSetting,
	SourceAudioTrackSettings,
} from "@/components/video-editor/audio/audioTypes";

export interface AudioRegion {
	id: string;
	startMs: number;
	endMs: number;
	audioPath: string;
	volume: number;
	normalize?: boolean;
	trackIndex?: number;
}

export interface CaptionCue {
	id: string;
	startMs: number;
	endMs: number;
	text: string;
	words?: CaptionCueWord[];
}

export interface CaptionCueWord {
	text: string;
	startMs: number;
	endMs: number;
	leadingSpace?: boolean;
}

export type AutoCaptionAnimation = "none" | "fade" | "rise" | "pop";

export interface AutoCaptionSettings {
	enabled: boolean;
	/** Show the hover ghost on the timeline caption track for click-to-add. */
	timelineQuickAdd: boolean;
	language: string;
	fontFamily: string;
	fontSize: number;
	bottomOffset: number;
	maxWidth: number;
	maxRows: number;
	animationStyle: AutoCaptionAnimation;
	boxRadius: number;
	textColor: string;
	inactiveTextColor: string;
	backgroundOpacity: number;
	/** Fill of the rounded caption plate behind the text. */
	backgroundColor: string;
	strokeEnabled: boolean;
	strokeColor: string;
	/** Outline width as a fraction of the rendered font size. */
	strokeWidth: number;
	shadowEnabled: boolean;
	shadowColor: string;
	/** Shadow blur radius as a fraction of the rendered font size. */
	shadowBlur: number;
	/** Shadow vertical offset as a fraction of the rendered font size. */
	shadowOffsetY: number;
}

export interface CaptionStylePreset {
	id: string;
	label: string;
	settings: Partial<AutoCaptionSettings>;
}

export const DEFAULT_AUTO_CAPTION_SETTINGS: AutoCaptionSettings = {
	enabled: false,
	timelineQuickAdd: true,
	language: "auto",
	fontFamily: getDefaultCaptionFontFamily(),
	fontSize: 30,
	bottomOffset: 3,
	maxWidth: 62,
	maxRows: 1,
	animationStyle: "fade",
	boxRadius: 17.5,
	textColor: "#FFFFFF",
	inactiveTextColor: "#A3A3A3",
	backgroundOpacity: 0.9,
	backgroundColor: "#000000",
	strokeEnabled: false,
	strokeColor: "#000000",
	strokeWidth: 0.08,
	shadowEnabled: false,
	shadowColor: "#000000",
	shadowBlur: 0.15,
	shadowOffsetY: 0.06,
};

/**
 * One-click looks modelled on the caption presets people expect from 剪映/CapCut.
 * Every preset only touches styling keys, never timing or language.
 */
export const CAPTION_STYLE_PRESETS: CaptionStylePreset[] = [
	{
		id: "classic",
		label: "经典黑底",
		settings: {
			fontFamily: getDefaultCaptionFontFamily(),
			fontSize: 30,
			textColor: "#FFFFFF",
			backgroundColor: "#000000",
			backgroundOpacity: 0.9,
			boxRadius: 17.5,
			strokeEnabled: false,
			shadowEnabled: false,
			animationStyle: "fade",
		},
	},
	{
		id: "stroke-bold",
		label: "描边大字",
		settings: {
			fontFamily: '"Smiley Sans", "Microsoft YaHei", sans-serif',
			fontSize: 38,
			textColor: "#FFFFFF",
			backgroundOpacity: 0,
			strokeEnabled: true,
			strokeColor: "#000000",
			strokeWidth: 0.1,
			shadowEnabled: true,
			shadowColor: "#000000",
			shadowBlur: 0.12,
			shadowOffsetY: 0.05,
			animationStyle: "pop",
		},
	},
	{
		id: "kuaile",
		label: "活泼圆体",
		settings: {
			fontFamily: '"ZCOOL KuaiLe", "Microsoft YaHei", sans-serif',
			fontSize: 36,
			textColor: "#FFE04B",
			backgroundOpacity: 0,
			strokeEnabled: true,
			strokeColor: "#1F1B16",
			strokeWidth: 0.09,
			shadowEnabled: true,
			shadowColor: "#000000",
			shadowBlur: 0.1,
			shadowOffsetY: 0.05,
			animationStyle: "rise",
		},
	},
	{
		id: "qingke",
		label: "硬朗黑体",
		settings: {
			fontFamily: '"ZCOOL QingKe HuangYou", "Microsoft YaHei", sans-serif',
			fontSize: 34,
			textColor: "#FFFFFF",
			backgroundColor: "#111827",
			backgroundOpacity: 0.75,
			boxRadius: 8,
			strokeEnabled: false,
			shadowEnabled: false,
			animationStyle: "fade",
		},
	},
	{
		id: "mashan",
		label: "毛笔题字",
		settings: {
			fontFamily: '"Ma Shan Zheng", "Microsoft YaHei", sans-serif',
			fontSize: 40,
			textColor: "#FFFFFF",
			backgroundOpacity: 0,
			strokeEnabled: false,
			shadowEnabled: true,
			shadowColor: "#000000",
			shadowBlur: 0.18,
			shadowOffsetY: 0.06,
			animationStyle: "rise",
		},
	},
	{
		id: "neon",
		label: "霓虹发光",
		settings: {
			fontFamily: getDefaultCaptionFontFamily(),
			fontSize: 34,
			textColor: "#F8FAFC",
			backgroundOpacity: 0,
			strokeEnabled: false,
			shadowEnabled: true,
			shadowColor: "#22D3EE",
			shadowBlur: 0.35,
			shadowOffsetY: 0,
			animationStyle: "fade",
		},
	},
];

export type PlaybackSpeed = 0.25 | 0.5 | 0.75 | 1.25 | 1.5 | 1.75 | 2;

export interface SpeedRegion {
	id: string;
	startMs: number;
	endMs: number;
	speed: PlaybackSpeed;
}

export const SPEED_OPTIONS: Array<{ speed: PlaybackSpeed; label: string }> = [
	{ speed: 0.25, label: "0.25×" },
	{ speed: 0.5, label: "0.5×" },
	{ speed: 0.75, label: "0.75×" },
	{ speed: 1.25, label: "1.25×" },
	{ speed: 1.5, label: "1.5×" },
	{ speed: 1.75, label: "1.75×" },
	{ speed: 2, label: "2×" },
];

export const DEFAULT_PLAYBACK_SPEED: PlaybackSpeed = 1.5;

export const ZOOM_DEPTH_SCALES: Record<ZoomDepth, number> = {
	1: 1.25,
	2: 1.5,
	3: 1.8,
	4: 2.2,
	5: 3.5,
	6: 5.0,
};

export const DEFAULT_ZOOM_DEPTH: ZoomDepth = 3;
export const DEFAULT_AUTO_ZOOM_DEPTH: ZoomDepth = 2;

export function clampFocusToDepth(focus: ZoomFocus, _depth: ZoomDepth): ZoomFocus {
	return {
		cx: clamp(focus.cx, 0, 1),
		cy: clamp(focus.cy, 0, 1),
	};
}

function clamp(value: number, min: number, max: number) {
	if (Number.isNaN(value)) return (min + max) / 2;
	return Math.min(max, Math.max(min, value));
}








