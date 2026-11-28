import type { Range } from "dnd-timeline";

interface TimelineRangeScrollbarProps {
	totalMs: number;
	range: Range;
	onRangeStartChange: (startMs: number) => void;
}

export default function TimelineRangeScrollbar({
	totalMs,
	range,
	onRangeStartChange,
}: TimelineRangeScrollbarProps) {
	const visibleSpan = Math.max(1, range.end - range.start);
	const maxStart = Math.max(0, totalMs - visibleSpan);

	if (totalMs <= 0 || maxStart <= 0) {
		return null;
	}

	const clampedStart = Math.max(0, Math.min(range.start, maxStart));

	return (
		<div className="timeline-range-scrollbar shrink-0 border-t border-foreground/10 px-3 py-2">
			<input
				type="range"
				min={0}
				max={maxStart}
				step={Math.max(1, Math.round(visibleSpan / 200))}
				value={clampedStart}
				onChange={(event) => onRangeStartChange(Number(event.target.value))}
				className="timeline-range-scrollbar__input w-full cursor-pointer"
				aria-label="Pan timeline horizontally"
			/>
		</div>
	);
}