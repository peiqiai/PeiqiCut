/* biome-ignore-all lint/correctness/useExhaustiveDependencies: mutable timeline bootstrap refs intentionally do not trigger effects. */
import { type MutableRefObject, useCallback, useEffect, useMemo } from "react";
import { deriveNextId } from "../projectPersistence";
import type { useTimelineState } from "../state/useTimelineState";
import { sanitizeClipTransitions } from "../clipTransitions";
import {
	type CaptionCue,
	clipsToTrims,
	extendAutoFullTrackClip,
	getClipSourceEndMs,
	getTimelineDurationMs,
	mapSourceTimeToTimelineTime,
	mapTimelineTimeToSourceTime,
	type SpeedRegion,
	type TrimRegion,
	trimsToClips,
	type WebcamLayoutRegion,
	type ZoomRegion,
} from "../types";

function trimRegionsMatch(current: TrimRegion[], next: TrimRegion[]): boolean {
	if (current.length !== next.length) {
		return false;
	}
	return current.every(
		(region, index) =>
			region.id === next[index]?.id &&
			region.startMs === next[index]?.startMs &&
			region.endMs === next[index]?.endMs,
	);
}

type Input = {
	timeline: ReturnType<typeof useTimelineState>;
	duration: number;
	currentTime: number;
	nextClipIdRef: MutableRefObject<number>;
	initializedRef: MutableRefObject<boolean>;
	autoFullTrackIdRef: MutableRefObject<string | null>;
	autoFullTrackEndRef: MutableRefObject<number | null>;
};

export function useTimelineProjection({
	timeline,
	duration,
	currentTime,
	nextClipIdRef,
	initializedRef,
	autoFullTrackIdRef,
	autoFullTrackEndRef,
}: Input) {
	const { clipRegions, trimRegions, speedRegions, zoomRegions, webcamLayoutRegions, autoCaptions } =
		timeline;

	useEffect(() => {
		const totalMs = Math.round(duration * 1000);
		if (totalMs <= 0) return;
		if (!initializedRef.current) {
			if (clipRegions.length === 0) {
				const nextRegions =
					trimRegions.length > 0
						? trimsToClips(trimRegions, totalMs)
						: (() => {
								const id = `clip-${nextClipIdRef.current++}`;
								autoFullTrackIdRef.current = id;
								autoFullTrackEndRef.current = totalMs;
								return [{ id, startMs: 0, endMs: totalMs, speed: 1 as const }];
							})();
				if (trimRegions.length > 0) {
					nextClipIdRef.current = deriveNextId(
						"clip",
						nextRegions.map(({ id }) => id),
					);
				}
				timeline.setClipRegions(nextRegions);
			}
			initializedRef.current = true;
			return;
		}

		const extended = extendAutoFullTrackClip(
			clipRegions,
			autoFullTrackIdRef.current,
			autoFullTrackEndRef.current,
			totalMs,
		);
		if (!extended) return;
		autoFullTrackEndRef.current = totalMs;
		timeline.setClipRegions(extended);
	}, [duration, clipRegions, trimRegions, nextClipIdRef, timeline.setClipRegions]);

	useEffect(() => {
		const totalMs = Math.round(duration * 1000);
		if (totalMs > 0 && clipRegions.length > 0) {
			const nextTrims = clipsToTrims(clipRegions, totalMs);
			timeline.setTrimRegions((current) =>
				trimRegionsMatch(current, nextTrims) ? current : nextTrims,
			);
		}
	}, [clipRegions, duration, timeline.setTrimRegions]);

	useEffect(() => {
		timeline.setClipTransitions((current) => {
			const next = sanitizeClipTransitions(clipRegions, current);
			if (
				next.length === current.length &&
				next.every(
					(transition, index) =>
						transition.id === current[index]?.id &&
						transition.joinMs === current[index]?.joinMs &&
						transition.type === current[index]?.type &&
						transition.durationMs === current[index]?.durationMs,
				)
			) {
				return current;
			}
			return next;
		});
	}, [clipRegions, timeline.setClipTransitions]);

	const toSourceTime = useCallback(
		(timeMs: number) => mapTimelineTimeToSourceTime(timeMs, clipRegions),
		[clipRegions],
	);
	const toTimelineTime = useCallback(
		(timeMs: number) => mapSourceTimeToTimelineTime(timeMs, clipRegions),
		[clipRegions],
	);
	const effectiveZoomRegions = useMemo<ZoomRegion[]>(
		() =>
			zoomRegions.map((region) => ({
				...region,
				startMs: toSourceTime(region.startMs),
				endMs: toSourceTime(region.endMs),
			})),
		[zoomRegions, toSourceTime],
	);
	const effectiveWebcamLayoutRegions = useMemo<WebcamLayoutRegion[]>(
		() =>
			webcamLayoutRegions.map((region) => ({
				...region,
				startMs: toSourceTime(region.startMs),
				endMs: toSourceTime(region.endMs),
			})),
		[webcamLayoutRegions, toSourceTime],
	);
	const effectiveCaptionRegions = useMemo<CaptionCue[]>(
		() =>
			autoCaptions.map((cue) => ({
				...cue,
				startMs: toTimelineTime(cue.startMs),
				endMs: toTimelineTime(cue.endMs),
			})),
		[autoCaptions, toTimelineTime],
	);
	const timelinePlayheadTime = useMemo(
		() => toTimelineTime(currentTime * 1000) / 1000,
		[currentTime, toTimelineTime],
	);
	const timelineDuration = useMemo(
		() => getTimelineDurationMs(clipRegions, duration * 1000) / 1000,
		[clipRegions, duration],
	);
	const effectiveSpeedRegions = useMemo<SpeedRegion[]>(() => {
		const clipDerived = clipRegions
			.filter(({ speed }) => speed !== 1)
			.map((clip) => ({
				id: `clip-speed-${clip.id}`,
				startMs: clip.startMs,
				endMs: getClipSourceEndMs(clip),
				speed: clip.speed as SpeedRegion["speed"],
			}));
		if (clipDerived.length === 0) return speedRegions;
		return [
			...speedRegions,
			...clipDerived.filter(
				(candidate) =>
					!speedRegions.some(
						(region) =>
							region.endMs > candidate.startMs && region.startMs < candidate.endMs,
					),
			),
		];
	}, [clipRegions, speedRegions]);

	return {
		mapTimelineTimeToSourceTime: toSourceTime,
		mapSourceTimeToTimelineTime: toTimelineTime,
		effectiveZoomRegions,
		effectiveWebcamLayoutRegions,
		effectiveCaptionRegions,
		timelinePlayheadTime,
		timelineDuration,
		effectiveSpeedRegions,
	};
}
