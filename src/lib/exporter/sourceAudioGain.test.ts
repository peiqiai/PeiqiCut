import { describe, expect, it } from "vitest";
import {
	resolveEmbeddedSourceTrackGain,
	resolveSourceTrackGain,
} from "./sourceAudioGain";

describe("resolveEmbeddedSourceTrackGain", () => {
	it("prefers mixed when configured", () => {
		expect(
			resolveEmbeddedSourceTrackGain({
				mixed: { volume: 1.4, normalize: false },
				system: { volume: 2, normalize: false },
			}),
		).toBe(1.4);
	});

	it("uses system when mixed is absent (embedded system audio UI)", () => {
		expect(
			resolveEmbeddedSourceTrackGain({
				system: { volume: 1.5, normalize: false },
				mic: { volume: 1, normalize: false },
			}),
		).toBe(1.5);
	});
});

describe("resolveSourceTrackGain", () => {
	it("applies normalize gain multiplier", () => {
		expect(
			resolveSourceTrackGain({ mic: { volume: 1, normalize: true } }, "mic"),
		).toBeCloseTo(1.35);
	});
});