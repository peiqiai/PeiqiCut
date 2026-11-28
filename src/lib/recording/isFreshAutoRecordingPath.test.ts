import { describe, expect, it } from "vitest";
import { isFreshAutoRecordingPath } from "./isFreshAutoRecordingPath";

describe("isFreshAutoRecordingPath", () => {
	it("recognizes native WGC recordings", () => {
		expect(isFreshAutoRecordingPath("D:\\foo\\recording-1730000000000.mp4")).toBe(true);
	});

	it("recognizes OBS-style dated recordings", () => {
		expect(isFreshAutoRecordingPath("D:\\AI课录制\\2026-11-27 22-08-02.mp4")).toBe(
			true,
		);
	});

	it("rejects arbitrary imported media", () => {
		expect(isFreshAutoRecordingPath("C:\\Downloads\\lecture-final.mp4")).toBe(false);
	});
});