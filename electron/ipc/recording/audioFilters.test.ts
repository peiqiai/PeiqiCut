import { describe, expect, it } from "vitest";

import {
	BROWSER_MIC_SIDECAR_NO_AGC_GAIN_FILTERS,
	FALLBACK_BROWSER_MIC_DENOISE_FILTER,
	FALLBACK_NATIVE_MIC_DENOISE_FILTER,
	getBrowserMicSidecarBaseFilters,
	getBrowserMicSidecarFilters,
	getBrowserMicSidecarProcessedFilters,
	getWindowsNativeMicNoiseReductionFilters,
	getWindowsNativeMicPostFilters,
	RECORDING_AUDIO_SIDECAR_DEBUG_ENV,
	shouldKeepRecordingAudioSidecars,
	WINDOWS_NATIVE_MIC_PRE_FILTERS,
} from "./audioFilters";
import { buildArnndnFilter } from "./rnnoiseModel";

describe("Windows native mic pre-filter policy", () => {
	it("keeps repair filters without automatic gain or loudness normalization", () => {
		expect(WINDOWS_NATIVE_MIC_PRE_FILTERS).toContain("adeclip=threshold=1");
		expect(
			WINDOWS_NATIVE_MIC_PRE_FILTERS.some((filter) =>
				/(^|,)(loudnorm|dynaudnorm|volume)=/i.test(filter),
			),
		).toBe(false);
	});

	it("uses RNNoise when a model path is provided", () => {
		const modelPath = "C:\\models\\cb.rnnn";
		expect(getWindowsNativeMicNoiseReductionFilters(modelPath)).toContain(
			buildArnndnFilter(modelPath),
		);
		expect(getWindowsNativeMicPostFilters(true, modelPath)).toEqual([
			...WINDOWS_NATIVE_MIC_PRE_FILTERS,
			...getWindowsNativeMicNoiseReductionFilters(modelPath),
		]);
	});

	it("falls back to afftdn when the RNNoise model is missing", () => {
		expect(getWindowsNativeMicNoiseReductionFilters(null)).toContain(
			FALLBACK_NATIVE_MIC_DENOISE_FILTER,
		);
		expect(getWindowsNativeMicPostFilters(false)).toEqual([]);
	});

	it("keeps native audio sidecars only when explicitly requested", () => {
		expect(shouldKeepRecordingAudioSidecars({})).toBe(false);
		expect(
			shouldKeepRecordingAudioSidecars({
				[RECORDING_AUDIO_SIDECAR_DEBUG_ENV]: "1",
			}),
		).toBe(true);
		expect(
			shouldKeepRecordingAudioSidecars({
				[RECORDING_AUDIO_SIDECAR_DEBUG_ENV]: "true",
			}),
		).toBe(true);
		expect(
			shouldKeepRecordingAudioSidecars({
				[RECORDING_AUDIO_SIDECAR_DEBUG_ENV]: "off",
			}),
		).toBe(false);
	});
});

describe("browser microphone sidecar post-processing", () => {
	it("keeps the browser fallback chain conservative and speech-oriented", () => {
		const filters = getBrowserMicSidecarProcessedFilters(null);
		expect(filters).toEqual([
			"adeclip=threshold=1",
			"adeclick=w=40:o=75:t=3:b=2",
			"highpass=f=85",
			"lowpass=f=9500",
			FALLBACK_BROWSER_MIC_DENOISE_FILTER,
			"alimiter=limit=0.92:level=0",
		]);
		expect(
			filters.some((filter) => /(^|,)(loudnorm|dynaudnorm|volume)=/i.test(filter)),
		).toBe(false);
	});

	it("prefers RNNoise over afftdn when a model is available", () => {
		const modelPath = "/tmp/cb.rnnn";
		expect(getBrowserMicSidecarBaseFilters(modelPath)).toContain(buildArnndnFilter(modelPath));
		expect(getBrowserMicSidecarFilters("processed", modelPath)).toEqual(
			getBrowserMicSidecarProcessedFilters(modelPath),
		);
	});

	it("adds bounded speech gain only for the no-AGC browser mic profile", () => {
		expect(getBrowserMicSidecarFilters("processed", null)).toEqual(
			getBrowserMicSidecarProcessedFilters(null),
		);
		expect(getBrowserMicSidecarFilters("no-agc", null)).toEqual([
			...getBrowserMicSidecarBaseFilters(null),
			...BROWSER_MIC_SIDECAR_NO_AGC_GAIN_FILTERS,
		]);
		expect(BROWSER_MIC_SIDECAR_NO_AGC_GAIN_FILTERS).toContain(
			"speechnorm=p=0.92:e=12:c=2:r=0.0005:f=0.001",
		);
		expect(BROWSER_MIC_SIDECAR_NO_AGC_GAIN_FILTERS).toContain("alimiter=limit=0.92:level=0");
	});
});
