import {
	SOURCE_AUDIO_MAX_GAIN,
	SOURCE_AUDIO_NORMALIZE_GAIN,
	type SourceAudioTrackSettings,
} from "@/components/video-editor/audio/audioTypes";
import type { SourceTrackId } from "./audioRoutingEngine";

export function resolveSourceTrackGain(
	sourceAudioTrackSettings: SourceAudioTrackSettings | undefined,
	trackId: SourceTrackId,
): number {
	const settings = sourceAudioTrackSettings?.[trackId];
	if (!settings) {
		return 1;
	}
	const normalizeGain = settings.normalize ? SOURCE_AUDIO_NORMALIZE_GAIN : 1;
	return Math.max(0, Math.min(SOURCE_AUDIO_MAX_GAIN, settings.volume * normalizeGain));
}

/** Gain for embedded MP4 audio when the editor labels that source as system or mixed. */
export function resolveEmbeddedSourceTrackGain(
	sourceAudioTrackSettings: SourceAudioTrackSettings | undefined,
): number {
	if (!sourceAudioTrackSettings) {
		return 1;
	}
	if (sourceAudioTrackSettings.mixed) {
		return resolveSourceTrackGain(sourceAudioTrackSettings, "mixed");
	}
	if (sourceAudioTrackSettings.system) {
		return resolveSourceTrackGain(sourceAudioTrackSettings, "system");
	}
	if (sourceAudioTrackSettings.mic) {
		return resolveSourceTrackGain(sourceAudioTrackSettings, "mic");
	}
	return 1;
}

export function hasNonDefaultSourceTrackSettings(
	sourceAudioTrackSettings?: SourceAudioTrackSettings,
): boolean {
	if (!sourceAudioTrackSettings) {
		return false;
	}
	return Object.values(sourceAudioTrackSettings).some(
		(settings) =>
			Math.abs((settings?.volume ?? 1) - 1) > 0.0005 || Boolean(settings?.normalize),
	);
}