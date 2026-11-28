import { type MouseEvent, useCallback } from "react";

export function useHudWebcamBubbleInteractionState() {
	const handleHudMouseEnter = useCallback(() => {}, []);

	const handleHudMouseLeave = useCallback((event: MouseEvent<HTMLDivElement>) => {
		const nextTarget = event.relatedTarget;
		if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) {
			return;
		}
	}, []);

	return {
		handleHudMouseEnter,
		handleHudMouseLeave,
	};
}