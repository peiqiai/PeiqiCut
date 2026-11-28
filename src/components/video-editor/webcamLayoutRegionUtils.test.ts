import { describe, expect, it } from "vitest";

import {
	getActiveWebcamLayoutRegion,
	normalizeWebcamLayoutRegions,
} from "./webcamLayoutRegionUtils";

describe("normalizeWebcamLayoutRegions", () => {
	it("returns an empty array for non-arrays", () => {
		expect(normalizeWebcamLayoutRegions(null)).toEqual([]);
		expect(normalizeWebcamLayoutRegions({})).toEqual([]);
	});

	it("normalizes spans and clamps layout overrides", () => {
		const result = normalizeWebcamLayoutRegions([
			{
				id: "webcam-layout-1",
				startMs: 200,
				endMs: 500,
				mode: "split",
				layout: {
					positionX: 2,
					positionY: -1,
					size: 120,
					width: 5,
					height: 95,
					positionPreset: "bottom-right",
				},
			},
			{
				id: "bad",
				startMs: 0,
				endMs: 1000,
				mode: "invalid-mode",
			},
		]);

		expect(result[0]).toMatchObject({
			id: "webcam-layout-1",
			startMs: 200,
			endMs: 500,
			mode: "split",
			layout: {
				positionX: 1,
				positionY: 0,
				size: 100,
				width: 10,
				height: 95,
				positionPreset: "bottom-right",
			},
		});
		expect(result[1]?.mode).toBe("overlay");
	});
});

describe("getActiveWebcamLayoutRegion", () => {
	const regions = normalizeWebcamLayoutRegions([
		{ id: "a", startMs: 0, endMs: 1000, mode: "screenOnly" },
		{ id: "b", startMs: 1000, endMs: 2000, mode: "cameraOnly" },
	]);

	it("picks the latest-starting region on overlap", () => {
		const stacked = normalizeWebcamLayoutRegions([
			{ id: "low", startMs: 0, endMs: 2000, mode: "overlay" },
			{ id: "high", startMs: 500, endMs: 1500, mode: "split" },
		]);
		expect(getActiveWebcamLayoutRegion(stacked, 750)?.id).toBe("high");
	});

	it("returns null outside regions", () => {
		expect(getActiveWebcamLayoutRegion(regions, 2500)).toBeNull();
		expect(getActiveWebcamLayoutRegion(regions, 500)?.mode).toBe("screenOnly");
		expect(getActiveWebcamLayoutRegion(regions, 1500)?.mode).toBe("cameraOnly");
	});
});