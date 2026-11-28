import { type Dispatch, type SetStateAction, useCallback } from "react";
import { toast } from "sonner";
import {
	clampTransitionDurationMs,
	DEFAULT_CLIP_TRANSITION_DURATION_MS,
	findClipJoinAtJoinMs,
	findNearestClipJoin,
	listAdjacentClipJoins,
	rippleClipTransitions,
	sanitizeClipTransitions,
	transitionDurationFitsJoin,
	type ClipJoin,
	type ClipTransition,
	type ClipTransitionType,
} from "../clipTransitions";
import type { ClipRegion, EditorEffectSection } from "../types";

type Translator = (
	key: string,
	fallback?: string,
	params?: Record<string, string | number>,
) => string;

interface Params {
	clipRegions: ClipRegion[];
	setClipRegions: Dispatch<SetStateAction<ClipRegion[]>>;
	clipTransitions: ClipTransition[];
	setClipTransitions: Dispatch<SetStateAction<ClipTransition[]>>;
	selectedTransitionId: string | null;
	setSelectedTransitionId: Dispatch<SetStateAction<string | null>>;
	selectedJoin: ClipJoin | null;
	setSelectedJoin: Dispatch<SetStateAction<ClipJoin | null>>;
	setActiveEffectSection: Dispatch<SetStateAction<EditorEffectSection>>;
	timelinePlayheadMs: number;
	nextTransitionIdRef: { current: number };
	t: Translator;
}

