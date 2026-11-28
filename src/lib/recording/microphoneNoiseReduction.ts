export type BrowserMicrophoneProfile =
	| "processed"
	| "no-agc"
	| "no-echo"
	| "no-noise-suppression"
	| "raw";

export function isMicrophoneNoiseReductionEnabled(
	value: boolean | undefined | null,
): boolean {
	return value !== false;
}

export function microphoneProfileFromNoiseReduction(
	noiseReductionEnabled: boolean,
): BrowserMicrophoneProfile {
	return noiseReductionEnabled ? "processed" : "raw";
}

export function resolveActiveBrowserMicrophoneProfile(options: {
	noiseReductionEnabled: boolean;
	envProfile?: string | null;
	requestedEnvProfile?: string | null;
}): BrowserMicrophoneProfile {
	const requested = options.requestedEnvProfile?.trim();
	if (requested) {
		const normalized = requested.toLowerCase() as BrowserMicrophoneProfile;
		if (
			normalized === "processed" ||
			normalized === "no-agc" ||
			normalized === "no-echo" ||
			normalized === "no-noise-suppression" ||
			normalized === "raw"
		) {
			return normalized;
		}
	}
	if (options.envProfile?.trim()) {
		return options.envProfile.trim().toLowerCase() as BrowserMicrophoneProfile;
	}
	return microphoneProfileFromNoiseReduction(
		isMicrophoneNoiseReductionEnabled(options.noiseReductionEnabled),
	);
}