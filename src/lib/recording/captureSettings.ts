export type CaptureResolutionPreset = "native" | "4k" | "2k" | "1080p" | "720p";

export const CAPTURE_RESOLUTION_PRESETS: CaptureResolutionPreset[] = [
	"native",
	"4k",
	"2k",
	"1080p",
	"720p",
];

export const CAPTURE_FPS_OPTIONS = [15, 30, 60] as const;
export type CaptureFpsOption = (typeof CAPTURE_FPS_OPTIONS)[number];

const RESOLUTION_MAX_HEIGHT: Record<Exclude<CaptureResolutionPreset, "native">, number> = {
	"4k": 2160,
	"2k": 1440,
	"1080p": 1080,
	"720p": 720,
};

export function normalizeCaptureResolutionPreset(value: unknown): CaptureResolutionPreset {
	if (value === "4k" || value === "2k" || value === "1080p" || value === "720p") {
		return value;
	}
	return "native";
}

export function resolveCaptureMaxHeight(
	preset: CaptureResolutionPreset,
	displayHeightPx: number,
): number | undefined {
	if (preset === "native") {
		return undefined;
	}
	const target = RESOLUTION_MAX_HEIGHT[preset];
	const displayHeight = Math.max(2, Math.round(displayHeightPx || target));
	return Math.min(target, displayHeight);
}

export function resolveCaptureDimensionsFromMaxHeight(
	maxHeight: number,
	displayWidthPx: number,
	displayHeightPx: number,
): { width: number; height: number } {
	const srcW = Math.max(2, Math.round(displayWidthPx));
	const srcH = Math.max(2, Math.round(displayHeightPx));
	const evenHeight = Math.max(2, Math.floor(maxHeight / 2) * 2);
	const scale = evenHeight / srcH;
	let width = Math.floor((srcW * scale) / 2) * 2;
	let height = evenHeight;
	if (width > srcW) {
		width = Math.floor(srcW / 2) * 2;
		height = Math.floor((srcH * (width / srcW)) / 2) * 2;
	}
	return { width: Math.max(2, width), height: Math.max(2, height) };
}

export function fpsToCapturePreferences(fps: CaptureFpsOption): {
	captureQualityPreset: "quality" | "performance";
	captureMaxFps: number;
} {
	if (fps >= 60) {
		return { captureQualityPreset: "quality", captureMaxFps: 60 };
	}
	return { captureQualityPreset: "performance", captureMaxFps: fps };
}

export function resolveBrowserCaptureFpsFromPreferences(
	captureQualityPreset: unknown,
	captureMaxFps: unknown,
	fallbackMax = 60,
): number {
	const base = captureQualityPreset === "performance" ? 30 : 60;
	if (typeof captureMaxFps === "number" && Number.isFinite(captureMaxFps) && captureMaxFps > 0) {
		return Math.min(base, Math.round(captureMaxFps));
	}
	return Math.min(base, fallbackMax);
}

export function resolveBrowserCaptureMaxDimensions(
	preset: CaptureResolutionPreset,
	fallback: { width: number; height: number } = { width: 3840, height: 2160 },
): { width: number; height: number } {
	if (preset === "native") {
		return fallback;
	}
	switch (preset) {
		case "4k":
			return { width: 3840, height: 2160 };
		case "2k":
			return { width: 2560, height: 1440 };
		case "1080p":
			return { width: 1920, height: 1080 };
		case "720p":
			return { width: 1280, height: 720 };
		default:
			return fallback;
	}
}