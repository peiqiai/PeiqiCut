import { ipcMain } from "electron";
import {
	executeCompanionCameraFromPrefs,
	findBundledCompanionCameraExe,
	isEmbeddedPeiqiCameraAvailable,
	resolveCompanionCameraExe,
	resolveEmbeddedPeiqiCameraIndexPath,
	companionCameraUseBundledFromPrefs,
	shouldStartCompanionWithRecordlyRecording,
	shouldStopCompanionWithRecordlyRecording,
	runCompanionCameraWithRecordlyCapture,
} from "../companionCamera";
import {
	inferWebcamSearchNotBeforeMs,
	resolveAndLinkWebcamBesideVideo,
} from "../recording/resolveWebcamSidecar";
import { createRecordingPreferencesStore } from "../settings/recordingPreferencesStore";
import { RECORDINGS_SETTINGS_FILE } from "../constants";

const recordingPreferencesStore = createRecordingPreferencesStore(RECORDINGS_SETTINGS_FILE);

export function registerCompanionCameraHandlers() {
	ipcMain.handle("get-companion-camera-info", async () => {
		const prefs = await recordingPreferencesStore.read();
		const bundledPath = findBundledCompanionCameraExe();
		const resolvedPath = resolveCompanionCameraExe({
			prefsExePath:
				typeof prefs.companionCameraExePath === "string"
					? prefs.companionCameraExePath
					: undefined,
			useBundled: companionCameraUseBundledFromPrefs(prefs),
		});
		const embeddedPath = resolveEmbeddedPeiqiCameraIndexPath();
		return {
			success: true as const,
			embeddedAvailable: isEmbeddedPeiqiCameraAvailable(),
			embeddedPath,
			bundledAvailable: Boolean(bundledPath),
			bundledPath: bundledPath ?? null,
			resolvedPath: resolvedPath || null,
			useBundled: companionCameraUseBundledFromPrefs(prefs),
		};
	});

	ipcMain.handle("open-companion-camera", async () => {
		const prefs = await recordingPreferencesStore.read();
		return executeCompanionCameraFromPrefs(prefs, "open");
	});

	ipcMain.handle(
		"sync-companion-camera",
		async (_, command: "start" | "stop" | undefined) => {
			if (command !== "start" && command !== "stop") {
				return { success: false, error: "无效的联动指令。" };
			}
			const prefs = await recordingPreferencesStore.read();
			// 本机工具栏录制走「与工具栏同步」开关；OBS 走 obs.ts 里的 companionCameraEnabled。
			if (command === "start" && !shouldStartCompanionWithRecordlyRecording(prefs)) {
				return { success: true, skipped: true as const };
			}
			if (command === "stop" && !shouldStopCompanionWithRecordlyRecording(prefs)) {
				return { success: true, skipped: true as const };
			}
			return runCompanionCameraWithRecordlyCapture(command, prefs);
		},
	);

	ipcMain.handle("link-companion-camera-recording", async (_, videoPath: unknown) => {
		const trimmedVideo =
			typeof videoPath === "string" ? videoPath.trim() : "";
		if (!trimmedVideo) {
			return { success: false, error: "缺少主录制路径。" };
		}

		const notBeforeMs = await inferWebcamSearchNotBeforeMs(trimmedVideo);
		const sidecar = await resolveAndLinkWebcamBesideVideo(trimmedVideo, notBeforeMs);
		if (sidecar.webcamPath) {
			return {
				success: true,
				webcamPath: sidecar.webcamPath,
				timeOffsetMs: sidecar.timeOffsetMs ?? undefined,
			};
		}

		return {
			success: false,
			error:
				"未找到摄像头 webm。请确认与 OBS 成片同目录且佩奇已保存完成，或在侧栏 Webcam 手动选择文件。",
		};
	});
}