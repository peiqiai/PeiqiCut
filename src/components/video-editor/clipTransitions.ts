import {
	type ClipRegion,
	getSafeClipSpeed,
	mapTimelineTimeToSourceTime,
	sortClipRegions,
} from "./types";

export type ClipTransitionType = "crossfade" | "dipToBlack" | "slideLeft";

export interface ClipTransition {
	id: string;
	/** Timeline position at the cut between the outgoing and incoming clip. */
	joinMs: number;
	afterClipId: string;
	beforeClipId: string;
	type: ClipTransitionType;
	durationMs: number;
}

export const DEFAULT_CLIP_TRANSITION_DURATION_MS = 500;
export const CLIP_TRANSITION_DURATION_MIN_MS = 300;
export const CLIP_TRANSITION_DURATION_MAX_MS = 800;

export interface ClipJoin {
	joinMs: number;
	afterClipId: string;
	beforeClipId: string;
}

export interface ClipTransitionBlendState {
	transition: ClipTransition;
	progress: number;
	outgoingSourceMs: number;
	incomingSourceMs: number;
	outgoingAlpha: number;
	incomingAlpha: number;
	overlayAlpha: number;
	slideOffset: number;
}

export const CLIP_TRANSITION_TYPE_LABELS: Record<ClipTransitionType, string> = {
	crossfade: "Crossfade",
	dipToBlack: "Dip to black",
	slideLeft: "Slide left",
};

export function clampTransitionDurationMs(durationMs: number): number {
	return Math.max(
		CLIP_TRANSITION_DURATION_MIN_MS,
		Math.min(CLIP_TRANSITION_DURATION_MAX_MS, Math.round(durationMs)),
	);
}

export function listAdjacentClipJoins(clips: ClipRegion[]): ClipJoin[] {
	const sorted = sortClipRegions(clips);
	const joins: ClipJoin[] = [];
	for (let index = 0; index < sorted.length - 1; index += 1) {
		const left = sorted[index];
		const right = sorted[index + 1];
		if (Math.abs(left.endMs - right.startMs) > 1) {
			continue;
		}
		joins.push({
			joinMs: left.endMs,
			afterClipId: left.id,
			beforeClipId: right.id,
		});
	}
	return joins;
}

export function findClipJoinAtJoinMs(clips: ClipRegion[], joinMs: number): ClipJoin | null {
	return (
		listAdjacentClipJoins(clips).find((join) => Math.abs(join.joinMs - joinMs) < 1) ?? null
	);
}

export function findNearestClipJoin(clips: ClipRegion[], timelineMs: number): ClipJoin | null {
	const joins = listAdjacentClipJoins(clips);
	if (joins.length === 0) {
		return null;
	}
	let nearest = joins[0];
	let nearestDistance = Math.abs(timelineMs - nearest.joinMs);
	for (const join of joins.slice(1)) {
		const distance = Math.abs(timelineMs - join.joinMs);
		if (distance < nearestDistance) {
			nearest = join;
			nearestDistance = distance;
		}
	}
	return nearest;
}

function easeTransitionProgress(progress: number): number {
	const clamped = Math.max(0, Math.min(1, progress));
	return clamped * clamped * (3 - 2 * clamped);
}

function getSampleTimelineMs(
	joinMs: number,
	durationMs: number,
	side: "outgoing" | "incoming",
	progress: number,
): number {
	const halfDuration = durationMs / 2;
	if (side === "outgoing") {
		return joinMs - (1 - progress) * halfDuration;
	}
	return joinMs + progress * halfDuration;
}

