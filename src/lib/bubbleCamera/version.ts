/** Preserved bubble stack (canvas beauty, chroma key, editor/export paths). */
export const BUBBLE_CAMERA_V1_LABEL = "1.0" as const;

/** Peiqi-style WebGL + MediaPipe pipeline for the native HUD bubble (opt-in). */
export const BUBBLE_CAMERA_V2_LABEL = "2.0" as const;

export type BubbleCameraEffectsVersion = 1 | 2;

/**
 * v1.0 is default. v2.0 is enabled only when `VITE_RECORDLY_BUBBLE_CAMERA_V2=1` at build time.
 * No runtime behavior change for existing installs unless that env is set.
 */
export function getBubbleCameraEffectsVersion(): BubbleCameraEffectsVersion {
	const raw = import.meta.env.VITE_RECORDLY_BUBBLE_CAMERA_V2;
	if (raw === "1" || raw === "true") {
		return 2;
	}
	return 1;
}

export function isBubbleCameraV2Enabled(): boolean {
	return getBubbleCameraEffectsVersion() === 2;
}