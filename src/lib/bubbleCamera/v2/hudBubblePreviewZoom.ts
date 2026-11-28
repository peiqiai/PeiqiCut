/** Preview zoom applied in the composite pass (person + mask + background together). */
export const HUD_BUBBLE_PREVIEW_ZOOM_MIN = 1;
export const HUD_BUBBLE_PREVIEW_ZOOM_MAX = 2.5;

export function clampHudBubblePreviewZoom(value: number): number {
	return Math.min(
		HUD_BUBBLE_PREVIEW_ZOOM_MAX,
		Math.max(HUD_BUBBLE_PREVIEW_ZOOM_MIN, value),
	);
}

export function hudBubbleZoomFactorToSlider(factor: number): number {
	return Math.round(
		((clampHudBubblePreviewZoom(factor) - HUD_BUBBLE_PREVIEW_ZOOM_MIN) /
			(HUD_BUBBLE_PREVIEW_ZOOM_MAX - HUD_BUBBLE_PREVIEW_ZOOM_MIN)) *
			100,
	);
}

export function hudBubbleZoomSliderToFactor(slider: number): number {
	const t = Math.min(100, Math.max(0, slider)) / 100;
	return clampHudBubblePreviewZoom(
		HUD_BUBBLE_PREVIEW_ZOOM_MIN +
			t * (HUD_BUBBLE_PREVIEW_ZOOM_MAX - HUD_BUBBLE_PREVIEW_ZOOM_MIN),
	);
}