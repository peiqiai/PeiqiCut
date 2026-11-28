import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { promisify } from "node:util";
import { getFfmpegBinaryPath } from "../ffmpeg/binary";
import { getWindowsNativeMicPostFilters } from "./audioFilters";

const execFileAsync = promisify(execFile);

export async function postProcessWindowsNativeMicWav(
	micPath: string,
	noiseReductionEnabled: boolean,
): Promise<void> {
	const filters = getWindowsNativeMicPostFilters(noiseReductionEnabled);
	if (filters.length === 0) {
		return;
	}

	const tempPath = `${micPath}.denoise.tmp.wav`;
	try {
		await execFileAsync(
			getFfmpegBinaryPath(),
			[
				"-y",
				"-hide_banner",
				"-nostdin",
				"-nostats",
				"-i",
				micPath,
				"-af",
				[...filters, "aresample=async=1:first_pts=0"].join(","),
				"-c:a",
				"pcm_s16le",
				tempPath,
			],
			{ timeout: 120_000, maxBuffer: 10 * 1024 * 1024 },
		);
		await fs.rm(micPath, { force: true });
		await fs.rename(tempPath, micPath);
	} catch (error) {
		await fs.rm(tempPath, { force: true }).catch(() => undefined);
		console.warn("[recording] Native mic post-process failed, keeping dry WASAPI audio:", error);
	}
}