import { describe, expect, it, vi, beforeEach } from "vitest";
import {
	applyClipTransitionVisuals,
	resetClipTransitionVisualCache,
} from "./clipTransitionVisual";
import type { ClipTransitionBlendState } from "../clipTransitions";

function mockVideo(currentTimeSec = 0): HTMLVideoElement {
	return {
		currentTime: currentTimeSec,
		pause: vi.fn(),
		play: vi.fn().mockResolvedValue(undefined),
	} as unknown as HTMLVideoElement;
}

function blend(partial: Partial<ClipTransitionBlendState> = {}): ClipTransitionBlendState {
	return {
		transition: {
			id: "t1",
			joinMs: 5000,
			afterClipId: "a",
			beforeClipId: "b",
			type: "crossfade",
			durationMs: 500,
		},
		progress: 0.5,
		outgoingSourceMs: 4900,
		incomingSourceMs: 5100,
		outgoingAlpha: 0.5,
		incomingAlpha: 0.5,
		overlayAlpha: 0,
		slideOffset: 0,
		...partial,
	};
}

describe("applyClipTransitionVisuals seek policy", () => {
	beforeEach(() => {
		resetClipTransitionVisualCache();
	});

	it("does not seek main video on every playing tick", () => {
		const main = mockVideo(4.9);
		const secondary = mockVideo(5.1);
		const mainSprite = { alpha: 1, x: 0, y: 0 } as never;
		const secondarySprite = { alpha: 0, x: 0, y: 0 } as never;

		const params = {
			blend: blend(),
			mainVideo: main,
			secondaryVideo: secondary,
			mainSprite,
			secondarySprite,
			dipOverlay: null,
			stageWidth: 1920,
			baseOffset: { x: 0, y: 0 },
			videoDrawWidth: 1920,
			isPlaying: true,
		};

		applyClipTransitionVisuals(params);
		const afterFirst = main.currentTime;

		applyClipTransitionVisuals({
			...params,
			blend: blend({ outgoingSourceMs: 4916, incomingSourceMs: 5116 }),
		});

		expect(main.currentTime).toBe(afterFirst);
	});

	it("seeks when paused and transition sample times move", () => {
		const main = mockVideo(0);
		const secondary = mockVideo(0);
		const mainSprite = { alpha: 1, x: 0, y: 0 } as never;

		applyClipTransitionVisuals({
			blend: blend({ outgoingSourceMs: 4800, incomingSourceMs: 5200 }),
			mainVideo: main,
			secondaryVideo: secondary,
			mainSprite,
			secondarySprite: { alpha: 0, x: 0, y: 0 } as never,
			dipOverlay: null,
			stageWidth: 1920,
			baseOffset: { x: 0, y: 0 },
			videoDrawWidth: 1920,
			isPlaying: false,
		});

		expect(main.currentTime).toBeCloseTo(4.8, 2);
		expect(secondary.currentTime).toBeCloseTo(5.2, 2);
	});
});