import { isBubbleCameraV2Enabled } from "../version";
import { PEIQI_FEATURE_MANIFEST } from "./defaultPipelineSettings";
import {
	isNativeBubblePipelineReady,
	startHudBubbleCameraSession,
	stopHudBubbleCameraSession,
	type HudBubbleCameraSession,
} from "./hudBubbleCameraSession";

export {
	CameraPipeline,
	type BeautySettings,
	type BackgroundSettings,
	type PipelineSettings,
	type BackgroundMode,
	type KeyerMode,
} from "./native/pipeline";
export { createDefaultHudPipelineSettings, DEFAULT_BEAUTY, DEFAULT_BACKGROUND } from "./defaultPipelineSettings";
export { startHudBubbleCameraSession, stopHudBubbleCameraSession, type HudBubbleCameraSession };
export { PEIQI_FEATURE_MANIFEST };

export function isPeiqiBubblePipelineReady(): boolean {
	return isBubbleCameraV2Enabled();
}

export function isHudNativeBubbleEffectsReady(): boolean {
	return isBubbleCameraV2Enabled() && isNativeBubblePipelineReady();
}