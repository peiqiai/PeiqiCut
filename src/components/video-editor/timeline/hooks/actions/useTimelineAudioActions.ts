import { useCallback, useMemo } from "react";
import { addLocalAudioToTimeline } from "../../../audio/addLocalAudioToTimeline";
import type { TimelineAudioRegion } from "../../core/timelineTypes";
import { timelineNotifications } from "../utils/timelineNotifications";

interface AudioFilePickerResult {
	success: boolean;
	path?: string;
}

interface TimelineAudioActionsDeps {
	openFilePicker: () => Promise<AudioFilePickerResult | null | undefined>;
	reportError: (title: string, description: string) => void;
}

interface UseTimelineAudioActionsParams {
	timeline: {
		videoDuration: number;
		totalMs: number;
		currentTimeMs: number;
	};
	regions: {
		audio: TimelineAudioRegion[];
	};
	onAudioAdded?: (
		span: { start: number; end: number },
		audioPath: string,
		trackIndex?: number,
	) => void;
	deps?: Partial<TimelineAudioActionsDeps>;
}

async function defaultOpenFilePicker(): Promise<AudioFilePickerResult | null | undefined> {
	return window.electronAPI.openAudioFilePicker();
}

function buildTimelineAudioActionsDeps(
	overrides?: Partial<TimelineAudioActionsDeps>,
): TimelineAudioActionsDeps {
	return {
		openFilePicker: overrides?.openFilePicker ?? defaultOpenFilePicker,
		reportError: overrides?.reportError ?? timelineNotifications.error,
	};
}

export function useTimelineAudioActions({
	timeline,
	regions,
	onAudioAdded,
	deps: depsOverrides,
}: UseTimelineAudioActionsParams) {
	const { videoDuration, totalMs, currentTimeMs } = timeline;
	const { audio: audioRegions } = regions;
	const deps = useMemo(() => buildTimelineAudioActionsDeps(depsOverrides), [depsOverrides]);

	const handleAddAudio = useCallback(
		async (preferredTrackIndex?: number) => {
			if (!videoDuration || videoDuration === 0 || totalMs === 0 || !onAudioAdded) {
				return;
			}

			const result = await deps.openFilePicker();
			if (!result?.success || !result.path) {
				return;
			}

			await addLocalAudioToTimeline({
				audioPath: result.path,
				videoDuration,
				totalMs,
				currentTimeMs,
				audioRegions,
				preferredTrackIndex,
				onAudioAdded,
				reportError: deps.reportError,
			});
		},
		[videoDuration, totalMs, onAudioAdded, deps, currentTimeMs, audioRegions],
	);

	return { handleAddAudio };
}
