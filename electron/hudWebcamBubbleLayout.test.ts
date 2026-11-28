import { describe, expect, it } from "vitest";
import {
	clampHudWebcamBubbleBounds,
	defaultHudWebcamBubbleBounds,
	HUD_WEBCAM_BUBBLE_DEFAULT_SIZE,
	normalizeHudWebcamBubbleSize,
} from "./hudWebcamBubbleLayout";

describe("hudWebcamBubbleLayout", () => {
	const workArea = { x: 0, y: 0, width: 1920, height: 1080 };

	it("defaults to a square bubble in the bottom-right work area", () => {
		const bounds = defaultHudWebcamBubbleBounds(workArea);
		expect(bounds.width).toBe(HUD_WEBCAM_BUBBLE_DEFAULT_SIZE);
		expect(bounds.height).toBe(HUD_WEBCAM_BUBBLE_DEFAULT_SIZE);
		expect(bounds.x).toBe(1920 - HUD_WEBCAM_BUBBLE_DEFAULT_SIZE - 40);
		expect(bounds.y).toBe(1080 - HUD_WEBCAM_BUBBLE_DEFAULT_SIZE - 40);
	});

	it("does not impose a user min/max on bubble dimensions", () => {
		expect(normalizeHudWebcamBubbleSize(48)).toBe(48);
		expect(normalizeHudWebcamBubbleSize(2400)).toBe(2400);
		const next = clampHudWebcamBubbleBounds(
			{ x: 100, y: 100, width: 48, height: 64 },
			workArea,
		);
		expect(next.width).toBe(48);
		expect(next.height).toBe(64);
	});

	it("clamps oversized bounds into the work area", () => {
		const next = clampHudWebcamBubbleBounds(
			{ x: 5000, y: 5000, width: 400, height: 400 },
			workArea,
		);
		expect(next.x).toBeLessThanOrEqual(workArea.width - next.width);
		expect(next.y).toBeLessThanOrEqual(workArea.height - next.height);
	});
});