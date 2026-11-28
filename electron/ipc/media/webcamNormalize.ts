import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { app } from "electron";
import { getFfmpegBinaryPath } from "../ffmpeg/binary";
import { approveUserPath } from "../utils";

/**
 * Webcam normalisation.
 *
 * MediaRecorder-style WebM (VP9, variable frame rate) is very expensive to seek: a
 * seek costs ~42 ms versus ~7 ms for H.264, and the export seeks the webcam once per
 * output frame. Converting once at import time keeps the export on the fast path
 * without the user ever thinking about codecs.
 */

const execFileAsync = promisify(execFile);

function getCacheDir() {
	return path.join(app.getPath("userData"), "webcam-cache");
}

function cacheKey(filePath: string, size: number, mtimeMs: number) {
	return createHash("sha1")
		.update(`${filePath}|${size}|${mtimeMs}`)
		.digest("hex")
		.slice(0, 16);
}

type ProbeResult = {
	codec: string | null;
	width: number;
	height: number;
	frameRate: number | null;
	isVariableFrameRate: boolean;
};

async function probeMedia(filePath: string): Promise<ProbeResult | null> {
	const ffmpegPath = getFfmpegBinaryPath();
	let stderr = "";
	try {
		const result = await execFileAsync(ffmpegPath, ["-hide_banner", "-i", filePath], {
			timeout: 20000,
			maxBuffer: 8 * 1024 * 1024,
		});
		stderr = result.stderr;
	} catch (error) {
		stderr = (error as { stderr?: string }).stderr ?? "";
	}

	const dims = /Video:\s*(\w+)[^\n]*?(\d{2,5})x(\d{2,5})/.exec(stderr);
	if (!dims) {
		return null;
	}
	const fpsMatch = /(\d+(?:\.\d+)?)\s*fps/.exec(stderr);
	const tbrMatch = /(\d+(?:\.\d+)?)\s*tbr/.exec(stderr);
	const fps = fpsMatch ? Number.parseFloat(fpsMatch[1]) : null;
	const tbr = tbrMatch ? Number.parseFloat(tbrMatch[1]) : null;

	return {
		codec: dims[1]?.toLowerCase() ?? null,
		width: Number(dims[2]),
		height: Number(dims[3]),
		frameRate: fps,
		// ffmpeg reports "tbr" as a very high value for variable frame rate sources.
		isVariableFrameRate: Boolean(fps && tbr && Math.abs(fps - tbr) > 1),
	};
}

export async function ensureWebcamNormalized(filePath: string) {
	try {
		const stats = await fs.stat(filePath);
		const info = await probeMedia(filePath);
		if (!info) {
			return { success: false as const, error: "无法读取摄像头素材信息。" };
		}

		const extension = path.extname(filePath).toLowerCase();
		const isH264Mp4 = info.codec === "h264" && (extension === ".mp4" || extension === ".mov");
		if (isH264Mp4 && !info.isVariableFrameRate) {
			return { success: true as const, path: filePath, converted: false };
		}

		const dir = getCacheDir();
		await fs.mkdir(dir, { recursive: true });
		const targetPath = path.join(dir, `${cacheKey(filePath, stats.size, stats.mtimeMs)}.mp4`);

		const isUsableH264 = async (candidate: string) => {
			try {
				const produced = await fs.stat(candidate);
				if (produced.size < 1024) {
					return false;
				}
				const probed = await probeMedia(candidate);
				return Boolean(
					probed &&
						probed.codec === "h264" &&
						probed.width > 0 &&
						probed.height > 0,
				);
			} catch {
				return false;
			}
		};

		try {
			const existing = await fs.stat(targetPath);
			if (existing.size > 0 && (await isUsableH264(targetPath))) {
				approveUserPath(targetPath);
				return { success: true as const, path: targetPath, converted: true, cached: true };
			}
			if (existing.size > 0) {
				await fs.rm(targetPath, { force: true });
			}
		} catch {
			// not converted yet
		}

		// Even dimensions are required by H.264; a fixed 30 fps timeline makes seeking
		// predictable and matches the export frame rate.
		const ffmpegPath = getFfmpegBinaryPath();
		await execFileAsync(
			ffmpegPath,
			[
				"-y",
				"-hide_banner",
				"-loglevel",
				"error",
				"-fflags",
				"+genpts",
				"-i",
				filePath,
				"-vf",
				"scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=30",
				"-c:v",
				"libx264",
				"-preset",
				"veryfast",
				"-crf",
				"20",
				"-pix_fmt",
				"yuv420p",
				"-g",
				"30",
				"-an",
				"-movflags",
				"+faststart",
				targetPath,
			],
			{ timeout: 30 * 60 * 1000, maxBuffer: 16 * 1024 * 1024 },
		);

		if (!(await isUsableH264(targetPath))) {
			await fs.rm(targetPath, { force: true }).catch(() => undefined);
			// 坏缓存不能用：继续用原始 webm 预览，避免编辑器气泡永远空白。
			approveUserPath(filePath);
			return { success: true as const, path: filePath, converted: false };
		}
		approveUserPath(targetPath);
		return { success: true as const, path: targetPath, converted: true, cached: false };
	} catch (error) {
		return {
			success: false as const,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}
