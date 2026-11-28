import { describe, expect, it } from "vitest";
import type { ClipRegion } from "./types";
import {
	findNearestClipJoin,
	getClipTransitionBlendState,
	listAdjacentClipJoins,
	sanitizeClipTransitions,
	type ClipTransition,
} from "./clipTransitions";

const clips: ClipRegion[] = [
	{ id: "a", startMs: 0, endMs: 3000, speed: 1, sourceStartMs: 0 },
	{ id: "b", startMs: 3000, endMs: 6000, speed: 1, sourceStartMs: 4000 },
];

describe("clipTransitions", () => {
	it("lists adjacent joins", () => {
		expect(listAdjacentClipJoins(clips)).toEqual([
			{ joinMs: 3000, afterClipId: "a", beforeClipId: "b" },
		]);
	});

	it("computes crossfade blend in the transition window", () => {
		const transitions: ClipTransition[] = [
			{
				id: "t1",
				joinMs: 3000,
				afterClipId: "a",
				beforeClipId: "b",
				type: "crossfade",
				durationMs: 600,
			},
		];
		const blend = getClipTransitionBlendState(3000, clips, transitions);
		expect(blend).not.toBeNull();
		expect(blend?.outgoingAlpha).toBeCloseTo(0.5, 2);
		expect(blend?.incomingAlpha).toBeCloseTo(0.5, 2);
	});

	it("drops invalid transitions after edits", () => {
		const transitions: ClipTransition[] = [
			{
				id: "t1",
				joinMs: 3000,
				afterClipId: "a",
				beforeClipId: "b",
				type: "crossfade",
				durationMs: 500,
			},
		];
		expect(sanitizeClipTransitions(clips.slice(0, 1), transitions)).toEqual([]);
	});

	it("finds nearest join", () => {
		expect(findNearestClipJoin(clips, 3100)?.joinMs).toBe(3000);
	});
});