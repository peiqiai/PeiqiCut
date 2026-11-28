export function supportsHudCaptureProtection(platform: string): boolean {
	return platform === "darwin" || platform === "win32";
}

export function getHudCaptureExcludedProcessIds(
	platform: string,
	enabled: boolean,
	processId: number,
): number[] {
	if (platform !== "darwin" || !enabled || !Number.isSafeInteger(processId) || processId <= 0) {
		return [];
	}

	return [processId];
}

/** While recording, always keep the HUD (and floating webcam preview) out of screen capture. */
export function shouldHideHudFromDisplayCapture(
	hiddenFromCapture: boolean,
	recordingActive: boolean,
): boolean {
	return hiddenFromCapture || recordingActive;
}
