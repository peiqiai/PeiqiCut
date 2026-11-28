export function canShowFloatingWebcamPreview(
	requested: boolean,
	hudOverlayMousePassthroughSupported: boolean | null,
): boolean {
	// Show while support is still loading (null) so the bubble mounts and idle preview
	// can auto-start as soon as webcam prefs enable the camera.
	return (
		requested &&
		(hudOverlayMousePassthroughSupported === true ||
			hudOverlayMousePassthroughSupported === null)
	);
}

export function canToggleFloatingWebcamPreview(
	hudOverlayMousePassthroughSupported: boolean | null,
): boolean {
	return hudOverlayMousePassthroughSupported !== false;
}
