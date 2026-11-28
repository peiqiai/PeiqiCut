import fs from "node:fs/promises";
import path from "node:path";
import { resolveWebcamTimeOffsetMs } from "./recordingTimeOffset";

/**
 * 将摄像头素材与主视频关联：只记录路径与时间偏移，不复制、不删除、不重命名磁盘文件。
 * 偏移优先用 OBS `.cursor.json` 与佩奇文件名里的 epoch。
 */
export async function linkWebcamRecordingBesideVideo(
	webcamPath: string,
	videoPath: string,
): Promise<{ success: boolean; webcamPath?: string; timeOffsetMs?: number; error?: string }> {
	const trimmedWebcam = webcamPath.trim();
	const trimmedVideo = videoPath.trim();
	if (!trimmedWebcam || !trimmedVideo) {
		return { success: false, error: "缺少路径。" };
	}

	const resolvedWebcam = path.resolve(trimmedWebcam);
	const resolvedVideo = path.resolve(trimmedVideo);

	try {
		const stat = await fs.stat(resolvedWebcam);
		if (!stat.isFile() || stat.size <= 0) {
			return { success: false, error: "摄像头文件不存在或为空。" };
		}

		const timeOffsetMs = await resolveWebcamTimeOffsetMs(resolvedVideo, resolvedWebcam);
		return {
			success: true,
			webcamPath: resolvedWebcam,
			...(timeOffsetMs !== null ? { timeOffsetMs } : {}),
		};
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}