import { resolveMediaElementSource } from "@/lib/exporter/localMediaSource";
import type { TimelineAudioRegion } from "../timeline/core/timelineTypes";
import { resolveAudioPlacement } from "../timeline/hooks/utils/timelineAudioPlacement";
import { timelineNotifications } from "../timeline/hooks/utils/timelineNotifications";

interface AddLocalAudioToTimelineParams {
	audioPath: string;
	videoDuration: number;
	totalMs: number;
	currentTimeMs: number;
	audioRegions: TimelineAudioRegion[];
	preferredTrackIndex?: number;
	fallbackDurationMs?: number;
	onAudioAdded: (
		span: { start: number; end: number },
		audioPath: string,
		trackIndex?: number,
	) => void;
	reportError?: (title: string, description: string) => void;
}

const AUDIO_PROBE_TIMEOUT_MS = 12_000;
const RESOLVE_MEDIA_SOURCE_TIMEOUT_MS = 8_000;

async function probeAudioDurationViaMainProcess(audioPath: string): Promise<number> {
	if (typeof window === "undefined" || !window.electronAPI?.probeLocalMediaDurationMs) {
		return 0;
	}

	try {
		const result = await window.electronAPI.probeLocalMediaDurationMs(audioPath);
		if (result.success && typeof result.durationMs === "number" && result.durationMs > 0) {
			return result.durationMs;
		}
	} catch {
		// Fall back to renderer-side probing below.
	}

	return 0;
}

async function probeAudioDurationMs(
	audioPath: string,
	fallbackDurationMs?: number,
): Promise<number> {
	const mainProbeMs = await probeAudioDurationViaMainProcess(audioPath);
	if (mainProbeMs > 0) {
		return mainProbeMs;
	}

	let resolved: Awaited<ReturnType<typeof resolveMediaElementSource>>;
	try {
		resolved = await Promise.race([
			resolveMediaElementSource(audioPath),
			new Promise<never>((_, reject) => {
				window.setTimeout(
					() => reject(new Error("Timed out resolving local media URL.")),
					RESOLVE_MEDIA_SOURCE_TIMEOUT_MS,
				);
			}),
		]);
	} catch {
		return fallbackDurationMs && fallbackDurationMs > 0 ? fallbackDurationMs : 0;
	}

	return new Promise<number>((resolve) => {
		const audio = new Audio();
		let settled = false;
		const finish = (durationMs: number) => {
			if (settled) return;
			settled = true;
			window.clearTimeout(timeoutHandle);
			audio.removeAttribute("src");
			audio.load();
			resolved.revoke();
			resolve(durationMs);
		};

		const timeoutHandle = window.setTimeout(() => finish(0), AUDIO_PROBE_TIMEOUT_MS);

		audio.addEventListener(
			"loadedmetadata",
			() => {
				finish(Math.round((Number.isFinite(audio.duration) ? audio.duration : 0) * 1000));
			},
			{ once: true },
		);
		audio.addEventListener(
			"error",
			() => {
				finish(0);
			},
			{ once: true },
		);
		audio.preload = "metadata";
		audio.src = resolved.src;
	}).then((durationMs) => {
		if (durationMs > 0) {
			return durationMs;
		}
		return fallbackDurationMs && fallbackDurationMs > 0 ? fallbackDurationMs : 0;
	});
}

export async function addLocalAudioToTimeline({
	audioPath,
	videoDuration,
	totalMs,
	currentTimeMs,
	audioRegions,
	preferredTrackIndex,
	fallbackDurationMs,
	onAudioAdded,
	reportError = timelineNotifications.error,
}: AddLocalAudioToTimelineParams): Promise<boolean> {
	if (!videoDuration || videoDuration === 0 || totalMs === 0) {
		return false;
	}

	const audioDurationMs = await probeAudioDurationMs(audioPath, fallbackDurationMs);
	if (audioDurationMs <= 0) {
		reportError(
			"Could not read audio file",
			"The selected file may be corrupted or in an unsupported format.",
		);
		return false;
	}

	const startPos = Math.max(0, Math.min(currentTimeMs, totalMs));
	if (totalMs - startPos <= 0) {
		reportError(
			"Cannot place audio here",
			"There is no remaining space at the current playhead position.",
		);
		return false;
	}

	const placement = resolveAudioPlacement({
		audioRegions,
		startPos,
		totalMs,
		audioDurationMs,
		preferredTrackIndex,
	});
	if (!placement) {
		reportError(
			"Cannot place audio here",
			"Audio region already exists at this location or not enough space available.",
		);
		return false;
	}

	onAudioAdded(
		{ start: startPos, end: startPos + placement.durationMs },
		audioPath,
		placement.trackIndex,
	);
	return true;
}