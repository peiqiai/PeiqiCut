import type { Span } from "dnd-timeline";
import { useCallback, useMemo } from "react";
import type { ClipRegion, WebcamLayoutRegion } from "../../../types";
import { timelineNotifications } from "../utils/timelineNotifications";

interface UseTimelineWebcamLayoutActionsParams {
	timeline: {
		videoDuration: number;
		totalMs: number;
		currentTimeMs: number;
	};
	regions: {
		webcamLayout: WebcamLayoutRegion[];
		clip: ClipRegion[];
	};
	onWebcamLayoutAdded: (span: Span) => void;
}

export function useTimelineWebcamLayoutActions({
	timeline,
	regions,
	onWebcamLayoutAdded,
}: UseTimelineWebcamLayoutActionsParams) {
	const { videoDuration, totalMs, currentTimeMs } = timeline;
	const { webcamLayout: webcamLayoutRegions, clip: clipRegions } = regions;
	const defaultRegionDurationMs = useMemo(() => Math.min(1000, totalMs), [totalMs]);

	const canPlaceWebcamLayoutAtMs = useCallback(
		(startMs: number) => {
			if (!videoDuration || videoDuration === 0 || totalMs === 0) {
				return false;
			}

			const defaultDuration = Math.min(defaultRegionDurationMs, totalMs);
			if (defaultDuration <= 0) {
				return false;
			}

			const startPos = Math.max(0, Math.min(startMs, totalMs));
			const activeClip =
				clipRegions.length === 0
					? { startMs: 0, endMs: totalMs }
					: clipRegions.find((clip) => startPos >= clip.startMs && startPos < clip.endMs);
			if (!activeClip) {
				return false;
			}

			const sorted = [...webcamLayoutRegions].sort((a, b) => a.startMs - b.startMs);
			const nextRegion = sorted.find((region) => region.startMs > startPos);
			const gapToNextClipEdge = activeClip.endMs - startPos;
			const gapToNextRegion = nextRegion ? nextRegion.startMs - startPos : gapToNextClipEdge;
			const availableDuration = Math.min(gapToNextClipEdge, gapToNextRegion);

			const isOverlapping = sorted.some(
				(region) => startPos >= region.startMs && startPos < region.endMs,
			);

			return !isOverlapping && availableDuration >= defaultDuration;
		},
		[videoDuration, totalMs, defaultRegionDurationMs, clipRegions, webcamLayoutRegions],
	);

	const addWebcamLayoutAtMs = useCallback(
		(startMs: number) => {
			if (!videoDuration || videoDuration === 0 || totalMs === 0) {
				return;
			}

			const defaultDuration = Math.min(defaultRegionDurationMs, totalMs);
			if (defaultDuration <= 0) {
				return;
			}

			const startPos = Math.max(0, Math.min(startMs, totalMs));
			if (!canPlaceWebcamLayoutAtMs(startPos)) {
				timelineNotifications.error(
					"Cannot place layout here",
					"A layout block already exists here or there is not enough room before the next block or clip end.",
				);
				return;
			}

			onWebcamLayoutAdded({ start: startPos, end: startPos + defaultDuration });
		},
		[
			videoDuration,
			totalMs,
			defaultRegionDurationMs,
			canPlaceWebcamLayoutAtMs,
			onWebcamLayoutAdded,
		],
	);

	const handleAddWebcamLayout = useCallback(() => {
		if (!videoDuration || videoDuration === 0 || totalMs === 0) {
			return;
		}
		addWebcamLayoutAtMs(currentTimeMs);
	}, [videoDuration, totalMs, currentTimeMs, addWebcamLayoutAtMs]);

	return {
		canPlaceWebcamLayoutAtMs,
		addWebcamLayoutAtMs,
		handleAddWebcamLayout,
	};
}