export function getClipTransitionBlendState(
	timelineMs: number,
	clips: ClipRegion[],
	transitions: ClipTransition[],
): ClipTransitionBlendState | null {
	if (clips.length < 2 || transitions.length === 0) {
		return null;
	}
	const roundedTimelineMs = Math.round(timelineMs);
	for (const transition of transitions) {
		const durationMs = clampTransitionDurationMs(transition.durationMs);
		const windowStart = transition.joinMs - durationMs / 2;
		const windowEnd = transition.joinMs + durationMs / 2;
		if (roundedTimelineMs < windowStart || roundedTimelineMs > windowEnd) {
			continue;
		}
		const rawProgress = (roundedTimelineMs - windowStart) / durationMs;
		const progress = easeTransitionProgress(rawProgress);
		const outgoingTimelineMs = getSampleTimelineMs(
			transition.joinMs,
			durationMs,
			"outgoing",
			progress,
		);
		const incomingTimelineMs = getSampleTimelineMs(
			transition.joinMs,
			durationMs,
			"incoming",
			progress,
		);
		const outgoingSourceMs = mapTimelineTimeToSourceTime(outgoingTimelineMs, clips);
		const incomingSourceMs = mapTimelineTimeToSourceTime(incomingTimelineMs, clips);

		if (transition.type === "dipToBlack") {
			const dip = Math.sin(progress * Math.PI);
			return {
				transition,
				progress,
				outgoingSourceMs,
				incomingSourceMs,
				outgoingAlpha: 1 - dip,
				incomingAlpha: 1 - dip,
				overlayAlpha: dip,
				slideOffset: 0,
			};
		}

		if (transition.type === "slideLeft") {
			return {
				transition,
				progress,
				outgoingSourceMs,
				incomingSourceMs,
				outgoingAlpha: 1,
				incomingAlpha: 1,
				overlayAlpha: 0,
				slideOffset: (1 - progress) * 1,
			};
		}

		return {
			transition,
			progress,
			outgoingSourceMs,
			incomingSourceMs,
			outgoingAlpha: 1 - progress,
			incomingAlpha: progress,
			overlayAlpha: 0,
			slideOffset: 0,
		};
	}
	return null;
}

export function maxTransitionDurationForJoin(clips: ClipRegion[], join: ClipJoin): number {
	const afterClip = clips.find((clip) => clip.id === join.afterClipId);
	const beforeClip = clips.find((clip) => clip.id === join.beforeClipId);
	if (!afterClip || !beforeClip) {
		return CLIP_TRANSITION_DURATION_MAX_MS;
	}
	const afterSpan = afterClip.endMs - afterClip.startMs;
	const beforeSpan = beforeClip.endMs - beforeClip.startMs;
	const maxByClips = Math.min(afterSpan, beforeSpan) * 0.5;
	return clampTransitionDurationMs(
		Math.min(CLIP_TRANSITION_DURATION_MAX_MS, Math.max(CLIP_TRANSITION_DURATION_MIN_MS, maxByClips)),
	);
}

export function rippleClipTransitions(
	transitions: ClipTransition[],
	deletedClip: ClipRegion,
): ClipTransition[] {
	const delta = deletedClip.endMs - deletedClip.startMs;
	return transitions
		.filter(
			(transition) =>
				transition.afterClipId !== deletedClip.id &&
				transition.beforeClipId !== deletedClip.id,
		)
		.map((transition) =>
			transition.joinMs > deletedClip.endMs
				? { ...transition, joinMs: Math.max(0, transition.joinMs - delta) }
				: transition,
		);
}

export function sanitizeClipTransitions(
	clips: ClipRegion[],
	transitions: ClipTransition[],
): ClipTransition[] {
	const joins = listAdjacentClipJoins(clips);
	return transitions.filter((transition) =>
		joins.some(
			(join) =>
				join.joinMs === transition.joinMs &&
				join.afterClipId === transition.afterClipId &&
				join.beforeClipId === transition.beforeClipId,
		),
	);
}

export function transitionDurationFitsJoin(
	clips: ClipRegion[],
	join: ClipJoin,
	durationMs: number,
): boolean {
	const afterClip = clips.find((clip) => clip.id === join.afterClipId);
	const beforeClip = clips.find((clip) => clip.id === join.beforeClipId);
	if (!afterClip || !beforeClip) {
		return false;
	}
	const half = clampTransitionDurationMs(durationMs) / 2;
	return join.joinMs - half >= afterClip.startMs && join.joinMs + half <= beforeClip.endMs;
}

export function getClipPlaybackRateAtTimelineMs(timelineMs: number, clips: ClipRegion[]): number {
	const clip = sortClipRegions(clips).find(
		(region) => timelineMs >= region.startMs && timelineMs < region.endMs,
	);
	return clip ? getSafeClipSpeed(clip) : 1;
}