import { describe, expect, it } from "vitest";
import {
	capWgcFpsForDisplayHeight,
	normalizeCaptureQualityPreset,
	resolveWgcCaptureFps,
} from "./windowsCapturePreset";

describe("resolveWgcCaptureFps", () => {
	it("uses 60fps for quality preset", () => {
		expect(resolveWgcCaptureFps("quality", undefined)).toBe(60);
	});

	it("uses 30fps for performance preset", () => {
		expect(resolveWgcCaptureFps("performance", undefined)).toBe(30);
	});

	it("caps fps when captureMaxFps is lower", () => {
		expect(resolveWgcCaptureFps("quality", 30)).toBe(30);
	});

	it("ignores invalid captureMaxFps", () => {
		expect(resolveWgcCaptureFps("performance", 0)).toBe(30);
	});
});

describe("capWgcFpsForDisplayHeight", () => {
	it("caps 60fps on 4K displays", () => {
		expect(capWgcFpsForDisplayHeight(60, 2160)).toBe(30);
		expect(capWgcFpsForDisplayHeight(60, 3840)).toBe(30);
	});

	it("leaves 60fps on 1440p", () => {
		expect(capWgcFpsForDisplayHeight(60, 1440)).toBe(60);
	});

	it("does not raise fps", () => {
		expect(capWgcFpsForDisplayHeight(30, 2160)).toBe(30);
	});
});

describe("normalizeCaptureQualityPreset", () => {
	it("defaults unknown values to quality", () => {
		expect(normalizeCaptureQualityPreset(null)).toBe("quality");
		expect(normalizeCaptureQualityPreset("performance")).toBe("performance");
	});
});