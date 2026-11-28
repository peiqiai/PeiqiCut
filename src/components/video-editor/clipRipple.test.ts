import { describe, expect, it } from "vitest";
import { rippleAfterDelete } from "./clipRipple";

type Clip = {
	id: string;
	startMs: number;
	endMs: number;
	sourceStartMs?: number;
};

const clip = (id: string, startMs: number, endMs: number, sourceStartMs?: number): Clip => ({
	id,
	startMs,
	endMs,
	sourceStartMs,
});

describe("rippleAfterDelete", () => {
	it("slides later clips left by the deleted duration", () => {
		const clips = [clip("b", 1000, 2000, 5000), clip("c", 2000, 3000, 6000)];

		const result = rippleAfterDelete(clips, { startMs: 0, endMs: 1000 });

		expect(result).toEqual([clip("b", 0, 1000, 5000), clip("c", 1000, 2000, 6000)]);
	});

	it("leaves earlier clips untouched", () => {
		const clips = [clip("a", 0, 1000), clip("c", 2000, 3000)];

		const result = rippleAfterDelete(clips, { startMs: 1000, endMs: 2000 });

		expect(result).toEqual([clip("a", 0, 1000), clip("c", 1000, 2000)]);
	});

	it("drops regions that overlapped the deleted range", () => {
		const clips = [clip("a", 0, 1000), clip("b", 1500, 2500), clip("c", 2500, 3000)];

		const result = rippleAfterDelete(clips, { startMs: 1000, endMs: 2500 });

		expect(result.map((entry) => entry.id)).toEqual(["a", "c"]);
		expect(result[1]).toEqual(clip("c", 1000, 1500));
	});

	it("does nothing when the last clip is deleted", () => {
		const clips = [clip("a", 0, 1000)];

		const result = rippleAfterDelete(clips, { startMs: 1000, endMs: 2000 });

		expect(result).toEqual([clip("a", 0, 1000)]);
	});

	it("keeps the timeline contiguous when the first clip is deleted", () => {
		const clips = [clip("b", 1000, 4000, 9000)];

		const result = rippleAfterDelete(clips, { startMs: 0, endMs: 1000 });

		expect(result[0].startMs).toBe(0);
		expect(result[0].endMs).toBe(3000);
		// Footage reference must not move with the timeline position.
		expect(result[0].sourceStartMs).toBe(9000);
	});

	it("handles a zero-length deleted range without shifting", () => {
		const clips = [clip("a", 0, 1000)];

		const result = rippleAfterDelete(clips, { startMs: 500, endMs: 500 });

		expect(result).toEqual([clip("a", 0, 1000)]);
	});
});
