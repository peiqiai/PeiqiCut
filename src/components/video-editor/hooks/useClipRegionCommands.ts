import type { Span } from "dnd-timeline";
import { type Dispatch, type MutableRefObject, type SetStateAction, useCallback } from "react";
import { toast } from "sonner";
import { planClipSpeedChange } from "../clipSpeedChange";
import { rippleAfterDelete } from "../clipRipple";
import type {
	AnnotationRegion,
	AudioRegion,
	CaptionCue,
	ClipRegion,
	EditorEffectSection,
	SpeedRegion,
	ZoomRegion,
} from "../types";
import { getClipSourceStartMs, getSafeClipSpeed } from "../types";

type Translator = (
	key: string,
	fallback?: string,
	params?: Record<string, string | number>,
) => string;

interface UseClipRegionCommandsParams {
	clipRegions: ClipRegion[];
	setClipRegions: Dispatch<SetStateAction<ClipRegion[]>>;
	zoomRegions: ZoomRegion[];
	setZoomRegions: Dispatch<SetStateAction<ZoomRegion[]>>;
	setAnnotationRegions: Dispatch<SetStateAction<AnnotationRegion[]>>;
	setSpeedRegions: Dispatch<SetStateAction<SpeedRegion[]>>;
	setAudioRegions: Dispatch<SetStateAction<AudioRegion[]>>;
	selectedClipId: string | null;
	setSelectedClipId: Dispatch<SetStateAction<string | null>>;
	setSelectedZoomId: Dispatch<SetStateAction<string | null>>;
	setSelectedAnnotationId: Dispatch<SetStateAction<string | null>>;
	setSelectedAudioId: Dispatch<SetStateAction<string | null>>;
	setSelectedCaptionId: Dispatch<SetStateAction<string | null>>;
	setAutoCaptions: Dispatch<SetStateAction<CaptionCue[]>>;
	setActiveEffectSection: Dispatch<SetStateAction<EditorEffectSection>>;
	nextClipIdRef: MutableRefObject<number>;
	onAfterClipDelete?: (deletedClip: ClipRegion) => void;
	t: Translator;
}

