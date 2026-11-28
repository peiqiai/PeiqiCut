import { Trash } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import type { useI18n } from "@/contexts/I18nContext";
import {
	CLIP_TRANSITION_DURATION_MAX_MS,
	CLIP_TRANSITION_DURATION_MIN_MS,
	CLIP_TRANSITION_TYPE_LABELS,
	type ClipJoin,
	type ClipTransition,
	type ClipTransitionType,
	maxTransitionDurationForJoin,
} from "./clipTransitions";
import type { ClipRegion } from "./types";

export type Props = {
	t: ReturnType<typeof useI18n>["t"];
	selectedJoin: ClipJoin | null;
	selectedTransition: ClipTransition | undefined;
	onSelectNearestJoin: () => void;
	onApplyTransition: (type: ClipTransitionType, durationMs: number) => void;
	onDurationChange: (durationMs: number) => void;
	onRemoveTransition: () => void;
	clipRegions: ClipRegion[];
};

const TYPE_OPTIONS: ClipTransitionType[] = ["crossfade", "dipToBlack", "slideLeft"];

export function TransitionsPanel({
	t,
	selectedJoin,
	selectedTransition,
	onSelectNearestJoin,
	onApplyTransition,
	onDurationChange,
	onRemoveTransition,
	clipRegions,
}: Props) {
	const durationMs = selectedTransition?.durationMs ?? 500;
	const [draftDurationMs, setDraftDurationMs] = useState(durationMs);
	useEffect(() => {
		setDraftDurationMs(durationMs);
	}, [durationMs, selectedTransition?.id]);
	const maxDuration = selectedJoin
		? maxTransitionDurationForJoin(clipRegions, selectedJoin)
		: CLIP_TRANSITION_DURATION_MAX_MS;

	return (
		<section className="flex flex-col gap-2">
			<div className="text-[11px] font-semibold tracking-wide text-foreground">
				{t("settings.sections.transitions", "Transitions")}
			</div>
			<p className="text-[10px] text-muted-foreground">
				{t(
					"editor.transitions.help",
					"Pick a cut between clips, choose a transition, then adjust duration.",
				)}
			</p>
			{clipRegions.length < 2 ? (
				<div className="rounded-lg bg-foreground/[0.03] px-2.5 py-4 text-center text-[11px] text-muted-foreground">
					{t(
						"editor.transitions.needMultipleClips",
						"Split the timeline into at least two clips to add transitions.",
					)}
				</div>
			) : (
				<>
					<div className="flex items-center justify-between gap-2">
						<span className="text-[10px] text-muted-foreground">
							{selectedJoin
								? t("editor.transitions.joinSelected", "Cut at {{time}}ms", {
										time: selectedJoin.joinMs,
									})
								: t("editor.transitions.noJoinSelected", "No cut selected")}
						</span>
						<Button
							type="button"
							variant="outline"
							className="h-7 text-[10px]"
							onClick={onSelectNearestJoin}
						>
							{t("editor.transitions.usePlayhead", "Use playhead cut")}
						</Button>
					</div>
					<div className="grid grid-cols-3 gap-2">
						{TYPE_OPTIONS.map((type) => {
							const isActive = selectedTransition?.type === type;
							return (
								<Button
									key={type}
									type="button"
									onClick={() => onApplyTransition(type, durationMs)}
									className={
										isActive
											? "h-auto rounded-lg border border-[#2563EB] bg-[#2563EB]/12 px-1 py-2 text-[10px] text-foreground"
											: "h-auto rounded-lg border border-foreground/10 bg-foreground/[0.03] px-1 py-2 text-[10px] text-muted-foreground hover:bg-foreground/[0.06]"
									}
								>
									{t(`editor.transitions.types.${type}`, CLIP_TRANSITION_TYPE_LABELS[type])}
								</Button>
							);
						})}
					</div>
					<div className="rounded-lg bg-foreground/[0.03] px-2.5 py-2">
						<div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
							<span>{t("editor.transitions.duration", "Duration")}</span>
							<span>{draftDurationMs} ms</span>
						</div>
						<Slider
							value={[draftDurationMs]}
							min={CLIP_TRANSITION_DURATION_MIN_MS}
							max={Math.max(CLIP_TRANSITION_DURATION_MIN_MS, maxDuration)}
							step={50}
							onValueChange={([value]) => {
								if (!Number.isFinite(value)) return;
								setDraftDurationMs(value);
							}}
							onValueCommit={([value]) => {
								if (!Number.isFinite(value)) return;
								if (selectedTransition) {
									onDurationChange(value);
								} else if (selectedJoin) {
									onApplyTransition("crossfade", value);
								}
							}}
						/>
					</div>
					{selectedTransition ? (
						<Button
							type="button"
							variant="outline"
							className="h-8 w-full gap-2 border border-red-500/20 bg-red-500/10 text-xs text-red-400"
							onClick={onRemoveTransition}
						>
							<Trash className="h-3.5 w-3.5" />
							{t("editor.transitions.remove", "Remove transition")}
						</Button>
					) : null}
				</>
			)}
		</section>
	);
}