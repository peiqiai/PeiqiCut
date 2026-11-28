import { memo, useMemo } from "react";
import { cn } from "@/lib/utils";
import type { ClipTransition } from "../../../clipTransitions";

type Props = {
	clipTransitions: ClipTransition[];
	selectedTransitionId: string | null;
	onSelectTransition: (id: string) => void;
	totalMs: number;
};

function ClipTransitionMarkersComponent({
	clipTransitions,
	selectedTransitionId,
	onSelectTransition,
	totalMs,
}: Props) {
	const markers = useMemo(
		() =>
			clipTransitions.map((transition) => ({
				...transition,
				leftPercent: totalMs > 0 ? (transition.joinMs / totalMs) * 100 : 0,
			})),
		[clipTransitions, totalMs],
	);

	if (markers.length === 0) {
		return null;
	}

	return (
		<div className="pointer-events-none absolute inset-0 z-20">
			{markers.map((marker) => (
				<button
					key={marker.id}
					type="button"
					title="Transition"
					className="pointer-events-auto absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
					style={{ left: `${marker.leftPercent}%` }}
					onClick={(event) => {
						event.stopPropagation();
						onSelectTransition(marker.id);
					}}
				>
					<span
						className={cn(
							"block h-3.5 w-3.5 rotate-45 rounded-[2px] border shadow-sm",
							selectedTransitionId === marker.id
								? "border-[#2563EB] bg-[#2563EB]/90"
								: "border-white/70 bg-[#06b6d4]/90",
						)}
					/>
				</button>
			))}
		</div>
	);
}

export default memo(ClipTransitionMarkersComponent);