export function useClipRegionCommands({
	clipRegions,
	setClipRegions,
	zoomRegions,
	setZoomRegions,
	setAnnotationRegions,
	setSpeedRegions,
	setAudioRegions,
	selectedClipId,
	setSelectedClipId,
	setSelectedZoomId,
	setSelectedAnnotationId,
	setSelectedAudioId,
	setSelectedCaptionId,
	setAutoCaptions,
	setActiveEffectSection,
	nextClipIdRef,
	onAfterClipDelete,
	t,
}: UseClipRegionCommandsParams) {
	const handleSelectClip = useCallback(
		(id: string | null) => {
			setSelectedClipId(id);
			if (id) {
				setActiveEffectSection("clip");
				setSelectedZoomId(null);
				setSelectedAnnotationId(null);
				setSelectedAudioId(null);
				setSelectedCaptionId(null);
			} else {
				setActiveEffectSection((section) => (section === "clip" ? "scene" : section));
			}
		},
		[
			setActiveEffectSection,
			setSelectedAnnotationId,
			setSelectedAudioId,
			setSelectedCaptionId,
			setSelectedClipId,
			setSelectedZoomId,
		],
	);

	const handleClipSplit = useCallback(
		(splitMs: number) => {
			const target = clipRegions.find(
				(clip) => splitMs > clip.startMs && splitMs < clip.endMs,
			);
			if (!target) return;
			const leftId = `clip-${nextClipIdRef.current++}`;
			const rightId = `clip-${nextClipIdRef.current++}`;
			const splitAt = Math.round(splitMs);
			const left: ClipRegion = { ...target, id: leftId, endMs: splitAt };
			const right: ClipRegion = {
				...target,
				id: rightId,
				startMs: splitAt,
				// The right half must keep pointing at the footage it had before the split.
				sourceStartMs:
					getClipSourceStartMs(target) +
					(splitAt - target.startMs) * getSafeClipSpeed(target),
			};
			setClipRegions((current) =>
				current.flatMap((clip) => (clip.id === target.id ? [left, right] : [clip])),
			);
			if (selectedClipId === target.id) setSelectedClipId(leftId);
		},
		[clipRegions, nextClipIdRef, selectedClipId, setClipRegions, setSelectedClipId],
	);

	const handleClipSpanChange = useCallback(
		(id: string, span: Span) => {
			const oldClip = clipRegions.find((clip) => clip.id === id);
			const newStart = Math.round(span.start);
			const newEnd = Math.round(span.end);
			const removedSegments = oldClip
				? [
						...(newStart > oldClip.startMs
							? [{ startMs: oldClip.startMs, endMs: newStart }]
							: []),
						...(newEnd < oldClip.endMs
							? [{ startMs: newEnd, endMs: oldClip.endMs }]
							: []),
					]
				: [];

			if (oldClip) {
				const startDelta = newStart - oldClip.startMs;
				const endDelta = newEnd - oldClip.endMs;
				if (Math.abs(startDelta - endDelta) < 1 && Math.abs(startDelta) > 0) {
					setZoomRegions((current) =>
						current.map((zoom) =>
							zoom.startMs < oldClip.endMs && zoom.endMs > oldClip.startMs
								? {
										...zoom,
										startMs: zoom.startMs + startDelta,
										endMs: zoom.endMs + startDelta,
									}
								: zoom,
						),
					);
				}
			}

			if (removedSegments.length > 0) {
				const removeTrimmedRegions = <T extends { startMs: number; endMs: number }>(
					regions: T[],
				) =>
					regions.filter(
						(region) =>
							!removedSegments.some(
								(segment) =>
									region.startMs < segment.endMs &&
									region.endMs > segment.startMs,
							),
					);
				setZoomRegions((current) => removeTrimmedRegions(current));
				setAnnotationRegions((current) => removeTrimmedRegions(current));
				setSpeedRegions((current) => removeTrimmedRegions(current));
				setAudioRegions((current) => removeTrimmedRegions(current));
			}

			setClipRegions((current) =>
				current.map((clip) => {
					if (clip.id !== id) {
						return clip;
					}
					// Dragging the left edge trims the head, so the source start has to move
					// with it. The right edge only changes the length.
					const sourceStart = Math.max(
						0,
						getClipSourceStartMs(clip) + (newStart - clip.startMs) * getSafeClipSpeed(clip),
					);
					return {
						...clip,
						startMs: newStart,
						endMs: newEnd,
						sourceStartMs: Math.round(sourceStart),
					};
				}),
			);
		},
		[
			clipRegions,
			setAnnotationRegions,
			setAudioRegions,
			setClipRegions,
			setSpeedRegions,
			setZoomRegions,
		],
	);

	const handleClipSpeedChange = useCallback(
		(speed: number) => {
			if (!selectedClipId || !Number.isFinite(speed) || speed <= 0) return;
			const plan = planClipSpeedChange({ clipRegions, zoomRegions, selectedClipId, speed });
			if (!plan) return;
			if ("blockedReason" in plan) {
				toast.warning(
					plan.blockedReason === "clip-overlap"
						? t(
								"editor.timeline.speedClipOverlap",
								"Speed change would overlap the next clip. Move or split clips before slowing this section.",
							)
						: t(
								"editor.timeline.speedZoomOverlap",
								"Speed change would overlap another zoom. Move or delete the overlapping zoom first.",
							),
				);
				return;
			}
			setClipRegions(plan.clipRegions);
			setZoomRegions(plan.zoomRegions);
		},
		[clipRegions, selectedClipId, setClipRegions, setZoomRegions, t, zoomRegions],
	);

	const handleClipMutedChange = useCallback(
		(muted: boolean) => {
			if (!selectedClipId) return;
			setClipRegions((current) =>
				current.map((clip) => (clip.id === selectedClipId ? { ...clip, muted } : clip)),
			);
		},
		[selectedClipId, setClipRegions],
	);
	const handleClipShowSourceAudioChange = useCallback(
		(showSourceAudio: boolean) => {
			if (!selectedClipId) return;
			setClipRegions((current) =>
				current.map((clip) =>
					clip.id === selectedClipId ? { ...clip, showSourceAudio } : clip,
				),
			);
		},
		[selectedClipId, setClipRegions],
	);

	const handleClipDelete = useCallback(
		(id: string) => {
			const deletedClip = clipRegions.find((clip) => clip.id === id);
			if (!deletedClip) {
				setClipRegions((current) => current.filter((clip) => clip.id !== id));
				if (selectedClipId === id) setSelectedClipId(null);
				return;
			}

			// Ripple delete: everything after the removed clip slides left so the
			// timeline stays contiguous instead of leaving a hole behind.
			setClipRegions((current) =>
				rippleAfterDelete(
					current.filter((clip) => clip.id !== id),
					deletedClip,
				),
			);
			setZoomRegions((current) => rippleAfterDelete(current, deletedClip));
			setAnnotationRegions((current) => rippleAfterDelete(current, deletedClip));
			setSpeedRegions((current) => rippleAfterDelete(current, deletedClip));
			setAudioRegions((current) => rippleAfterDelete(current, deletedClip));
			setAutoCaptions((current) => rippleAfterDelete(current, deletedClip));

			if (selectedClipId === id) setSelectedClipId(null);
			onAfterClipDelete?.(deletedClip);
		},
		[
			clipRegions,
			onAfterClipDelete,
			selectedClipId,
			setAnnotationRegions,
			setAudioRegions,
			setAutoCaptions,
			setClipRegions,
			setSelectedClipId,
			setSpeedRegions,
			setZoomRegions,
		],
	);

	return {
		handleSelectClip,
		handleClipSplit,
		handleClipSpanChange,
		handleClipSpeedChange,
		handleClipMutedChange,
		handleClipShowSourceAudioChange,
		handleClipDelete,
	};
}
