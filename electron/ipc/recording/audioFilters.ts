import { buildArnndnFilter, getRnnoiseModelPath } from "./rnnoiseModel";

// Keep native mic capture dry by default. Automatic loudness normalization
// amplified wireless-headset noise and WASAPI discontinuities during beta tests.
export const WINDOWS_NATIVE_MIC_PRE_FILTERS = ["adeclip=threshold=1"];

/** Classic FFT denoise kept as fallback when the RNNoise model is unavailable. */
export const FALLBACK_NATIVE_MIC_DENOISE_FILTER = "afftdn=nr=12:nf=-40:tn=1";
export const FALLBACK_BROWSER_MIC_DENOISE_FILTER = "afftdn=nr=10:nf=-45:tn=1";

export const WINDOWS_NATIVE_MIC_SPEECH_BAND_FILTERS = [
	"adeclick=w=40:o=75:t=3:b=2",
	"highpass=f=85",
	"lowpass=f=9500",
];

/** Offline denoise for dry WASAPI capture when user enables mic noise reduction. */
export function getWindowsNativeMicNoiseReductionFilters(modelPath?: string | null) {
	const denoise =
		modelPath && modelPath.length > 0
			? buildArnndnFilter(modelPath)
			: FALLBACK_NATIVE_MIC_DENOISE_FILTER;
	return [...WINDOWS_NATIVE_MIC_SPEECH_BAND_FILTERS, denoise];
}

/** @deprecated Prefer getWindowsNativeMicNoiseReductionFilters(modelPath). */
export const WINDOWS_NATIVE_MIC_NOISE_REDUCTION_FILTERS =
	getWindowsNativeMicNoiseReductionFilters(null);

export function getWindowsNativeMicPostFilters(
	noiseReductionEnabled: boolean,
	modelPath: string | null = getRnnoiseModelPath(),
) {
	if (!noiseReductionEnabled) {
		return [];
	}
	return [
		...WINDOWS_NATIVE_MIC_PRE_FILTERS,
		...getWindowsNativeMicNoiseReductionFilters(modelPath),
	];
}

// Browser mic fallback uses Chromium/WebRTC voice processing, but beta tests
// showed its realtime AGC can introduce short crackle bursts on some Realtek
// and headset paths. Default to no AGC, then restore usable level offline with
// bounded speech expansion and a limiter.
export function getBrowserMicSidecarBaseFilters(modelPath?: string | null) {
	const denoise =
		modelPath && modelPath.length > 0
			? buildArnndnFilter(modelPath)
			: FALLBACK_BROWSER_MIC_DENOISE_FILTER;
	return [
		"adeclip=threshold=1",
		"adeclick=w=40:o=75:t=3:b=2",
		"highpass=f=85",
		"lowpass=f=9500",
		denoise,
	];
}

/** @deprecated Prefer getBrowserMicSidecarBaseFilters(modelPath). */
export const BROWSER_MIC_SIDECAR_BASE_FILTERS = getBrowserMicSidecarBaseFilters(null);

export const BROWSER_MIC_SIDECAR_NO_AGC_GAIN_FILTERS = [
	"speechnorm=p=0.92:e=12:c=2:r=0.0005:f=0.001",
	"alimiter=limit=0.92:level=0",
];

export function getBrowserMicSidecarProcessedFilters(modelPath?: string | null) {
	return [...getBrowserMicSidecarBaseFilters(modelPath), "alimiter=limit=0.92:level=0"];
}

/** @deprecated Prefer getBrowserMicSidecarProcessedFilters(modelPath). */
export const BROWSER_MIC_SIDECAR_FILTERS = getBrowserMicSidecarProcessedFilters(null);

export function getBrowserMicSidecarFilters(
	profile?: string | null,
	modelPath: string | null = getRnnoiseModelPath(),
) {
	if (profile === "raw" || profile === "no-noise-suppression") {
		return ["adeclip=threshold=1", "alimiter=limit=0.92:level=0"];
	}

	if (profile === "no-agc") {
		return [
			...getBrowserMicSidecarBaseFilters(modelPath),
			...BROWSER_MIC_SIDECAR_NO_AGC_GAIN_FILTERS,
		];
	}

	return getBrowserMicSidecarProcessedFilters(modelPath);
}

export const RECORDING_AUDIO_SIDECAR_DEBUG_ENV = "RECORDLY_KEEP_RECORDING_AUDIO_SIDECARS"; // not used yet, because we need to have seperate audio files for system and mic for each recording

export function shouldKeepRecordingAudioSidecars(env: NodeJS.ProcessEnv = process.env) {
	const value = env[RECORDING_AUDIO_SIDECAR_DEBUG_ENV]?.trim().toLowerCase();
	return value === "1" || value === "true" || value === "yes" || value === "on";
}
