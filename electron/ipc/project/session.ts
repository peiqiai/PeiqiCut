import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { RECORDING_SESSION_MANIFEST_SUFFIX } from "../constants";
import type { RecordingSessionData, RecordingSessionManifest } from "../types";
import { normalizeVideoSourcePath, parseJsonWithByteOrderMark } from "../utils";

function normalizeRecordingTimeOffsetMs(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
}

async function pathExists(filePath: string): Promise<boolean> {
	try {
		await fs.access(filePath, fsConstants.F_OK);
		return true;
	} catch {
		return false;
	}
}

export function getRecordingSessionManifestPath(videoPath: string) {
	const extension = path.extname(videoPath);
	const baseName = path.basename(videoPath, extension);
	return path.join(path.dirname(videoPath), `${baseName}${RECORDING_SESSION_MANIFEST_SUFFIX}`);
}

export async function persistRecordingSessionManifest(
	session: RecordingSessionData,
): Promise<void> {
	const normalizedVideoPath = normalizeVideoSourcePath(session.videoPath);
	if (!normalizedVideoPath) {
		return;
	}

	const normalizedWebcamPath = normalizeVideoSourcePath(session.webcamPath ?? null);
	const manifestPath = getRecordingSessionManifestPath(normalizedVideoPath);

	if (!normalizedWebcamPath) {
		await fs.rm(manifestPath, { force: true });
		return;
	}

	const videoDir = path.dirname(normalizedVideoPath);
	const webcamBesideVideo =
		path.dirname(normalizedWebcamPath).toLowerCase() === videoDir.toLowerCase();

	const manifest: RecordingSessionManifest = {
		version: 3,
		videoFileName: path.basename(normalizedVideoPath),
		webcamFileName: path.basename(normalizedWebcamPath),
		// 缓存目录 / 异地路径必须存绝对路径；同目录仍写 basename 方便搬家。
		webcamPath: webcamBesideVideo ? undefined : normalizedWebcamPath,
		timeOffsetMs: normalizeRecordingTimeOffsetMs(session.timeOffsetMs),
	};

	await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
}

/** 同目录佩奇命名：camera-*-<epoch>.webm */
export async function findCompanionWebcamBesideVideo(
	videoPath: string,
): Promise<string | null> {
	const normalizedVideoPath = normalizeVideoSourcePath(videoPath);
	if (!normalizedVideoPath) {
		return null;
	}
	const dir = path.dirname(normalizedVideoPath);
	let entries: import("node:fs").Dirent[];
	try {
		entries = await fs.readdir(dir, { withFileTypes: true });
	} catch {
		return null;
	}

	let best: { path: string; mtimeMs: number } | null = null;
	for (const entry of entries) {
		if (!entry.isFile()) {
			continue;
		}
		const name = entry.name;
		if (!/^camera-.*\.webm$/iu.test(name) && !/-webcam\.(webm|mp4|mov|mkv)$/iu.test(name)) {
			continue;
		}
		const fullPath = path.join(dir, name);
		try {
			const stat = await fs.stat(fullPath);
			if (!best || stat.mtimeMs > best.mtimeMs) {
				best = { path: fullPath, mtimeMs: stat.mtimeMs };
			}
		} catch {
			continue;
		}
	}
	return best?.path ?? null;
}

export async function resolveRecordingSessionManifest(
	videoPath?: string | null,
): Promise<RecordingSessionData | null> {
	const normalizedVideoPath = normalizeVideoSourcePath(videoPath);
	if (!normalizedVideoPath) {
		return null;
	}

	const manifestPath = getRecordingSessionManifestPath(normalizedVideoPath);

	try {
		const content = await fs.readFile(manifestPath, "utf-8");
		const parsed = parseJsonWithByteOrderMark<Partial<RecordingSessionManifest>>(content);
		if (parsed.version !== 1 && parsed.version !== 2 && parsed.version !== 3) {
			return null;
		}

		const timeOffsetMs = normalizeRecordingTimeOffsetMs(parsed.timeOffsetMs);
		const absoluteCandidate =
			typeof parsed.webcamPath === "string" && parsed.webcamPath.trim()
				? path.resolve(parsed.webcamPath.trim())
				: null;
		const basename =
			typeof parsed.webcamFileName === "string" && parsed.webcamFileName.trim()
				? parsed.webcamFileName.trim()
				: null;
		const besideCandidate = basename
			? path.join(path.dirname(normalizedVideoPath), basename)
			: null;

		for (const candidate of [absoluteCandidate, besideCandidate]) {
			if (candidate && (await pathExists(candidate))) {
				return {
					videoPath: normalizedVideoPath,
					webcamPath: candidate,
					timeOffsetMs,
				};
			}
		}

		// 旧清单只写了缓存 basename，同目录找不到：回退扫佩奇 webm，不要把摄像头判死。
		const companion = await findCompanionWebcamBesideVideo(normalizedVideoPath);
		return {
			videoPath: normalizedVideoPath,
			webcamPath: companion,
			timeOffsetMs,
		};
	} catch {
		return null;
	}
}

export async function resolveLinkedWebcamPath(videoPath?: string | null): Promise<string | null> {
	const normalizedVideoPath = normalizeVideoSourcePath(videoPath);
	if (!normalizedVideoPath) {
		return null;
	}

	const extension = path.extname(normalizedVideoPath);
	const baseName = path.basename(normalizedVideoPath, extension);
	if (!baseName || baseName.endsWith("-webcam")) {
		return null;
	}

	const candidateExtensions = Array.from(
		new Set([extension, ".webm", ".mp4", ".mov", ".mkv", ".avi"].filter(Boolean)),
	);

	for (const candidateExtension of candidateExtensions) {
		const candidatePath = path.join(
			path.dirname(normalizedVideoPath),
			`${baseName}-webcam${candidateExtension}`,
		);

		if (await pathExists(candidatePath)) {
			return candidatePath;
		}
	}

	return findCompanionWebcamBesideVideo(normalizedVideoPath);
}

export async function resolveRecordingSession(
	videoPath?: string | null,
): Promise<RecordingSessionData | null> {
	const normalizedVideoPath = normalizeVideoSourcePath(videoPath);
	if (!normalizedVideoPath) {
		return null;
	}

	const manifestSession = await resolveRecordingSessionManifest(normalizedVideoPath);
	if (manifestSession?.webcamPath) {
		return manifestSession;
	}

	const linkedWebcamPath =
		manifestSession?.webcamPath ?? (await resolveLinkedWebcamPath(normalizedVideoPath));
	return {
		videoPath: normalizedVideoPath,
		webcamPath: linkedWebcamPath,
		timeOffsetMs: manifestSession?.timeOffsetMs,
	};
}
