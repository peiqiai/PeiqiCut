import fs from "node:fs/promises";
import {
	companionWebmSearchDirs,
	findLatestCompanionWebmRecording,
	waitForPeiqiCameraRecordingSaved,
	type CompanionWebmSearchOptions,
} from "../companionCamera";
import { peekLastPeiqiCameraRecordingPath } from "../../peiqiCamera/peiqiCameraRecordingState";
import { resolveLinkedWebcamPath } from "../project/session";
import { resolveWebcamTimeOffsetMs } from "../recordingTimeOffset";
import { linkWebcamRecordingBesideVideo } from "../webcamRecordingLink";

export async function inferWebcamSearchNotBeforeMs(
	videoPath: string,
	explicitMs?: number,
): Promise<number> {
	if (typeof explicitMs === "number" && Number.isFinite(explicitMs)) {
		return explicitMs - 60_000;
	}
	try {
		const stat = await fs.stat(videoPath);
		const anchor = Math.min(stat.birthtimeMs, stat.mtimeMs);
		if (Number.isFinite(anchor) && anchor > 0) {
			return anchor - 120_000;
		}
	} catch {
		// ignore
	}
	return Date.now() - 30 * 60_000;
}

/** 在磁盘上找到佩奇 webm 后，仅引用路径写入 session（不复制）。 */
async function linkCompanionFileBesideVideo(
	trimmed: string,
	notBeforeMs: number,
	searchOptions?: CompanionWebmSearchOptions,
): Promise<{ webcamPath: string | null; timeOffsetMs: number | null }> {
	const existingSidecar = await resolveLinkedWebcamPath(trimmed);
	if (existingSidecar) {
		return {
			webcamPath: existingSidecar,
			timeOffsetMs: await resolveWebcamTimeOffsetMs(trimmed, existingSidecar),
		};
	}

	let companionWebcamPath = peekLastPeiqiCameraRecordingPath();
	if (!companionWebcamPath) {
		const dirs = await companionWebmSearchDirs(trimmed);
		companionWebcamPath = await findLatestCompanionWebmRecording(
			dirs,
			notBeforeMs,
			searchOptions,
		);
	}

	if (!companionWebcamPath) {
		return { webcamPath: null, timeOffsetMs: null };
	}

	const linked = await linkWebcamRecordingBesideVideo(companionWebcamPath, trimmed);
	if (!linked.success || !linked.webcamPath) {
		return { webcamPath: null, timeOffsetMs: null };
	}

	return {
		webcamPath: linked.webcamPath,
		timeOffsetMs:
			linked.timeOffsetMs ??
			(await resolveWebcamTimeOffsetMs(trimmed, linked.webcamPath)),
	};
}

/** 仅查已有副轨或磁盘上的佩奇/HUD webm，不长时间阻塞等待。 */
export async function tryLinkWebcamBesideVideoFromDisk(
	outputPath: string,
	notBeforeMs: number,
	searchOptions?: CompanionWebmSearchOptions,
): Promise<{ webcamPath: string | null; timeOffsetMs: number | null }> {
	const trimmed = outputPath.trim();
	if (!trimmed) {
		return { webcamPath: null, timeOffsetMs: null };
	}

	const existing = await resolveLinkedWebcamPath(trimmed);
	if (existing) {
		return {
			webcamPath: existing,
			timeOffsetMs: await resolveWebcamTimeOffsetMs(trimmed, existing),
		};
	}

	return linkCompanionFileBesideVideo(trimmed, notBeforeMs, searchOptions);
}

export async function resolveAndLinkWebcamBesideVideo(
	outputPath: string,
	notBeforeMs: number,
): Promise<{ webcamPath: string | null; timeOffsetMs: number | null }> {
	const trimmed = outputPath.trim();
	if (!trimmed) {
		return { webcamPath: null, timeOffsetMs: null };
	}

	const fromDisk = await tryLinkWebcamBesideVideoFromDisk(trimmed, notBeforeMs);
	if (fromDisk.webcamPath) {
		return fromDisk;
	}

	let companionWebcamPath = await waitForPeiqiCameraRecordingSaved(8_000);
	if (!companionWebcamPath) {
		const dirs = await companionWebmSearchDirs(trimmed);
		companionWebcamPath = await findLatestCompanionWebmRecording(dirs, notBeforeMs);
	}

	if (!companionWebcamPath) {
		return { webcamPath: null, timeOffsetMs: null };
	}

	const linked = await linkWebcamRecordingBesideVideo(companionWebcamPath, trimmed);
	if (!linked.success || !linked.webcamPath) {
		return { webcamPath: null, timeOffsetMs: null };
	}

	return {
		webcamPath: linked.webcamPath,
		timeOffsetMs:
			linked.timeOffsetMs ??
			(await resolveWebcamTimeOffsetMs(trimmed, linked.webcamPath)),
	};
}