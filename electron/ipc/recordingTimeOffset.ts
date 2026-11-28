import fs from "node:fs/promises";
import path from "node:path";

export function parseRecordingEpochMsFromVideoPath(videoPath: string): number | null {
	const base = path.basename(videoPath.trim());
	const match = /^recording-(\d+)\.[^.]+$/iu.exec(base);
	if (!match) {
		return null;
	}
	const epoch = Number(match[1]);
	return Number.isFinite(epoch) ? epoch : null;
}

export function parseCompanionCameraEpochMsFromWebcamPath(webcamPath: string): number | null {
	const base = path.basename(webcamPath.trim());
	if (/-webcam\.[a-z0-9]+$/iu.test(base)) {
		return null;
	}
	// camera-20261127-205903-1795784336241.webm 或任意 *-13位毫秒.webm
	const match = /-(\d{13})\.[a-z0-9]+$/iu.exec(base);
	if (!match) {
		return null;
	}
	const epoch = Number(match[1]);
	return Number.isFinite(epoch) ? epoch : null;
}

async function readCursorStartedAtEpochMs(videoPath: string): Promise<number | null> {
	try {
		const telemetryPath = `${videoPath.trim()}.cursor.json`;
		const content = await fs.readFile(telemetryPath, "utf-8");
		const parsed = JSON.parse(content) as { startedAtEpochMs?: number };
		if (typeof parsed.startedAtEpochMs === "number" && Number.isFinite(parsed.startedAtEpochMs)) {
			return Math.round(parsed.startedAtEpochMs);
		}
	} catch {
		// no sidecar
	}
	return null;
}

function clampOffsetMs(value: number): number {
	return Math.max(-600_000, Math.min(600_000, Math.round(value)));
}

/** Positive when the webcam file started after the main recording (editor convention). */
export function computeWebcamTimeOffsetMs(
	videoPath: string,
	webcamPath: string,
): number | null {
	const mainEpoch = parseRecordingEpochMsFromVideoPath(videoPath);
	const cameraEpoch = parseCompanionCameraEpochMsFromWebcamPath(webcamPath);
	if (mainEpoch === null || cameraEpoch === null) {
		return null;
	}
	return clampOffsetMs(cameraEpoch - mainEpoch);
}

/**
 * OBS 成片文件名不是 recording-<epoch>，应对齐 `.cursor.json` 的 startedAtEpochMs
 * 与佩奇 `camera-*-<epochMs>.webm`。
 */
export async function resolveWebcamTimeOffsetMs(
	videoPath: string,
	webcamPath: string,
): Promise<number | null> {
	const cameraEpoch = parseCompanionCameraEpochMsFromWebcamPath(webcamPath);
	if (cameraEpoch === null) {
		return computeWebcamTimeOffsetMs(videoPath, webcamPath);
	}

	const cursorEpoch = await readCursorStartedAtEpochMs(videoPath);
	if (cursorEpoch !== null) {
		return clampOffsetMs(cameraEpoch - cursorEpoch);
	}

	return computeWebcamTimeOffsetMs(videoPath, webcamPath);
}
