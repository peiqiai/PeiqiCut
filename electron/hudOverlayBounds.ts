export interface HudOverlayWorkArea {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Match `.bar { max-width: 1200px }` plus horizontal padding in LaunchWindow chrome. */
const NON_PASSTHROUGH_HUD_WIDTH_DIP = 1200;
const NON_PASSTHROUGH_HUD_COMPACT_HEIGHT_DIP = 160;
/** Upward toolbar popovers need headroom above the 160px strip (not a taller toolbar). */
const NON_PASSTHROUGH_HUD_MENU_FLOAT_EXTRA_DIP = 380;
const NON_PASSTHROUGH_HUD_EXPANDED_HEIGHT_DIP = 540;

/** Small always-on-top HUD window instead of a fullscreen transparent overlay. */
export const HUD_OVERLAY_COMPACT_WINDOW = true;

export function isHudOverlayCompactWindow(): boolean {
	return HUD_OVERLAY_COMPACT_WINDOW;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}

export function getHudOverlayWindowBounds(
	workArea: HudOverlayWorkArea,
	_mousePassthroughSupported: boolean,
	fallbackExpanded = false,
	menuFloating = false,
): HudOverlayWorkArea {
	if (!isHudOverlayCompactWindow() && _mousePassthroughSupported) {
		return { ...workArea };
	}

	const width = Math.min(workArea.width, NON_PASSTHROUGH_HUD_WIDTH_DIP);
	const compactHeight = NON_PASSTHROUGH_HUD_COMPACT_HEIGHT_DIP;
	const menuFloatHeight = Math.min(
		workArea.height,
		compactHeight + NON_PASSTHROUGH_HUD_MENU_FLOAT_EXTRA_DIP,
	);
	const legacyExpandedHeight = Math.min(workArea.height, NON_PASSTHROUGH_HUD_EXPANDED_HEIGHT_DIP);
	const height = Math.min(
		workArea.height,
		menuFloating
			? menuFloatHeight
			: fallbackExpanded
				? legacyExpandedHeight
				: compactHeight,
	);

	return {
		x: Math.round(workArea.x + (workArea.width - width) / 2),
		y: Math.round(workArea.y + workArea.height - height),
		width,
		height,
	};
}

export function shouldExpandHudOverlayFallback({
	fallbackExpanded,
	recordingActive,
	webcamPreviewVisible,
}: {
	fallbackExpanded: boolean;
	recordingActive: boolean;
	webcamPreviewVisible: boolean;
}): boolean {
	return fallbackExpanded || (recordingActive && webcamPreviewVisible);
}

export function clampHudWindowPositionToWorkArea(
	workArea: HudOverlayWorkArea,
	position: { x: number; y: number },
	windowSize: Pick<HudOverlayWorkArea, "width" | "height">,
): { x: number; y: number } {
	const maxX = workArea.x + workArea.width - windowSize.width;
	const maxY = workArea.y + workArea.height - windowSize.height;
	return {
		x: clamp(position.x, workArea.x, maxX),
		y: clamp(position.y, workArea.y, maxY),
	};
}

export function applyHudUserPositionToBounds(
	base: HudOverlayWorkArea,
	workArea: HudOverlayWorkArea,
	userPosition: { x: number; y: number } | null,
): HudOverlayWorkArea {
	if (!isHudOverlayCompactWindow() || !userPosition) {
		return base;
	}
	const next = clampHudWindowPositionToWorkArea(workArea, userPosition, base);
	return { ...base, x: next.x, y: next.y };
}

export function resizeHudOverlayFallbackBounds(
	workArea: HudOverlayWorkArea,
	currentBounds: HudOverlayWorkArea,
	fallbackExpanded: boolean,
	menuFloating = false,
): HudOverlayWorkArea {
	const nextBounds = getHudOverlayWindowBounds(workArea, false, fallbackExpanded, menuFloating);
	const maxX = workArea.x + workArea.width - nextBounds.width;
	const maxY = workArea.y + workArea.height - nextBounds.height;

	return {
		...nextBounds,
		x: clamp(currentBounds.x, workArea.x, maxX),
		y: clamp(currentBounds.y + currentBounds.height - nextBounds.height, workArea.y, maxY),
	};
}
