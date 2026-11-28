import launchStyles from "@/components/launch/LaunchWindow.module.css";
import { createDefaultHudPipelineSettings } from "./defaultPipelineSettings";
import { CameraPipeline, type PipelineSettings } from "./native/pipeline";

export type HudBubbleCameraSession = {
	pipeline: CameraPipeline;
	canvas: HTMLCanvasElement;
	rafId: number;
	settings: PipelineSettings;
};

let visionInitPromise: Promise<void> | null = null;
let pipelineReady = false;
let hudBubbleCompositorCaptureFrameRequester: (() => void) | null = null;

export function setHudBubbleCompositorCaptureFrameRequester(requester: (() => void) | null): void {
	hudBubbleCompositorCaptureFrameRequester = requester;
}

async function ensureVisionInitialized(pipeline: CameraPipeline): Promise<void> {
	if (pipeline.isVisionReady()) {
		pipelineReady = true;
		return;
	}
	if (!visionInitPromise) {
		visionInitPromise = pipeline.initVision().then(() => {
			pipelineReady = pipeline.isVisionReady();
		});
	}
	await visionInitPromise;
}

export function isNativeBubblePipelineReady(): boolean {
	return pipelineReady;
}

export type HudBubbleSettingsSource = PipelineSettings | (() => PipelineSettings);

function resolveSettings(source: HudBubbleSettingsSource): PipelineSettings {
	return typeof source === "function" ? source() : source;
}

/** Start WebGL bubble render loop; video stays mounted but can be hidden visually. */
export function startHudBubbleCameraSession(
	container: HTMLElement,
	video: HTMLVideoElement,
	settingsSource: HudBubbleSettingsSource = createDefaultHudPipelineSettings(),
): HudBubbleCameraSession {
	const initialSettings = resolveSettings(settingsSource);
	const mediaHost =
		container.querySelector<HTMLElement>("[data-bubble-media-host]") ?? container;
	const canvas = document.createElement("canvas");
	canvas.className = launchStyles.recordingWebcamPreviewMediaLayer;
	if (!mediaHost.contains(canvas)) {
		mediaHost.insertBefore(canvas, mediaHost.firstChild);
	}

	const pipeline = new CameraPipeline(canvas);
	let rafId = 0;

	const tick = (timestamp: number) => {
		if (video.readyState >= 2 && video.videoWidth > 0) {
			pipeline.render(video, resolveSettings(settingsSource), timestamp);
			hudBubbleCompositorCaptureFrameRequester?.();
		}
		rafId = requestAnimationFrame(tick);
	};

	void ensureVisionInitialized(pipeline).then(() => {
		rafId = requestAnimationFrame(tick);
	});

	return { pipeline, canvas, rafId, settings: initialSettings };
}

/** Sync side-loaded assets (background image) after runtime settings changes. */
export function applyHudBubblePipelineBackground(
	session: HudBubbleCameraSession | null,
	backgroundImage: string,
): void {
	if (!session) {
		return;
	}
	session.pipeline.setBackgroundImage(backgroundImage ?? "");
}

export function stopHudBubbleCameraSession(session: HudBubbleCameraSession | null): void {
	if (!session) {
		return;
	}
	cancelAnimationFrame(session.rafId);
	session.canvas.remove();
	session.pipeline.dispose();
}