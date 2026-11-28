import fs from "node:fs/promises";
import path from "node:path";
import { ipcMain } from "electron";
import { ObsClient } from "../../obs/client";
import { startWindowBoundsCapture, stopWindowBoundsCapture } from "../cursor/bounds";
import { startInteractionCapture, stopInteractionCapture } from "../cursor/interaction";
import { startNativeCursorMonitor, stopNativeCursorMonitor } from "../cursor/monitor";
import {
	persistPendingCursorTelemetry,
	resetCursorCaptureClock,
	sampleCursorPoint,
	snapshotCursorTelemetryForPersistence,
	startCursorSampling,
	stopCursorCapture,
} from "../cursor/telemetry";
import {
	setActiveCursorSamples,
	setCursorCaptureStartTimeMs,
	setIsCursorCaptureActive,
	setPendingCursorSamples,
} from "../state";
import {
	executeCompanionCameraFromPrefs,
	shouldAutoSyncCompanionCamera,
	shouldStopCompanionOnObsStop,
} from "../companionCamera";
import { resolveAndLinkWebcamBesideVideo } from "../recording/resolveWebcamSidecar";
import { resolveLinkedWebcamPath } from "../project/session";
import { resolveWebcamTimeOffsetMs } from "../recordingTimeOffset";
import { linkWebcamRecordingBesideVideo } from "../webcamRecordingLink";
import { createRecordingPreferencesStore } from "../settings/recordingPreferencesStore";
import { RECORDINGS_SETTINGS_FILE } from "../constants";
import { getRecordingsDir } from "../utils";
import { setHudOverlayRecordingActive } from "../../windows";

const recordingPreferencesStore = createRecordingPreferencesStore(RECORDINGS_SETTINGS_FILE);
const OBS_PASSWORD_ENV = "RECORDLY_OBS_WEBSOCKET_PASSWORD";
/** Previous builds used this default; keep fallback so OBS setups that never saved prefs still work. */
const LEGACY_OBS_WEBSOCKET_PASSWORD = "123456";

async function resolveObsWebSocketPassword(explicit?: string) {
	if (typeof explicit === "string" && explicit.length > 0) {
		return explicit;
	}
	const fromEnv = process.env[OBS_PASSWORD_ENV]?.trim();
	if (fromEnv) {
		return fromEnv;
	}
	try {
		const prefs = await recordingPreferencesStore.read();
		if (
			typeof prefs.obsWebSocketPassword === "string" &&
			prefs.obsWebSocketPassword.length > 0
		) {
			return prefs.obsWebSocketPassword;
		}
	} catch {
		// ignore
	}
	return LEGACY_OBS_WEBSOCKET_PASSWORD;
}

async function runCompanionCameraIfEnabled(command: "start" | "stop") {
	const prefs = await recordingPreferencesStore.read();
	if (command === "stop") {
		if (!shouldStopCompanionOnObsStop(prefs)) {
			return { success: true as const, skipped: true as const, prefs };
		}
	} else if (!shouldAutoSyncCompanionCamera(prefs)) {
		return { success: true as const, skipped: true as const, prefs };
	}
	const result = await executeCompanionCameraFromPrefs(prefs, command);
	return { ...result, prefs };
}

/**
 * OBS-driven recording.
 *
 * Recordly does not capture the screen here — OBS does, which keeps 4K60 on the
 * GPU. Recordly only (a) tells OBS when to start/stop and (b) samples the cursor
 * for the same interval, so the telemetry lines up with the OBS file without any
 * manual syncing. On stop the samples are written next to the OBS output as
 * `<file>.mp4.cursor.json`, which is exactly what the editor's auto-zoom reads.
 */

const obs = new ObsClient();

// OBS reports when recording actually began; that is a far better sync anchor than
// the moment we sent StartRecord (encoder setup adds a few hundred ms).
let obsRecordingStartedAtEpochMs: number | null = null;

function beginCursorCapture() {
	stopCursorCapture();
	startWindowBoundsCapture();
	setIsCursorCaptureActive(true);
	setActiveCursorSamples([]);
	setPendingCursorSamples([]);
	setCursorCaptureStartTimeMs(Date.now());
	resetCursorCaptureClock();
	sampleCursorPoint();
	startCursorSampling();
	// Clicks are what the auto-zoom suggestions anchor on. Without interaction
	// capture the telemetry is pure "move" samples and no suggestions are produced.
	void startInteractionCapture();
	// Cursor shape (arrow / text / pointer ...) comes from the native helper.
	void startNativeCursorMonitor();
}

