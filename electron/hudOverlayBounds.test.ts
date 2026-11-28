import { describe, expect, it } from "vitest";

import {
	applyHudUserPositionToBounds,
	clampHudWindowPositionToWorkArea,
	getHudOverlayWindowBounds,
	resizeHudOverlayFallbackBounds,
	shouldExpandHudOverlayFallback,
} from "./hudOverlayBounds";

describe("getHudOverlayWindowBounds", () => {
	const workArea = {
		x: 120,
		y: 40,
		width: 1920,
		height: 1040,
	};

	it("uses compact bounds even when mouse passthrough is supported", () => {
		expect(getHudOverlayWindowBounds(workArea, true)).toEqual({
			x: 480,
			y: 920,
			width: 1200,
			height: 160,
		});
	});

	it("uses a bottom-centered compact fallback when mouse passthrough is unavailable", () => {
		expect(getHudOverlayWindowBounds(workArea, false)).toEqual({
			x: 480,
			y: 920,
			width: 1200,
			height: 160,
		});
	});

	it("expands the non-passthrough fallback for HUD menus and hover interaction", () => {
		expect(getHudOverlayWindowBounds(workArea, false, true)).toEqual({
			x: 480,
			y: 540,
			width: 1200,
			height: 540,
		});
	});

	it("keeps the compact strip at 160px and grows a floating menu layer above it", () => {
		expect(getHudOverlayWindowBounds(workArea, false, false, true)).toEqual({
			x: 480,
			y: 540,
			width: 1200,
			height: 540,
		});
	});

	it("keeps the compact fallback inside small displays", () => {
		expect(
			getHudOverlayWindowBounds(
				{
					x: -100,
					y: 20,
					width: 640,
					height: 420,
				},
				false,
			),
		).toEqual({
			x: -100,
			y: 280,
			width: 640,
			height: 160,
		});
	});

	it("fits the expanded fallback inside small displays", () => {
		expect(
			getHudOverlayWindowBounds(
				{
					x: -100,
					y: 20,
					width: 640,
					height: 420,
				},
				false,
				true,
			),
		).toEqual({
			x: -100,
			y: 20,
			width: 640,
			height: 420,
		});
	});

});

describe("clampHudWindowPositionToWorkArea", () => {
	it("keeps a dragged HUD window inside the display work area", () => {
		const workArea = { x: 0, y: 0, width: 1920, height: 1080 };
		expect(
			clampHudWindowPositionToWorkArea(workArea, { x: -200, y: 50 }, { width: 1200, height: 160 }),
		).toEqual({ x: 0, y: 50 });
		expect(
			clampHudWindowPositionToWorkArea(workArea, { x: 1500, y: 50 }, { width: 1200, height: 160 }),
		).toEqual({ x: 720, y: 50 });
	});
});

describe("applyHudUserPositionToBounds", () => {
	it("restores a saved HUD position for compact windows", () => {
		const workArea = { x: 0, y: 0, width: 1920, height: 1080 };
		const base = getHudOverlayWindowBounds(workArea, false);
		expect(applyHudUserPositionToBounds(base, workArea, { x: 400, y: 200 })).toEqual({
			...base,
			x: 400,
			y: 200,
		});
	});
});

describe("resizeHudOverlayFallbackBounds", () => {
	const workArea = {
		x: 0,
		y: 0,
		width: 1920,
		height: 1080,
	};

	it("preserves the dragged bottom edge when expanding", () => {
		expect(
			resizeHudOverlayFallbackBounds(
				workArea,
				{
					x: 420,
					y: 700,
					width: 1200,
					height: 160,
				},
				true,
			),
		).toEqual({
			x: 420,
			y: 320,
			width: 1200,
			height: 540,
		});
	});

	it("preserves the dragged bottom edge when compacting", () => {
		expect(
			resizeHudOverlayFallbackBounds(
				workArea,
				{
					x: 420,
					y: 320,
					width: 1200,
					height: 540,
				},
				false,
			),
		).toEqual({
			x: 420,
			y: 700,
			width: 1200,
			height: 160,
		});
	});

	it("keeps resized fallback bounds inside the display work area", () => {
		expect(
			resizeHudOverlayFallbackBounds(
				workArea,
				{
					x: 1500,
					y: 900,
					width: 1200,
					height: 160,
				},
				true,
			),
		).toEqual({
			x: 720,
			y: 520,
			width: 1200,
			height: 540,
		});
	});
});

describe("shouldExpandHudOverlayFallback", () => {
	it("expands while recording only when the floating webcam preview is visible", () => {
		expect(
			shouldExpandHudOverlayFallback({
				fallbackExpanded: false,
				recordingActive: true,
				webcamPreviewVisible: true,
			}),
		).toBe(true);
	});

	it("keeps the compact recording fallback when there is no webcam preview", () => {
		expect(
			shouldExpandHudOverlayFallback({
				fallbackExpanded: false,
				recordingActive: true,
				webcamPreviewVisible: false,
			}),
		).toBe(false);
	});

	it("preserves manual fallback expansion outside recording", () => {
		expect(
			shouldExpandHudOverlayFallback({
				fallbackExpanded: true,
				recordingActive: false,
				webcamPreviewVisible: false,
			}),
		).toBe(true);
	});

	it("does not expand for webcam visibility outside recording", () => {
		expect(
			shouldExpandHudOverlayFallback({
				fallbackExpanded: false,
				recordingActive: false,
				webcamPreviewVisible: true,
			}),
		).toBe(false);
	});
});
