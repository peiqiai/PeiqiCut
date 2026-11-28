import React, { useCallback, useMemo, useState } from "react";
import {
	clampSourceAudioTrackVolume,
	type SourceAudioTrackMeta,
	type SourceAudioTrackSettings,
} from "@/components/video-editor/audio/audioTypes";

interface UseSourceAudioTrackSettingsParams {
	selectedClipId: string | null;
	activeClipId: string | null;
	sourceAudioTrackSettingsByClip: Record<string, SourceAudioTrackSettings>;
	setSourceAudioTrackSettingsByClip: React.Dispatch<
		React.SetStateAction<Record<string, SourceAudioTrackSettings>>
	>;
	defaultSourceAudioTrackSettings: SourceAudioTrackSettings;
	setDefaultSourceAudioTrackSettings: React.Dispatch<
		React.SetStateAction<SourceAudioTrackSettings>
	>;
}

export interface UseSourceAudioTrackSettingsResult {
	sourceAudioTrackMeta: SourceAudioTrackMeta;
	activeSourceAudioTrackSettings: SourceAudioTrackSettings;
	selectedClipSourceAudioTrackSettings: SourceAudioTrackSettings;
	getSourceAudioTrackSettingsForClip: (clipId: string | null) => SourceAudioTrackSettings;
	onSourceAudioTracksMetaChange: (tracks: SourceAudioTrackMeta) => void;
	onDefaultSourceAudioTrackVolumeChange: (id: string, volume: number) => void;
	onDefaultSourceAudioTrackNormalizeChange: (id: string, normalize: boolean) => void;
	onSelectedClipSourceAudioTrackVolumeChange: (id: string, volume: number) => void;
	onSelectedClipSourceAudioTrackNormalizeChange: (id: string, normalize: boolean) => void;
}

function isSameTrackMeta(left: SourceAudioTrackMeta, right: SourceAudioTrackMeta): boolean {
	if (left.length !== right.length) return false;
	for (let index = 0; index < left.length; index += 1) {
		const leftTrack = left[index];
		const rightTrack = right[index];
		if (!leftTrack || !rightTrack) return false;
		if (leftTrack.id !== rightTrack.id || leftTrack.label !== rightTrack.label) {
			return false;
		}
	}
	return true;
}

