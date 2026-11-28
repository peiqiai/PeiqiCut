import { BrowserWindow } from "electron";
import { resolveLinkedWebcamPath } from "../project/session";
import { persistRecordingSessionManifest } from "../project/session";
import { resolveWebcamTimeOffsetMs } from "../recordingTimeOffset";
import { linkWebcamRecordingBesideVideo } from "../webcamRecordingLink";
import { onPeiqiCameraRecordingSaved } from "../../peiqiCamera/peiqiCameraRecordingState";
import {
	inferWebcamSearchNotBeforeMs,
	tryLinkWebcamBesideVideoFromDisk,
} from "./resolveWebcamSidecar";
import {
	currentRecordingSession,
	setCurrentRecordingSession,
} from "../state";
import { normalizeVideoSourcePath } from "../utils";
import { rememberApprovedLocalReadPath } from "../project/manager";

const activeJobs = new Map<string, { cancel: () => void }>();

const DEFERRED_LINK_MAX_MS = 10 * 60_000;
const DEFERRED_LINK_INTERVAL_MS = 2_500;
const RELAXED_SEARCH: { relaxed: true; maxAgeMs: number } = {
	relaxed: true,
	maxAgeMs: 45 * 60_000,
};

async function broadcastSessionUpdate(): Promise<void> {
	if (!currentRecordingSession) {
		return;
	}
	await persistRecordingSessionManifest(currentRecordingSession);
	for (const window of BrowserWindow.getAllWindows()) {
		if (!window.isDestroyed()) {
			window.webContents.send("recording-session-changed", currentRecordingSession);
		}
	}
}

async function applyLinkedWebcam(
	videoPath: string,
	webcamPath: string,
	timeOffsetMs: number | null,
): Promise<void> {
	await rememberApprovedLocalReadPath(webcamPath);
	const offset =
		timeOffsetMs ?? (await resolveWebcamTimeOffsetMs(videoPath, webcamPath)) ?? 0;
	setCurrentRecordingSession({
		videoPath,
		webcamPath,
		timeOffsetMs: offset,
		hideOverlayCursorByDefault: currentRecordingSession?.hideOverlayCursorByDefault,
	});
	await broadcastSessionUpdate();
}

/**
 * 主轨先停、摄像头后停时：后台轮询佩奇/HUD 落盘，链成 *-webcam 并刷新编辑器 session。
 */
export function scheduleDeferredWebcamLink(
	videoPath: string,
	notBeforeMs: number,
	options?: { maxMs?: number; intervalMs?: number },
): void {
	const normalized = normalizeVideoSourcePath(videoPath);
	if (!normalized) {
		return;
	}

	activeJobs.get(normalized)?.cancel();

	let cancelled = false;
	const cancel = () => {
		cancelled = true;
		activeJobs.delete(normalized);
	};
	activeJobs.set(normalized, { cancel });

	const maxMs = options?.maxMs ?? DEFERRED_LINK_MAX_MS;
	const intervalMs = options?.intervalMs ?? DEFERRED_LINK_INTERVAL_MS;
	const startedAt = Date.now();
	let resolvedNotBeforeMs: number | null = null;

	const tick = async () => {
		if (cancelled) {
			return;
		}
		if (Date.now() - startedAt > maxMs) {
			activeJobs.delete(normalized);
			return;
		}

		const existing = await resolveLinkedWebcamPath(normalized);
		if (existing) {
			await applyLinkedWebcam(normalized, existing, null);
			activeJobs.delete(normalized);
			return;
		}

		if (resolvedNotBeforeMs === null) {
			resolvedNotBeforeMs = await inferWebcamSearchNotBeforeMs(normalized, notBeforeMs);
		}
		const sidecar = await tryLinkWebcamBesideVideoFromDisk(
			normalized,
			resolvedNotBeforeMs,
			RELAXED_SEARCH,
		);
		if (sidecar.webcamPath) {
			await applyLinkedWebcam(normalized, sidecar.webcamPath, sidecar.timeOffsetMs);
			activeJobs.delete(normalized);
			return;
		}

		setTimeout(() => {
			void tick();
		}, intervalMs);
	};

	void tick();
}

export function cancelDeferredWebcamLink(videoPath: string): void {
	const normalized = normalizeVideoSourcePath(videoPath);
	if (!normalized) {
		return;
	}
	activeJobs.get(normalized)?.cancel();
}

/** 佩奇（内嵌或通知）落盘后立即尝试挂到当前 session 主视频。 */
export async function onCompanionWebcamFileSaved(savedPath: string): Promise<void> {
	const trimmed = savedPath.trim();
	if (!trimmed) {
		return;
	}
	const session = currentRecordingSession;
	if (!session?.videoPath?.trim() || session.webcamPath) {
		return;
	}
	const videoPath = session.videoPath.trim();

	const linked = await linkWebcamRecordingBesideVideo(trimmed, videoPath);
	if (!linked.success || !linked.webcamPath) {
		const notBefore = await inferWebcamSearchNotBeforeMs(videoPath);
		const sidecar = await tryLinkWebcamBesideVideoFromDisk(videoPath, notBefore, RELAXED_SEARCH);
		if (!sidecar.webcamPath) {
			return;
		}
		await applyLinkedWebcam(videoPath, sidecar.webcamPath, sidecar.timeOffsetMs);
		return;
	}
	await applyLinkedWebcam(
		videoPath,
		linked.webcamPath,
		linked.timeOffsetMs ?? null,
	);
	cancelDeferredWebcamLink(videoPath);
}

onPeiqiCameraRecordingSaved((filePath) => {
	void onCompanionWebcamFileSaved(filePath);
});