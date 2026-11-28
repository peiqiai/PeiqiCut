import {
	normalizeCaptureResolutionPreset,
	resolveCaptureDimensionsFromMaxHeight,
	resolveCaptureMaxHeight,
	type CaptureResolutionPreset,
} from "../../../src/lib/recording/captureSettings";

/** Windows WGC capture tuning (see recording.ts spawn config). */
export type CaptureQualityPreset = "quality" | "performance";

const PRESET_FPS: Record<CaptureQualityPreset, number> = {
	quality: 60,
	performance: 30,
};

/**
 * Resolve encoder FPS from persisted preferences.
 * `captureMaxFps` caps the preset when set (e.g. user override).
 */
export function resolveWgcCaptureFps(preset: unknown, captureMaxFps: unknown): number {
	const normalizedPreset: CaptureQualityPreset =
		preset === "performance" ? "performance" : "quality";
	const baseFps = PRESET_FPS[normalizedPreset];
	if (typeof captureMaxFps === "number" && Number.isFinite(captureMaxFps) && captureMaxFps > 0) {
		return Math.min(baseFps, Math.max(1, Math.round(captureMaxFps)));
	}
	return baseFps;
}

export function normalizeCaptureQualityPreset(value: unknown): CaptureQualityPreset {
	return value === "performance" ? "performance" : "quality";
}

/** 4K@60 WGC + MF encode often drops frames in the MP4; cap FPS while keeping full resolution. */
const FOUR_K_MIN_HEIGHT = 2160;
const FOUR_K_SMOOTH_MAX_FPS = 30;

export function capWgcFpsForDisplayHeight(fps: number, displayHeightPx: number | undefined): number {
	if (!Number.isFinite(fps) || fps <= 0) {
		return fps;
	}
	const height = typeof displayHeightPx === "number" ? Math.round(displayHeightPx) : 0;
	if (height >= FOUR_K_MIN_HEIGHT && fps > FOUR_K_SMOOTH_MAX_FPS) {
		return FOUR_K_SMOOTH_MAX_FPS;
	}
	return fps;
}

export function resolveWgcCaptureDimensions(options: {
	resolutionPreset: unknown;
	displayWidthPx: number;
	displayHeightPx: number;
}): { width?: number; height?: number } {
	const preset: CaptureResolutionPreset = normalizeCaptureResolutionPreset(
		options.resolutionPreset,
	);
	const maxHeight = resolveCaptureMaxHeight(preset, options.displayHeightPx);
	if (maxHeight === undefined) {
		return {};
	}
	const { width, height } = resolveCaptureDimensionsFromMaxHeight(
		maxHeight,
		options.displayWidthPx,
		options.displayHeightPx,
	);
	return { width, height };
}