import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { app, ipcMain } from "electron";
import { getFfmpegBinaryPath } from "../ffmpeg/binary";
import { approveUserPath } from "../utils";

/**
 * Preview proxies.
 *
 * Editing a 4K source means decoding 4K on every seek and compositing it at 4K;
 * a 1080p proxy makes the editor responsive while the export still reads the
 * original file. The proxy is generated once per source (keyed by path, size and
 * mtime) and cached under userData.
 */

const execFileAsync = promisify(execFile);
const PROXY_TARGET_WIDTH = 1920;
const PROXY_CRF = 24;
const PROXY_PRESET = "veryfast";

function getProxyDir() {
	return path.join(app.getPath("userData"), "preview-proxies");
}

function getProxyKey(videoPath: string, size: number, mtimeMs: number) {
	return createHash("sha1")
		.update(`${videoPath}|${size}|${mtimeMs}`)
		.digest("hex")
		.slice(0, 16);
}

export async function probeVideoDimensions(videoPath: string) {
	const ffmpegPath = getFfmpegBinaryPath();
	let stderr = "";
	try {
		const result = await execFileAsync(ffmpegPath, ["-hide_banner", "-i", videoPath], {
			timeout: 20000,
			maxBuffer: 8 * 1024 * 1024,
		});
		stderr = result.stderr;
	} catch (error) {
		stderr = (error as { stderr?: string }).stderr ?? "";
	}
	const match = /Video:.*?(\d{2,5})x(\d{2,5})/.exec(stderr);
	if (!match) {
		return null;
	}
	const width = Number(match[1]);
	const height = Number(match[2]);
	if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
		return null;
	}
	const hasAudio = /Stream #.*Audio:/.test(stderr);
	return { width, height, hasAudio };
}

export async function ensurePreviewProxy(videoPath: string) {
	try {
		const stats = await fs.stat(videoPath);
		const info = await probeVideoDimensions(videoPath);
		if (!info) {
			return { success: false, error: "无法读取视频信息。" };
		}

		// Nothing to gain below 1080p.
		if (info.height <= 1080 && info.width <= PROXY_TARGET_WIDTH) {
			return { success: true, proxyPath: null, reason: "small-enough" };
		}

		const dir = getProxyDir();
		await fs.mkdir(dir, { recursive: true });
		const proxyPath = path.join(dir, `${getProxyKey(videoPath, stats.size, stats.mtimeMs)}.mp4`);

		try {
			const existing = await fs.stat(proxyPath);
			if (existing.size > 0) {
				// The media server only serves allow-listed paths; without this the
				// preview would fall back to a cross-drive file:// URL and fail to load.
				approveUserPath(proxyPath);
				return { success: true, proxyPath, cached: true };
			}
		} catch {
			// not generated yet
		}

		const ffmpegPath = getFfmpegBinaryPath();
		const args = [
			"-y",
			"-hide_banner",
			"-loglevel",
			"error",
			"-i",
			videoPath,
			"-vf",
			`scale=${PROXY_TARGET_WIDTH}:-2`,
			"-c:v",
			"libx264",
			"-preset",
			PROXY_PRESET,
			"-crf",
			String(PROXY_CRF),
			"-pix_fmt",
			"yuv420p",
			...(info.hasAudio ? ["-c:a", "aac", "-b:a", "128k"] : ["-an"]),
			"-movflags",
			"+faststart",
			proxyPath,
		];

		await execFileAsync(ffmpegPath, args, { timeout: 30 * 60 * 1000, maxBuffer: 16 * 1024 * 1024 });
		const produced = await fs.stat(proxyPath);
		if (produced.size <= 0) {
			return { success: false, error: "代理文件生成失败。" };
		}
		approveUserPath(proxyPath);
		return { success: true, proxyPath, cached: false };
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export async function getPreviewProxyCacheInfo() {
	try {
		const dir = getProxyDir();
		const entries = await fs.readdir(dir, { withFileTypes: true });
		let sizeBytes = 0;
		let count = 0;
		for (const entry of entries) {
			if (!entry.isFile()) continue;
			try {
				const stats = await fs.stat(path.join(dir, entry.name));
				sizeBytes += stats.size;
				count += 1;
			} catch {
				// skip
			}
		}
		return { success: true, sizeBytes, count };
	} catch {
		return { success: true, sizeBytes: 0, count: 0 };
	}
}

export async function clearPreviewProxyCache() {
	const info = await getPreviewProxyCacheInfo();
	try {
		await fs.rm(getProxyDir(), { recursive: true, force: true });
		return { success: true, freedBytes: info.sizeBytes ?? 0, count: info.count ?? 0 };
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export function registerPreviewProxyHandlers() {
	ipcMain.handle("ensure-preview-proxy", async (_, videoPath: string) => {
		if (typeof videoPath !== "string" || !videoPath.trim()) {
			return { success: false, error: "缺少视频路径。" };
		}
		return ensurePreviewProxy(videoPath);
	});

	ipcMain.handle("probe-video-dimensions", async (_, videoPath: string) => {
		if (typeof videoPath !== "string" || !videoPath.trim()) {
			return { success: false, error: "缺少视频路径。" };
		}
		const info = await probeVideoDimensions(videoPath);
		if (!info) {
			return { success: false, error: "无法读取视频尺寸。" };
		}
		return { success: true, width: info.width, height: info.height };
	});

	ipcMain.handle("write-diagnostic-log", async (_, message: string) => {
		try {
			const logPath = path.join(app.getPath("userData"), "diagnostics.log");
			await fs.appendFile(
				logPath,
				`${new Date().toISOString()} ${String(message).slice(0, 2000)}\n`,
				"utf-8",
			);
			return { success: true };
		} catch {
			return { success: false };
		}
	});

	ipcMain.handle("ensure-webcam-normalized", async (_, filePath: string) => {
		if (typeof filePath !== "string" || !filePath.trim()) {
			return { success: false, error: "缺少路径。" };
		}
		const { ensureWebcamNormalized } = await import("./webcamNormalize");
		return ensureWebcamNormalized(filePath);
	});

	ipcMain.handle("preview-proxy-cache-info", async () => getPreviewProxyCacheInfo());
	ipcMain.handle("clear-preview-proxy-cache", async () => clearPreviewProxyCache());
}





