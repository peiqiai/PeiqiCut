import { describe, expect, it } from "vitest";
import {
	isMicrophoneNoiseReductionEnabled,
	microphoneProfileFromNoiseReduction,
	resolveActiveBrowserMicrophoneProfile,
} from "./microphoneNoiseReduction";

describe("microphoneNoiseReduction", () => {
	it("defaults noise reduction to enabled", () => {
		expect(isMicrophoneNoiseReductionEnabled(undefined)).toBe(true);
		expect(isMicrophoneNoiseReductionEnabled(null)).toBe(true);
		expect(isMicrophoneNoiseReductionEnabled(false)).toBe(false);
	});

	it("maps the UI toggle to browser capture profiles", () => {
		expect(microphoneProfileFromNoiseReduction(true)).toBe("processed");
		expect(microphoneProfileFromNoiseReduction(false)).toBe("raw");
	});

	it("lets lab env profiles override the user toggle", () => {
		expect(
			resolveActiveBrowserMicrophoneProfile({
				noiseReductionEnabled: true,
				requestedEnvProfile: "no-agc",
				envProfile: "no-agc",
			}),
		).toBe("no-agc");
	});
});