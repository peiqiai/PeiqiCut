import fs from "node:fs/promises";
import { parseJsonWithByteOrderMark } from "../utils";

export type CaptureQualityPreset = "quality" | "performance";
export type CaptureResolutionPreset = "native" | "4k" | "2k" | "1080p" | "720p";

export interface RecordingPreferencesPatch {
	microphoneEnabled?: boolean;
	microphoneDeviceId?: string;
	/** Mic RNNoise / WebRTC noise reduction. Defaults to enabled when unset. */
	microphoneNoiseReductionEnabled?: boolean;
	systemAudioEnabled?: boolean;
	webcamEnabled?: boolean;
	webcamDeviceId?: string;
	/** WGC: quality = 60fps, performance = 30fps (less encoder load at 4K). */
	captureQualityPreset?: CaptureQualityPreset;
	/** Optional FPS cap; applied on top of the preset when lower. */
	captureMaxFps?: number;
	/** WGC / browser capture max height cap (`native` = full display). */
	captureResolutionPreset?: CaptureResolutionPreset;
	/** OBS WebSocket password (Tools → WebSocket Server Settings). */
	obsWebSocketPassword?: string;
	/** 联动佩奇桌面摄像头（camera-master）与 OBS 同开同停 */
	companionCameraEnabled?: boolean;
	/** Recordly 本机录制（非 OBS）时联动佩奇摄像头 */
	companionCameraSyncRecordly?: boolean;
	/** 优先使用安装包自带的佩奇摄像头（extraResources） */
	companionCameraUseBundled?: boolean;
	companionCameraExePath?: string;
	/** 冷启动摄像头后等待毫秒数再通知开始录制 */
	companionCameraWarmupMs?: number;
	/** 为 true 时停 OBS 会同时发停佩奇；默认 false，便于后停摄像头再自动挂钩 */
	companionCameraStopWithObs?: boolean;
	/** Pixabay API key for editor music library search */
	pixabayApiKey?: string;
}

export function createRecordingPreferencesStore(filePath: string) {
	let operationQueue: Promise<void> = Promise.resolve();

	const readFile = async (): Promise<Record<string, unknown>> => {
		try {
			const content = await fs.readFile(filePath, "utf-8");
			const parsed = parseJsonWithByteOrderMark<unknown>(content);
			return parsed && typeof parsed === "object" && !Array.isArray(parsed)
				? (parsed as Record<string, unknown>)
				: {};
		} catch {
			return {};
		}
	};

	return {
		async read(): Promise<Record<string, unknown>> {
			await operationQueue;
			return readFile();
		},
		async update(patch: RecordingPreferencesPatch): Promise<void> {
			const operation = operationQueue.then(async () => {
				const existing = await readFile();
				await fs.writeFile(
					filePath,
					JSON.stringify({ ...existing, ...patch }, null, 2),
					"utf-8",
				);
			});
			operationQueue = operation.catch(() => undefined);
			await operation;
		},
	};
}
