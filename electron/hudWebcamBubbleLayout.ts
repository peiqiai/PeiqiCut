export const HUD_WEBCAM_BUBBLE_DEFAULT_SIZE = 320;
export const HUD_WEBCAM_BUBBLE_EDGE_MARGIN = 40;

/** Round only — no user min/max; 1px floor avoids invalid BrowserWindow geometry. */
export function normalizeHudWebcamBubbleSize(size: number): number {
	return Math.max(1, Math.round(size));
}

export type HudWebcamBubbleRectangle = {
	x: number;
	y: number;
	width: number;
	height: number;
};

export function clampHudWebcamBubbleBounds(
	bounds: HudWebcamBubbleRectangle,
	workArea: HudWebcamBubbleRectangle,
): HudWebcamBubbleRectangle {
	const width = normalizeHudWebcamBubbleSize(bounds.width);
	const height = normalizeHudWebcamBubbleSize(bounds.height);
	let x = Math.round(bounds.x);
	let y = Math.round(bounds.y);
	const maxX = workArea.x + workArea.width - width;
	const maxY = workArea.y + workArea.height - height;
	x = Math.min(Math.max(x, workArea.x), maxX);
	y = Math.min(Math.max(y, workArea.y), maxY);
	return { x, y, width, height };
}

export function defaultHudWebcamBubbleBounds(
	workArea: HudWebcamBubbleRectangle,
): HudWebcamBubbleRectangle {
	const size = HUD_WEBCAM_BUBBLE_DEFAULT_SIZE;
	return {
		width: size,
		height: size,
		x: workArea.x + workArea.width - size - HUD_WEBCAM_BUBBLE_EDGE_MARGIN,
		y: workArea.y + workArea.height - size - HUD_WEBCAM_BUBBLE_EDGE_MARGIN,
	};
}