function endCursorCapture() {
	setIsCursorCaptureActive(false);
	stopCursorCapture();
	stopInteractionCapture();
	stopNativeCursorMonitor();
	stopWindowBoundsCapture();
	resetCursorCaptureClock();
	snapshotCursorTelemetryForPersistence();
	setActiveCursorSamples([]);
}

async function ensureObsConnected(explicitPassword?: string) {
	if (obs.connected) {
		return;
	}
	const password = await resolveObsWebSocketPassword(explicitPassword);
	await obs.connect(undefined, password);
}

function delay(ms: number) {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function waitForObsRecordStopped(timeoutMs = 2_500): Promise<string | null> {
	return new Promise((resolve) => {
		let lastPath: string | null = null;
		const timeout = setTimeout(() => {
			unsubscribe();
			resolve(lastPath);
		}, timeoutMs);
		const unsubscribe = obs.onRecordStateChanged((event) => {
			if (typeof event.outputPath === "string" && event.outputPath.length > 0) {
				lastPath = event.outputPath;
			}
			if (!event.outputActive) {
				clearTimeout(timeout);
				unsubscribe();
				resolve(event.outputPath ?? lastPath);
			}
		});
	});
}

async function pollObsRecordStopped(timeoutMs = 2_500): Promise<string | null> {
	const startedAt = Date.now();
	while (Date.now() - startedAt < timeoutMs) {
		try {
			const status = await obs.request<{ outputActive?: boolean; outputPath?: string }>(
				"GetRecordStatus",
			);
			if (!status?.outputActive) {
				return typeof status?.outputPath === "string" ? status.outputPath : null;
			}
		} catch {
			// keep polling until timeout
		}
		await delay(150);
	}
	return null;
}

async function findLatestRecordingMp4(notBeforeMs: number): Promise<string | null> {
	const dirs = new Set<string>();
	try {
		dirs.add(await getRecordingsDir());
	} catch {
		// ignore
	}
	try {
		const obsDir = await obs.request<{ recordDirectory?: string }>("GetRecordDirectory");
		if (typeof obsDir?.recordDirectory === "string" && obsDir.recordDirectory.length > 0) {
			dirs.add(obsDir.recordDirectory);
		}
	} catch {
		// OBS may not expose the directory on older builds
	}
	const cutoff = notBeforeMs - 15_000;
	let newest: { filePath: string; mtimeMs: number } | null = null;
	for (const dir of dirs) {
		let entries: import("node:fs").Dirent[];
		try {
			entries = await fs.readdir(dir, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			if (!entry.isFile() || !/\.mp4$/i.test(entry.name)) {
				continue;
			}
			const filePath = path.join(dir, entry.name);
			try {
				const stat = await fs.stat(filePath);
				if (stat.mtimeMs < cutoff) {
					continue;
				}
				if (!newest || stat.mtimeMs > newest.mtimeMs) {
					newest = { filePath, mtimeMs: stat.mtimeMs };
				}
			} catch {
				// ignore
			}
		}
	}
	return newest?.filePath ?? null;
}

/** Stops an active OBS record and returns paths for the editor. Used by IPC and global stop hotkey. */
export async function stopObsRecordingFromMain(explicitPassword?: string) {
	try {
		await ensureObsConnected(explicitPassword);
	} catch (error) {
		return {
			success: false as const,
			error: error instanceof Error ? error.message : String(error),
		};
	}

	const outputPathPromise = waitForObsRecordStopped(2_500);
	try {
		await obs.request("StopRecord");
	} catch (error) {
		try {
			const status = await obs.request<{ outputActive?: boolean }>("GetRecordStatus");
			if (status?.outputActive) {
				endCursorCapture();
				void runCompanionCameraIfEnabled("stop");
				return {
					success: false as const,
					error: error instanceof Error ? error.message : String(error),
				};
			}
		} catch {
			endCursorCapture();
			void runCompanionCameraIfEnabled("stop");
			return {
				success: false as const,
				error: error instanceof Error ? error.message : String(error),
			};
		}
	}

	let outputPath =
		(await Promise.race([outputPathPromise, pollObsRecordStopped(2_500)])) ?? null;
	if (!outputPath) {
		outputPath = await findLatestRecordingMp4(obsRecordingStartedAtEpochMs ?? Date.now() - 60_000);
	}

	endCursorCapture();
	// Don't block HUD → editor on companion camera IPC; run stop in parallel.
	const companionStopPromise = runCompanionCameraIfEnabled("stop");

	let telemetryPath: string | null = null;
	if (outputPath) {
		await persistPendingCursorTelemetry(outputPath, obsRecordingStartedAtEpochMs);
		telemetryPath = `${outputPath}.cursor.json`;
	}

	let linkedWebcamPath: string | null = null;
	let webcamTimeOffsetMs: number | null = null;
	if (outputPath) {
		const notBeforeMs = obsRecordingStartedAtEpochMs ?? Date.now() - 60_000;
		const sidecar = await resolveAndLinkWebcamBesideVideo(outputPath, notBeforeMs);
		linkedWebcamPath = sidecar.webcamPath;
		webcamTimeOffsetMs = sidecar.timeOffsetMs;
		if (!linkedWebcamPath) {
			linkedWebcamPath = await resolveLinkedWebcamPath(outputPath);
		}
		if (linkedWebcamPath && webcamTimeOffsetMs === null) {
			webcamTimeOffsetMs = await resolveWebcamTimeOffsetMs(outputPath, linkedWebcamPath);
		}
	}

	await companionStopPromise.catch(() => undefined);

	const recordingStartedAtMs = obsRecordingStartedAtEpochMs;
	obsRecordingStartedAtEpochMs = null;
	// Keep HUD non-passthrough until the renderer finishes switching to the editor.
	// Clearing it here made the stop button look dead (clicks fell through).

	return {
		success: true as const,
		outputPath,
		telemetryPath,
		linkedWebcamPath,
		webcamTimeOffsetMs,
		recordingStartedAtMs,
		obsStopped: true,
	};
}

export function registerObsHandlers() {
	ipcMain.handle("obs-connection-status", async () => ({
		connected: obs.connected,
	}));

	// Move the separately-recorded webcam file next to the OBS output using the
	// "<video>-webcam.<ext>" convention the editor resolves automatically.
	ipcMain.handle(
		"link-webcam-recording",
		async (_, args: { webcamPath?: string; videoPath?: string }) => {
			const webcamPath = args?.webcamPath?.trim();
			const videoPath = args?.videoPath?.trim();
			if (!webcamPath || !videoPath) {
				return { success: false, error: "缺少路径。" };
			}
			try {
				return await linkWebcamRecordingBesideVideo(webcamPath, videoPath);
			} catch (error) {
				return {
					success: false,
					error: error instanceof Error ? error.message : String(error),
				};
			}
		},
	);

	ipcMain.handle(
		"obs-start-recording",
		async (_, options?: { url?: string; password?: string }) => {
			try {
				// 佩奇与 OBS 尽量同时起：短等待后立刻开录，细对齐靠文件名 epoch + cursor.json。
				const companionPromise = runCompanionCameraIfEnabled("start");

				const password = await resolveObsWebSocketPassword(options?.password);
				await obs.connect(options?.url, password);
				obsRecordingStartedAtEpochMs = null;
				const startedPromise = new Promise<void>((resolve) => {
					const timeout = setTimeout(() => {
						unsubscribe();
						resolve();
					}, 4000);
					const unsubscribe = obs.onRecordStateChanged((event) => {
						if (event.outputActive) {
							obsRecordingStartedAtEpochMs = Date.now();
							clearTimeout(timeout);
							unsubscribe();
							resolve();
						}
					});
				});
				await obs.request("StartRecord");
				await startedPromise;
				beginCursorCapture();
				setHudOverlayRecordingActive(true);
				const companion = await companionPromise;
				let companionWarning: string | undefined;
				if (!companion.success && !companion.skipped) {
					companionWarning = companion.error ?? "联动摄像头启动失败。";
					console.warn("[obs] companion camera failed; continuing OBS:", companionWarning);
				}
				return { success: true, companionWarning };
			} catch (error) {
				endCursorCapture();
				return {
					success: false,
					error: error instanceof Error ? error.message : String(error),
				};
			}
		},
	);

	ipcMain.handle("obs-record-status", async () => {
		try {
			await ensureObsConnected();
			const status = await obs.request<{ outputActive?: boolean; outputPath?: string }>(
				"GetRecordStatus",
			);
			return {
				success: true as const,
				recording: Boolean(status?.outputActive),
				outputPath: status?.outputPath ?? null,
			};
		} catch (error) {
			return {
				success: false as const,
				recording: false,
				error: error instanceof Error ? error.message : String(error),
			};
		}
	});

	ipcMain.handle("obs-stop-recording", async () => {
		try {
			return await stopObsRecordingFromMain();
		} catch (error) {
			endCursorCapture();
			void runCompanionCameraIfEnabled("stop");
			obsRecordingStartedAtEpochMs = null;
			return {
				success: false,
				error: error instanceof Error ? error.message : String(error),
			};
		}
	});
}






