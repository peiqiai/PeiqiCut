/** Keep in sync with `electron/hudWebcamBubbleLayout.ts`. */
export const HUD_WEBCAM_BUBBLE_MIN_SIZE = 280;
export const HUD_WEBCAM_BUBBLE_MAX_SIZE = 960;
export const HUD_WEBCAM_BUBBLE_RESIZE_HIT_PX = 10;

export type HudWebcamBubbleResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export type HudWebcamBubbleBounds = {
	x: number;
	y: number;
	width: number;
	height: number;
};

export function clampHudWebcamBubbleDimension(value: number): number {
	return Math.min(
		HUD_WEBCAM_BUBBLE_MAX_SIZE,
		Math.max(HUD_WEBCAM_BUBBLE_MIN_SIZE, Math.round(value)),
	);
}

export function resizeHudWebcamBubbleBounds(
	start: HudWebcamBubbleBounds,
	edge: HudWebcamBubbleResizeEdge,
	deltaX: number,
	deltaY: number,
): HudWebcamBubbleBounds {
	let { x, y, width, height } = start;

	if (edge.includes("e")) {
		width = clampHudWebcamBubbleDimension(width + deltaX);
	}
	if (edge.includes("w")) {
		const nextWidth = clampHudWebcamBubbleDimension(width - deltaX);
		x += width - nextWidth;
		width = nextWidth;
	}
	if (edge.includes("s")) {
		height = clampHudWebcamBubbleDimension(height + deltaY);
	}
	if (edge.includes("n")) {
		const nextHeight = clampHudWebcamBubbleDimension(height - deltaY);
		y += height - nextHeight;
		height = nextHeight;
	}

	return { x, y, width, height };
}