export function useClipTransitionCommands({
	clipRegions,
	clipTransitions,
	setClipTransitions,
	selectedTransitionId,
	setSelectedTransitionId,
	selectedJoin,
	setSelectedJoin,
	setActiveEffectSection,
	timelinePlayheadMs,
	nextTransitionIdRef,
	t,
}: Params) {
	const syncTransitions = useCallback(
		(clips: ClipRegion[]) => {
			setClipTransitions((current) => sanitizeClipTransitions(clips, current));
		},
		[setClipTransitions],
	);

	const handleSelectTransition = useCallback(
		(id: string | null) => {
			setSelectedTransitionId(id);
			if (id) {
				const transition = clipTransitions.find((item) => item.id === id);
				if (transition) {
					setSelectedJoin({
						joinMs: transition.joinMs,
						afterClipId: transition.afterClipId,
						beforeClipId: transition.beforeClipId,
					});
				}
				setActiveEffectSection("transitions");
			}
		},
		[
			clipTransitions,
			setActiveEffectSection,
			setSelectedJoin,
			setSelectedTransitionId,
		],
	);

	const handleSelectJoin = useCallback(
		(join: ClipJoin | null) => {
			setSelectedJoin(join);
			if (!join) {
				setSelectedTransitionId(null);
				return;
			}
			const existing = clipTransitions.find(
				(transition) => transition.joinMs === join.joinMs,
			);
			setSelectedTransitionId(existing?.id ?? null);
			setActiveEffectSection("transitions");
		},
		[clipTransitions, setActiveEffectSection, setSelectedJoin, setSelectedTransitionId],
	);

	const handleSelectNearestJoin = useCallback(() => {
		const join = findNearestClipJoin(clipRegions, Math.round(timelinePlayheadMs));
		if (!join) {
			toast.info(
				t(
					"editor.transitions.noJoin",
					"Split the clip first to create a cut where a transition can be added.",
				),
			);
			return;
		}
		handleSelectJoin(join);
	}, [clipRegions, handleSelectJoin, t, timelinePlayheadMs]);

	const upsertTransition = useCallback(
		(type: ClipTransitionType, durationMs: number) => {
			if (clipRegions.length < 2 || listAdjacentClipJoins(clipRegions).length === 0) {
				toast.info(
					t(
						"editor.transitions.needMultipleClips",
						"Split the timeline into at least two clips to add transitions.",
					),
				);
				return;
			}
			const join = selectedJoin ?? findNearestClipJoin(clipRegions, Math.round(timelinePlayheadMs));
			if (!join) {
				toast.info(
					t(
						"editor.transitions.noJoin",
						"Split the clip first to create a cut where a transition can be added.",
					),
				);
				return;
			}
			const clampedDuration = clampTransitionDurationMs(durationMs);
			if (!transitionDurationFitsJoin(clipRegions, join, clampedDuration)) {
				toast.warning(
					t(
						"editor.transitions.durationTooLong",
						"Duration is too long for this cut. Try a shorter transition.",
					),
				);
				return;
			}
			let selectedId: string | null = null;
			setClipTransitions((current) => {
				const existing = current.find((transition) => transition.joinMs === join.joinMs);
				if (existing) {
					selectedId = existing.id;
					return current.map((transition) =>
						transition.id === existing.id
							? { ...transition, type, durationMs: clampedDuration }
							: transition,
					);
				}
				const nextId = `clip-transition-${nextTransitionIdRef.current++}`;
				selectedId = nextId;
				return [
					...current,
					{
						id: nextId,
						joinMs: join.joinMs,
						afterClipId: join.afterClipId,
						beforeClipId: join.beforeClipId,
						type,
						durationMs: clampedDuration,
					},
				];
			});
			if (selectedId) {
				setSelectedTransitionId(selectedId);
			}
			setSelectedJoin(join);
			setActiveEffectSection("transitions");
		},
		[
			clipRegions,
			nextTransitionIdRef,
			selectedJoin,
			setActiveEffectSection,
			setClipTransitions,
			setSelectedJoin,
			setSelectedTransitionId,
			t,
			timelinePlayheadMs,
		],
	);

	const handleTransitionDurationChange = useCallback(
		(durationMs: number) => {
			if (!selectedTransitionId) return;
			const transition = clipTransitions.find((item) => item.id === selectedTransitionId);
			if (!transition) return;
			const join = findClipJoinAtJoinMs(clipRegions, transition.joinMs);
			if (!join) return;
			const clampedDuration = clampTransitionDurationMs(durationMs);
			if (!transitionDurationFitsJoin(clipRegions, join, clampedDuration)) {
				toast.warning(
					t(
						"editor.transitions.durationTooLong",
						"Duration is too long for this cut. Try a shorter transition.",
					),
				);
				return;
			}
			setClipTransitions((current) =>
				current.map((item) =>
					item.id === selectedTransitionId
						? { ...item, durationMs: clampedDuration }
						: item,
				),
			);
		},
		[clipRegions, clipTransitions, selectedTransitionId, setClipTransitions, t],
	);

	const handleRemoveTransition = useCallback(
		(id?: string) => {
			const targetId = id ?? selectedTransitionId;
			if (!targetId) return;
			setClipTransitions((current) => current.filter((transition) => transition.id !== targetId));
			if (selectedTransitionId === targetId) {
				setSelectedTransitionId(null);
			}
		},
		[selectedTransitionId, setClipTransitions, setSelectedTransitionId],
	);

	const handleRippleTransitionsAfterDelete = useCallback(
		(deletedClip: ClipRegion) => {
			setClipTransitions((current) => rippleClipTransitions(current, deletedClip));
			if (
				selectedTransitionId &&
				!clipTransitions.some(
					(transition) =>
						transition.id === selectedTransitionId &&
						transition.afterClipId !== deletedClip.id &&
						transition.beforeClipId !== deletedClip.id,
				)
			) {
				setSelectedTransitionId(null);
			}
		},
		[clipTransitions, selectedTransitionId, setClipTransitions, setSelectedTransitionId],
	);

	const selectedTransition = clipTransitions.find((transition) => transition.id === selectedTransitionId);
	const availableJoins = listAdjacentClipJoins(clipRegions);

	return {
		handleSelectTransition,
		handleSelectJoin,
		handleSelectNearestJoin,
		upsertTransition,
		handleTransitionDurationChange,
		handleRemoveTransition,
		handleRippleTransitionsAfterDelete,
		syncTransitions,
		selectedTransition,
		selectedJoin,
		availableJoins,
		defaultTransitionDurationMs: DEFAULT_CLIP_TRANSITION_DURATION_MS,
	};
}