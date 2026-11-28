import type { AudioPeaksData } from "../timeline/core/timelineTypes";

export type SourceAudioTrackId = "mixed" | "system" | "mic" | (string & {});

export interface SourceAudioTrackSetting {
	volume: number;
	normalize: boolean;
}

export type SourceAudioTrackSettings = Record<string, SourceAudioTrackSetting>;

export interface SourceAudioTrackMetaItem {
	id: SourceAudioTrackId;
	label: string;
}

export type SourceAudioTrackMeta = SourceAudioTrackMetaItem[];

export interface SourceAudioTrackWithPeaks extends SourceAudioTrackMetaItem {
	peaks: AudioPeaksData;
}

export const SOURCE_AUDIO_FALLBACK_TOAST_ID = "source-audio-fallback-error";
export const SOURCE_AUDIO_NORMALIZE_GAIN = 1.35;
/** Post-record boost for quiet screen recordings (export supports up to 2×). */
export const SOURCE_AUDIO_MAX_GAIN = 2;

export function clampSourceAudioTrackVolume(volume: number): number {
	if (!Number.isFinite(volume)) {
		return 1;
	}
	return Math.max(0, Math.min(SOURCE_AUDIO_MAX_GAIN, volume));
}
