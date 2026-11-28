import { describe, expect, it } from "vitest";
import {
	computeWebcamTimeOffsetMs,
	parseCompanionCameraEpochMsFromWebcamPath,
	parseRecordingEpochMsFromVideoPath,
} from "./recordingTimeOffset";

describe("recordingTimeOffset", () => {
	it("parses main recording epoch from filename", () => {
		expect(parseRecordingEpochMsFromVideoPath("D:\\Rec\\recording-1700000000000.mp4")).toBe(
			1700000000000,
		);
	});

	it("parses companion camera epoch from peiqi webm filename", () => {
		expect(
			parseCompanionCameraEpochMsFromWebcamPath(
				"D:\\Rec\\camera-default-1700000001200.webm",
			),
		).toBe(1700000001200);
	});

	it("returns positive offset when camera started after main", () => {
		expect(
			computeWebcamTimeOffsetMs(
				"D:\\Rec\\recording-1700000000000.mp4",
				"D:\\Rec\\camera-x-1700000001500.webm",
			),
		).toBe(1500);
	});

	it("does not treat linked -webcam sidecar name as peiqi epoch", () => {
		expect(
			parseCompanionCameraEpochMsFromWebcamPath(
				"D:\\Rec\\recording-1700000000000-webcam.webm",
			),
		).toBeNull();
	});
});