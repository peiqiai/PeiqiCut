/**
 * Ripple-delete maths for the timeline.
 *
 * Kept free of React so the behaviour (shift later regions left, drop overlapping
 * ones, leave earlier ones alone) can be unit tested without driving the UI.
 */

export interface TimelineSpan {
	startMs: number;
	endMs: number;
}

/** True when the region overlaps the half-open deleted range. */
export function overlapsDeletedRange(region: TimelineSpan, deleted: TimelineSpan) {
	return region.endMs > deleted.startMs && region.startMs < deleted.endMs;
}

/**
 * Remove the regions that overlapped `deleted` and slide everything that started
 * after it left by its duration, so the timeline stays contiguous.
 *
 * `sourceStartMs` (when present on a clip) is intentionally left untouched: the
 * footage a clip points at must not change just because it moved on the timeline.
 */
export function rippleAfterDelete<T extends TimelineSpan>(
	regions: T[],
	deleted: TimelineSpan,
): T[] {
	const removedMs = Math.max(0, deleted.endMs - deleted.startMs);
	// Deleting an empty range must be a no-op; otherwise the overlap test would
	// treat a zero-width range as covering whatever it sits inside.
	if (removedMs <= 0) {
		return regions;
	}

	return regions
		.filter((region) => !overlapsDeletedRange(region, deleted))
		.map((region) =>
			region.startMs >= deleted.endMs
				? {
						...region,
						startMs: region.startMs - removedMs,
						endMs: region.endMs - removedMs,
					}
				: region,
		);
}
