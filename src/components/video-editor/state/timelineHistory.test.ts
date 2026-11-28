import { describe, expect, it } from "vitest";
import { createTimelineHistory } from "./timelineHistory";

type Snapshot = { clips: string[] };

const snap = (clips: string[]): Snapshot => ({ clips });

describe("createTimelineHistory", () => {
	it("undoes a delete back to the previous content", () => {
		const history = createTimelineHistory<Snapshot>({ coalesceWindowMs: 600 });
		const before = snap(["a", "b"]);
		const after = snap(["a"]);

		history.record("clipRegions", before, true, 1000);
		expect(history.canUndo()).toBe(true);

		const restored = history.undo(after);
		expect(restored).toEqual(before);
		expect(history.canUndo()).toBe(false);
		expect(history.canRedo()).toBe(true);
	});

	it("redoes the undone edit", () => {
		const history = createTimelineHistory<Snapshot>({ coalesceWindowMs: 600 });
		const before = snap(["a", "b"]);
		const after = snap(["a"]);

		history.record("clipRegions", before, true, 1000);
		history.undo(after);

		const reapplied = history.redo(before);
		expect(reapplied).toEqual(after);
	});

	it("treats a split followed by a delete as two separate steps", () => {
		const history = createTimelineHistory<Snapshot>({ coalesceWindowMs: 600 });
		const original = snap(["whole"]);

		// split at t=1000 -> structural, then delete at t=1100 (inside the coalesce window)
		history.record("clipRegions", original, true, 1000);
		history.record("clipRegions", snap(["left", "right"]), true, 1100);

		expect(history.size()).toBe(2);
	});

	it("collapses a continuous drag into one step", () => {
		const history = createTimelineHistory<Snapshot>({ coalesceWindowMs: 600 });
		const original = snap(["a", "b"]);

		history.record("clipRegions", original, false, 1000);
		history.record("clipRegions", snap(["a-short", "b"]), false, 1100);
		history.record("clipRegions", snap(["a-shorter", "b"]), false, 1200);

		expect(history.size()).toBe(1);
	});

	it("starts a new step once the coalesce window elapses", () => {
		const history = createTimelineHistory<Snapshot>({ coalesceWindowMs: 600 });
		const original = snap(["a", "b"]);

		history.record("clipRegions", original, false, 1000);
		history.record("clipRegions", snap(["a-short", "b"]), false, 2000);

		expect(history.size()).toBe(2);
	});

	it("records separate tracks independently", () => {
		const history = createTimelineHistory<Snapshot>({ coalesceWindowMs: 600 });

		history.record("clipRegions", snap(["a"]), false, 1000);
		history.record("zoomRegions", snap(["z"]), false, 1050);

		expect(history.size()).toBe(2);
	});

	it("drops the oldest step beyond the limit", () => {
		const history = createTimelineHistory<Snapshot>({ limit: 3, coalesceWindowMs: 0 });

		for (let index = 0; index < 5; index += 1) {
			history.record("clipRegions", snap([`step-${index}`]), true, index * 10);
		}

		expect(history.size()).toBe(3);
	});

	it("clears redo history after a new edit", () => {
		const history = createTimelineHistory<Snapshot>({ coalesceWindowMs: 600 });
		const original = snap(["a"]);

		history.record("clipRegions", original, true, 1000);
		history.undo(snap([]));
		expect(history.canRedo()).toBe(true);

		history.record("clipRegions", snap(["b"]), true, 2000);
		expect(history.canRedo()).toBe(false);
	});

	it("reset drops both stacks", () => {
		const history = createTimelineHistory<Snapshot>({ coalesceWindowMs: 600 });
		history.record("clipRegions", snap(["a"]), true, 1000);
		history.undo(snap([]));

		history.reset();

		expect(history.canUndo()).toBe(false);
		expect(history.canRedo()).toBe(false);
	});
});
