/**
 * Pure undo/redo stack for timeline edits.
 *
 * Kept free of React so the semantics (coalescing, structural steps, limits) can
 * be unit tested without mounting the editor.
 */

export interface TimelineHistoryOptions {
	/** Maximum number of undo steps retained. */
	limit?: number;
	/** Consecutive non-structural edits to the same track inside this window collapse into one step. */
	coalesceWindowMs?: number;
}

export interface TimelineHistory<T> {
	record(key: string, snapshot: T, structural?: boolean, now?: number): void;
	undo(current: T): T | null;
	redo(current: T): T | null;
	reset(): void;
	canUndo(): boolean;
	canRedo(): boolean;
	size(): number;
}

export function createTimelineHistory<T>(
	options: TimelineHistoryOptions = {},
): TimelineHistory<T> {
	const limit = Math.max(1, options.limit ?? 60);
	const coalesceWindowMs = Math.max(0, options.coalesceWindowMs ?? 600);

	let past: T[] = [];
	let future: T[] = [];
	let lastKey: string | null = null;
	let lastAt = 0;

	return {
		record(key, snapshot, structural = false, now = Date.now()) {
			// Adding or removing an item is always its own step; only continuous edits
			// (dragging an edge) collapse, otherwise a quick split + delete would undo
			// as a single action.
			if (!structural && lastKey === key && now - lastAt < coalesceWindowMs) {
				lastAt = now;
				return;
			}

			past.push(snapshot);
			if (past.length > limit) {
				past = past.slice(past.length - limit);
			}
			future = [];
			lastKey = structural ? null : key;
			lastAt = now;
		},

		undo(current) {
			const previous = past.pop();
			if (previous === undefined) {
				return null;
			}
			future.push(current);
			lastKey = null;
			return previous;
		},

		redo(current) {
			const next = future.pop();
			if (next === undefined) {
				return null;
			}
			past.push(current);
			lastKey = null;
			return next;
		},

		reset() {
			past = [];
			future = [];
			lastKey = null;
			lastAt = 0;
		},

		canUndo: () => past.length > 0,
		canRedo: () => future.length > 0,
		size: () => past.length,
	};
}
