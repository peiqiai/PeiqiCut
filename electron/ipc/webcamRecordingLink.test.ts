import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { linkWebcamRecordingBesideVideo } from "./webcamRecordingLink";

describe("linkWebcamRecordingBesideVideo", () => {
	let dir: string;

	afterEach(async () => {
		if (dir) {
			await fs.rm(dir, { recursive: true, force: true });
		}
	});

	it("returns the same path without copying or deleting", async () => {
		dir = await fs.mkdtemp(path.join(os.tmpdir(), "recordly-webcam-link-"));
		const video = path.join(dir, "clip.mp4");
		const peiqi = path.join(dir, "camera-1700000000000.webm");
		await fs.writeFile(video, "video");
		await fs.writeFile(peiqi, "peiqi-webm");

		const result = await linkWebcamRecordingBesideVideo(peiqi, video);
		expect(result.success).toBe(true);
		expect(result.webcamPath).toBe(peiqi);
		await expect(fs.stat(peiqi)).resolves.toBeDefined();
		await expect(fs.stat(path.join(dir, "clip-webcam.webm"))).rejects.toThrow();
	});
});