export function useSourceAudioTrackSettings({
	selectedClipId,
	activeClipId,
	sourceAudioTrackSettingsByClip,
	setSourceAudioTrackSettingsByClip,
	defaultSourceAudioTrackSettings,
	setDefaultSourceAudioTrackSettings,
}: UseSourceAudioTrackSettingsParams): UseSourceAudioTrackSettingsResult {
	const [sourceAudioTrackMeta, setSourceAudioTrackMeta] = useState<SourceAudioTrackMeta>([]);

	const activeSourceAudioTrackSettings = useMemo(() => {
		if (!activeClipId) {
			return defaultSourceAudioTrackSettings;
		}
		return {
			...defaultSourceAudioTrackSettings,
			...(sourceAudioTrackSettingsByClip[activeClipId] ?? {}),
		};
	}, [activeClipId, defaultSourceAudioTrackSettings, sourceAudioTrackSettingsByClip]);

	const selectedClipSourceAudioTrackSettings = useMemo(() => {
		if (!selectedClipId) {
			return defaultSourceAudioTrackSettings;
		}
		return {
			...defaultSourceAudioTrackSettings,
			...(sourceAudioTrackSettingsByClip[selectedClipId] ?? {}),
		};
	}, [defaultSourceAudioTrackSettings, selectedClipId, sourceAudioTrackSettingsByClip]);

	const onSourceAudioTracksMetaChange = useCallback(
		(tracks: SourceAudioTrackMeta) => {
			setSourceAudioTrackMeta((prev) => (isSameTrackMeta(prev, tracks) ? prev : tracks));
			setDefaultSourceAudioTrackSettings((prev) => {
				const next: SourceAudioTrackSettings = {};
				for (const track of tracks) {
					next[track.id] = prev[track.id] ?? { volume: 1, normalize: false };
				}
				const prevKeys = Object.keys(prev);
				const nextKeys = Object.keys(next);
				if (prevKeys.length !== nextKeys.length) {
					return next;
				}
				for (const key of nextKeys) {
					const prevSetting = prev[key];
					const nextSetting = next[key];
					if (!prevSetting || !nextSetting) {
						return next;
					}
					if (
						prevSetting.volume !== nextSetting.volume ||
						prevSetting.normalize !== nextSetting.normalize
					) {
						return next;
					}
				}
				return prev;
			});
		},
		[setDefaultSourceAudioTrackSettings],
	);

	const getSourceAudioTrackSettingsForClip = useCallback(
		(clipId: string | null): SourceAudioTrackSettings => {
			if (!clipId) {
				return defaultSourceAudioTrackSettings;
			}
			return {
				...defaultSourceAudioTrackSettings,
				...(sourceAudioTrackSettingsByClip[clipId] ?? {}),
			};
		},
		[defaultSourceAudioTrackSettings, sourceAudioTrackSettingsByClip],
	);

	const onDefaultSourceAudioTrackVolumeChange = useCallback(
		(id: string, volume: number) => {
			const nextVolume = clampSourceAudioTrackVolume(volume);
			setDefaultSourceAudioTrackSettings((prev) => {
				const prevVolume = prev[id]?.volume ?? 1;
				const prevNormalize = prev[id]?.normalize ?? false;
				if (prevVolume === nextVolume && prev[id]?.normalize === prevNormalize) {
					return prev;
				}
				return {
					...prev,
					[id]: {
						volume: nextVolume,
						normalize: prevNormalize,
					},
				};
			});
		},
		[setDefaultSourceAudioTrackSettings],
	);

	const onDefaultSourceAudioTrackNormalizeChange = useCallback(
		(id: string, normalize: boolean) => {
			setDefaultSourceAudioTrackSettings((prev) => {
				const prevVolume = prev[id]?.volume ?? 1;
				if (prev[id]?.normalize === normalize) {
					return prev;
				}
				return {
					...prev,
					[id]: {
						volume: prevVolume,
						normalize,
					},
				};
			});
		},
		[setDefaultSourceAudioTrackSettings],
	);

	const onSelectedClipSourceAudioTrackVolumeChange = useCallback(
		(id: string, volume: number) => {
			if (!selectedClipId) return;
			setSourceAudioTrackSettingsByClip((prev) => {
				const prevClip = prev[selectedClipId] ?? defaultSourceAudioTrackSettings;
				const nextVolume = clampSourceAudioTrackVolume(volume);
				const prevNormalize = prevClip[id]?.normalize ?? false;
				if (
					prevClip[id]?.volume === nextVolume &&
					prevClip[id]?.normalize === prevNormalize
				) {
					return prev;
				}
				return {
					...prev,
					[selectedClipId]: {
						...prevClip,
						[id]: {
							volume: nextVolume,
							normalize: prevNormalize,
						},
					},
				};
			});
		},
		[defaultSourceAudioTrackSettings, selectedClipId, setSourceAudioTrackSettingsByClip],
	);

	const onSelectedClipSourceAudioTrackNormalizeChange = useCallback(
		(id: string, normalize: boolean) => {
			if (!selectedClipId) return;
			setSourceAudioTrackSettingsByClip((prev) => {
				const prevClip = prev[selectedClipId] ?? defaultSourceAudioTrackSettings;
				const prevVolume = prevClip[id]?.volume ?? 1;
				if (prevClip[id]?.normalize === normalize) {
					return prev;
				}
				return {
					...prev,
					[selectedClipId]: {
						...prevClip,
						[id]: {
							volume: prevVolume,
							normalize,
						},
					},
				};
			});
		},
		[defaultSourceAudioTrackSettings, selectedClipId, setSourceAudioTrackSettingsByClip],
	);

	return {
		sourceAudioTrackMeta,
		activeSourceAudioTrackSettings,
		selectedClipSourceAudioTrackSettings,
		getSourceAudioTrackSettingsForClip,
		onSourceAudioTracksMetaChange,
		onDefaultSourceAudioTrackVolumeChange,
		onDefaultSourceAudioTrackNormalizeChange,
		onSelectedClipSourceAudioTrackVolumeChange,
		onSelectedClipSourceAudioTrackNormalizeChange,
	};
}
