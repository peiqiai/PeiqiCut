import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	findCompanionWebcamBesideVideo,
	resolveRecordingSession,
} from "./session";

const VIDEO = String.raw`D:\AI课录制\2026-11-27 20-58-57.mp4`;

describe("resolveRecordingSession against user OBS folder", () => {
	it("finds camera-*.webm beside OBS mp4", async () => {
		const found = await findCompanionWebcamBesideVideo(VIDEO);
		expect(found).toBeTruthy();
		expect(path.basename(found!)).toMatch(/^camera-.*\.webm$/i);
	});

	it("session resolves webcam even if old cache basename was wrong", async () => {
		const session = await resolveRecordingSession(VIDEO);
		expect(session?.videoPath).toContain("20-58-57.mp4");
		expect(session?.webcamPath).toBeTruthy();
		expect(session!.webcamPath!.toLowerCase()).toMatch(/\.webm$|\.mp4$/);
		expect(session!.webcamPath).not.toContain("f3dc4c4401df4f7b");
	});
});
