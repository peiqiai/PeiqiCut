import type { Range } from "dnd-timeline";
import { useCallback, useEffect, useMemo, useState, type RefObject, type WheelEvent } from "react";
import { createInitialRange, normalizeWheelDeltaToPixels } from "../core/time";

interface UseTimelineRangeParams {
	totalMs: number;
	timelineContainerRef: RefObject<HTMLDivElement>;
}

export interface TimelineWheelPanDeltaInput {
	deltaX: number;
	deltaY: number;
	deltaMode: number;
	shiftKey?: boolean;
	altKey?: boolean;
	ctrlKey?: boolean;
	metaKey?: boolean;
	canScrollVertically?: boolean;
}

export function resolveTimelineWheelPanDeltaPx({
	deltaX,
	deltaY,
	deltaMode,
	shiftKey = false,
	altKey = false,
	ctrlKey = false,
	metaKey = false,
	canScrollVertically = true,
}: TimelineWheelPanDeltaInput) {
	if ((ctrlKey || metaKey) && !shiftKey && !altKey) {
		return 0;
	}

	if (Math.abs(deltaX) > 0) {
		return normalizeWheelDeltaToPixels(deltaX, deltaMode);
	}

	if ((shiftKey || altKey || !canScrollVertically) && Math.abs(deltaY) > 0) {
		return normalizeWheelDeltaToPixels(deltaY, deltaMode);
	}

	return 0;
}

export function useTimelineRange({ totalMs, timelineContainerRef }: UseTimelineRangeParams) {
	const [range, setRange] = useState<Range>(() => createInitialRange(totalMs));

	useEffect(() => {
		setRange(createInitialRange(totalMs));
	}, [totalMs]);

	const clampedRange = useMemo<Range>(() => {
		if (totalMs === 0) {
			return range;
		}
		return {
			start: Math.max(0, Math.min(range.start, totalMs)),
			end: Math.min(range.end, totalMs),
		};
	}, [range, totalMs]);

	const panTimelineRange = useCallback(
		(deltaMs: number) => {
			if (!Number.isFinite(deltaMs) || deltaMs === 0 || totalMs <= 0) {
				return;
			}

			setRange((previous) => {
				const visibleSpan = Math.max(1, previous.end - previous.start);
				const maxStart = Math.max(0, totalMs - visibleSpan);
				const nextStart = Math.max(0, Math.min(previous.start + deltaMs, maxStart));
				return { start: nextStart, end: nextStart + visibleSpan };
			});
		},
		[totalMs],
	);

	const MIN_VISIBLE_SPAN_MS = 400;

	const applyTimelineWheelPan = useCallback(
		(event: globalThis.WheelEvent) => {
			// Ctrl/Cmd + wheel zooms the timeline around the pointer. Previously this
			// branch returned with nobody handling it, so the gesture did nothing.
			if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && totalMs > 0) {
				const container = timelineContainerRef.current;
				const width = container?.clientWidth ?? 0;
				if (!container || width <= 0) {
					return;
				}
				const visibleSpan = clampedRange.end - clampedRange.start;
				if (visibleSpan <= 0) {
					return;
				}
				event.preventDefault();
				const rect = container.getBoundingClientRect();
				const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / width));
				const anchorMs = clampedRange.start + ratio * visibleSpan;
				const wheelPx = normalizeWheelDeltaToPixels(event.deltaY, event.deltaMode);
				const nextSpan = Math.max(
					MIN_VISIBLE_SPAN_MS,
					Math.min(totalMs, visibleSpan * Math.exp(wheelPx * 0.002)),
				);
				const nextStart = Math.max(0, Math.min(anchorMs - ratio * nextSpan, totalMs - nextSpan));
				setRange({ start: nextStart, end: nextStart + nextSpan });
				return;
			}

			if (totalMs <= 0) {
				return;
			}

			const container = timelineContainerRef.current;
			const horizontalDeltaPx = resolveTimelineWheelPanDeltaPx({
				deltaX: event.deltaX,
				deltaY: event.deltaY,
				deltaMode: event.deltaMode,
				shiftKey: event.shiftKey,
				altKey: event.altKey,
				ctrlKey: event.ctrlKey,
				metaKey: event.metaKey,
				canScrollVertically: container
					? container.scrollHeight > container.clientHeight + 1
					: true,
			});

			if (horizontalDeltaPx === 0) {
				return;
			}

			const containerWidth = container?.clientWidth ?? 0;
			const visibleRangeMs = clampedRange.end - clampedRange.start;
			if (containerWidth <= 0 || visibleRangeMs <= 0) {
				return;
			}

			event.preventDefault();
			const deltaMs = (horizontalDeltaPx / containerWidth) * visibleRangeMs;
			panTimelineRange(deltaMs);
		},
		[clampedRange.end, clampedRange.start, panTimelineRange, timelineContainerRef, totalMs],
	);

	const handleTimelineWheel = useCallback(
		(event: WheelEvent<HTMLDivElement>) => {
			applyTimelineWheelPan(event.nativeEvent);
		},
		[applyTimelineWheelPan],
	);

	useEffect(() => {
		const container = timelineContainerRef.current;
		if (!container) {
			return;
		}
		const onWheel = (event: globalThis.WheelEvent) => {
			applyTimelineWheelPan(event);
		};
		container.addEventListener("wheel", onWheel, { passive: false });
		return () => container.removeEventListener("wheel", onWheel);
	}, [applyTimelineWheelPan, timelineContainerRef]);

	return {
		range,
		setRange,
		clampedRange,
		handleTimelineWheel,
		panTimelineRange,
	};
}



