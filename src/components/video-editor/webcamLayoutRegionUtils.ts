import {
	DEFAULT_WEBCAM_LAYOUT_MODE,
	type WebcamLayoutMode,
	type WebcamLayoutRegion,
	type WebcamLayoutRegionLayoutOverride,
	type WebcamPositionPreset,
} from "./types";

const WEBCAM_LAYOUT_MODES: WebcamLayoutMode[] = [
	"overlay",
	"screenOnly",
	"cameraOnly",
	"split",
	"custom",
];

const WEBCAM_POSITION_PRESETS: WebcamPositionPreset[] = [
	"top-left",
	"top-center",
	"top-right",
	"center-left",
	"center",
	"center-right",
	"bottom-left",
	"bottom-center",
	"bottom-right",
	"custom",
];

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

export function isWebcamLayoutMode(value: unknown): value is WebcamLayoutMode {
	return typeof value === "string" && WEBCAM_LAYOUT_MODES.includes(value as WebcamLayoutMode);
}

function normalizeLayoutOverride(
	input: WebcamLayoutRegionLayoutOverride | undefined,
): WebcamLayoutRegionLayoutOverride | undefined {
	if (!input || typeof input !== "object") {
		return undefined;
	}

	const next: WebcamLayoutRegionLayoutOverride = {};
	if (
		typeof input.positionPreset === "string" &&
		WEBCAM_POSITION_PRESETS.includes(input.positionPreset)
	) {
		next.positionPreset = input.positionPreset;
	}
	if (isFiniteNumber(input.positionX)) {
		next.positionX = clamp(input.positionX, 0, 1);
	}
	if (isFiniteNumber(input.positionY)) {
		next.positionY = clamp(input.positionY, 0, 1);
	}
	if (isFiniteNumber(input.size)) {
		next.size = clamp(input.size, 10, 100);
	}
	if (isFiniteNumber(input.width)) {
		next.width = clamp(input.width, 10, 100);
	}
	if (isFiniteNumber(input.height)) {
		next.height = clamp(input.height, 10, 100);
	}

	return Object.keys(next).length > 0 ? next : undefined;
}

export function normalizeWebcamLayoutRegions(
	input: unknown,
): WebcamLayoutRegion[] {
	if (!Array.isArray(input)) {
		return [];
	}

	return input
		.filter((region): region is WebcamLayoutRegion =>
			Boolean(region && typeof region === "object" && typeof region.id === "string"),
		)
		.map((region) => {
			const rawStart = isFiniteNumber(region.startMs)
				? Math.round(region.startMs)
				: 0;
			const rawEnd = isFiniteNumber(region.endMs)
				? Math.round(region.endMs)
				: rawStart + 1000;
			const startMs = Math.max(0, Math.min(rawStart, rawEnd));
			const endMs = Math.max(startMs + 1, rawEnd);

			return {
				id: region.id,
				startMs,
				endMs,
				mode: isWebcamLayoutMode(region.mode)
					? region.mode
					: DEFAULT_WEBCAM_LAYOUT_MODE,
				layout: normalizeLayoutOverride(region.layout),
			};
		});
}

/** Returns the region active at `timeMs`, or null outside all regions (global webcam defaults apply). */
export function getActiveWebcamLayoutRegion(
	regions: WebcamLayoutRegion[],
	timeMs: number,
): WebcamLayoutRegion | null {
	if (!regions.length) {
		return null;
	}

	const safeTime = Math.max(0, timeMs);
	const hits = regions
		.filter((region) => safeTime >= region.startMs && safeTime < region.endMs)
		.sort((a, b) => b.startMs - a.startMs);

	return hits[0] ?? null;
}

export function resolveWebcamLayoutOverrides(
	activeRegion: WebcamLayoutRegion | null,
): WebcamLayoutRegionLayoutOverride | undefined {
	if (!activeRegion?.layout) {
		return undefined;
	}
	return activeRegion.layout;
}