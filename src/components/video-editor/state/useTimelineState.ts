import {
	type Dispatch,
	type MutableRefObject,
	type SetStateAction,
	useCallback,
	useMemo,
	useRef,
	useState,
} from "react";
import type { SourceAudioTrackSettings } from "../audio/audioTypes";
import type { ClipTransition } from "../clipTransitions";
import type {
	AnnotationRegion,
	AudioRegion,
	AutoCaptionSettings,
	CaptionCue,
	ClipRegion,
	CursorTelemetryPoint,
	SpeedRegion,
	TrimRegion,
	WebcamLayoutRegion,
	ZoomRegion,
} from "../types";
import { DEFAULT_AUTO_CAPTION_SETTINGS } from "../types";
import { createTimelineHistory } from "./timelineHistory";

/**
 * Undo/redo for destructive timeline edits.
 *
 * Only the arrays that represent user content are tracked. Selection, telemetry
 * and appearance live outside the history so undoing a delete does not also
 * rewind the playhead or the cursor overlay.
 */

const HISTORY_LIMIT = 60;
/** Rapid successive edits to the same track (dragging a clip edge) collapse into one step. */
const COALESCE_WINDOW_MS = 600;

type EditableSnapshot = {
	zoomRegions: ZoomRegion[];
	webcamLayoutRegions: WebcamLayoutRegion[];
	clipRegions: ClipRegion[];
	clipTransitions: ClipTransition[];
	speedRegions: SpeedRegion[];
	annotationRegions: AnnotationRegion[];
	audioRegions: AudioRegion[];
	autoCaptions: CaptionCue[];
};

type SnapshotKey = keyof EditableSnapshot;

const EMPTY_SNAPSHOT: EditableSnapshot = {
	zoomRegions: [],
	webcamLayoutRegions: [],
	clipRegions: [],
	clipTransitions: [],
	speedRegions: [],
	annotationRegions: [],
	audioRegions: [],
	autoCaptions: [],
};

/**
 * Wraps a tracked array setter so every real change records an undo step first.
 * Returning a memoised function keeps the identity stable — consumers put these
 * setters in effect dependency arrays.
 */
function makeTrackedSetter<K extends SnapshotKey>(
	key: K,
	setState: Dispatch<SetStateAction<EditableSnapshot[K]>>,
	record: (key: SnapshotKey, structural?: boolean) => void,
	liveRef: MutableRefObject<EditableSnapshot>,
) {
	return (action: SetStateAction<EditableSnapshot[K]>) => {
		const previous = liveRef.current[key];
		const next =
			typeof action === "function"
				? (action as (prev: EditableSnapshot[K]) => EditableSnapshot[K])(previous)
				: action;
		if (next === previous) {
			return;
		}
		record(key, previous.length !== next.length);
		liveRef.current[key] = next;
		setState(next);
	};
}

function cloneList<T extends object>(list: T[]): T[] {
	return list.map((item) => ({ ...item }));
}

function cloneSnapshot(snapshot: EditableSnapshot): EditableSnapshot {
	return {
		zoomRegions: cloneList(snapshot.zoomRegions),
		webcamLayoutRegions: cloneList(snapshot.webcamLayoutRegions),
		clipRegions: cloneList(snapshot.clipRegions),
		clipTransitions: cloneList(snapshot.clipTransitions),
		speedRegions: cloneList(snapshot.speedRegions),
		annotationRegions: cloneList(snapshot.annotationRegions),
		audioRegions: cloneList(snapshot.audioRegions),
		autoCaptions: cloneList(snapshot.autoCaptions),
	};
}

export function useTimelineState() {
	const [zoomRegions, setZoomRegionsState] = useState<ZoomRegion[]>([]);
	const [cursorTelemetry, setCursorTelemetry] = useState<CursorTelemetryPoint[]>([]);
	const [cursorTelemetrySourcePath, setCursorTelemetrySourcePath] = useState<string | null>(null);
	const [selectedZoomId, setSelectedZoomId] = useState<string | null>(null);
	const [webcamLayoutRegions, setWebcamLayoutRegionsState] = useState<WebcamLayoutRegion[]>([]);
	const [selectedWebcamLayoutId, setSelectedWebcamLayoutId] = useState<string | null>(null);
	const [trimRegions, setTrimRegions] = useState<TrimRegion[]>([]);
	const [clipRegions, setClipRegionsState] = useState<ClipRegion[]>([]);
	const [clipTransitions, setClipTransitionsState] = useState<ClipTransition[]>([]);
	const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
	const [selectedTransitionId, setSelectedTransitionId] = useState<string | null>(null);
	const [speedRegions, setSpeedRegionsState] = useState<SpeedRegion[]>([]);
	const [annotationRegions, setAnnotationRegionsState] = useState<AnnotationRegion[]>([]);
	const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
	const [audioRegions, setAudioRegionsState] = useState<AudioRegion[]>([]);
	const [selectedAudioId, setSelectedAudioId] = useState<string | null>(null);
	const [selectedCaptionId, setSelectedCaptionId] = useState<string | null>(null);
	const [sourceAudioTrackSettingsByClip, setSourceAudioTrackSettingsByClip] = useState<
		Record<string, SourceAudioTrackSettings>
	>({});
	const [defaultSourceAudioTrackSettings, setDefaultSourceAudioTrackSettings] =
		useState<SourceAudioTrackSettings>({});
	const [sourceAudioFallbackRefreshKey, setSourceAudioFallbackRefreshKey] = useState(0);
	const [hasClipSourceAudio, setHasClipSourceAudio] = useState(false);
	const [autoCaptions, setAutoCaptionsState] = useState<CaptionCue[]>([]);
	const [autoCaptionSettings, setAutoCaptionSettings] = useState<AutoCaptionSettings>(
		DEFAULT_AUTO_CAPTION_SETTINGS,
	);

	// Mirrors the tracked arrays so a snapshot can be taken synchronously, before
	// React commits the update.
	const liveRef = useRef<EditableSnapshot>({ ...EMPTY_SNAPSHOT });
	const historyRef = useRef(
		createTimelineHistory<EditableSnapshot>({
			limit: HISTORY_LIMIT,
			coalesceWindowMs: COALESCE_WINDOW_MS,
		}),
	);
	const timeTravelRef = useRef(false);
	const [, bumpHistoryVersion] = useState(0);

	const record = useCallback((key: SnapshotKey, structural = false) => {
		if (timeTravelRef.current) {
			return;
		}
		historyRef.current.record(key, cloneSnapshot(liveRef.current), structural);
		bumpHistoryVersion((version) => version + 1);
	}, []);

	const applySnapshot = useCallback((snapshot: EditableSnapshot) => {
		const next = cloneSnapshot(snapshot);
		timeTravelRef.current = true;
		liveRef.current = next;
		setZoomRegionsState(next.zoomRegions);
		setWebcamLayoutRegionsState(next.webcamLayoutRegions);
		setClipRegionsState(next.clipRegions);
		setClipTransitionsState(next.clipTransitions);
		setSpeedRegionsState(next.speedRegions);
		setAnnotationRegionsState(next.annotationRegions);
		setAudioRegionsState(next.audioRegions);
		setAutoCaptionsState(next.autoCaptions);
		timeTravelRef.current = false;
	}, []);

	const undo = useCallback(() => {
		const previous = historyRef.current.undo(cloneSnapshot(liveRef.current));
		if (!previous) {
			return;
		}
		applySnapshot(previous);
		bumpHistoryVersion((version) => version + 1);
	}, [applySnapshot]);

	const redo = useCallback(() => {
		const next = historyRef.current.redo(cloneSnapshot(liveRef.current));
		if (!next) {
			return;
		}
		applySnapshot(next);
		bumpHistoryVersion((version) => version + 1);
	}, [applySnapshot]);

	const resetHistory = useCallback(() => {
		historyRef.current.reset();
		bumpHistoryVersion((version) => version + 1);
	}, []);

	const setZoomRegions = useMemo(
		() => makeTrackedSetter("zoomRegions", setZoomRegionsState, record, liveRef),
		[record],
	);
	const setWebcamLayoutRegions = useMemo(
		() =>
			makeTrackedSetter(
				"webcamLayoutRegions",
				setWebcamLayoutRegionsState,
				record,
				liveRef,
			),
		[record],
	);
	const setClipRegions = useMemo(
		() => makeTrackedSetter("clipRegions", setClipRegionsState, record, liveRef),
		[record],
	);
	const setClipTransitions = useMemo(
		() => makeTrackedSetter("clipTransitions", setClipTransitionsState, record, liveRef),
		[record],
	);
	const setSpeedRegions = useMemo(
		() => makeTrackedSetter("speedRegions", setSpeedRegionsState, record, liveRef),
		[record],
	);
	const setAnnotationRegions = useMemo(
		() => makeTrackedSetter("annotationRegions", setAnnotationRegionsState, record, liveRef),
		[record],
	);
	const setAudioRegions = useMemo(
		() => makeTrackedSetter("audioRegions", setAudioRegionsState, record, liveRef),
		[record],
	);
	const setAutoCaptions = useMemo(
		() => makeTrackedSetter("autoCaptions", setAutoCaptionsState, record, liveRef),
		[record],
	);

	return {
		zoomRegions,
		setZoomRegions,
		cursorTelemetry,
		setCursorTelemetry,
		cursorTelemetrySourcePath,
		setCursorTelemetrySourcePath,
		selectedZoomId,
		setSelectedZoomId,
		webcamLayoutRegions,
		setWebcamLayoutRegions,
		selectedWebcamLayoutId,
		setSelectedWebcamLayoutId,
		trimRegions,
		setTrimRegions,
		clipRegions,
		setClipRegions,
		clipTransitions,
		setClipTransitions,
		selectedClipId,
		setSelectedClipId,
		selectedTransitionId,
		setSelectedTransitionId,
		speedRegions,
		setSpeedRegions,
		annotationRegions,
		setAnnotationRegions,
		selectedAnnotationId,
		setSelectedAnnotationId,
		audioRegions,
		setAudioRegions,
		selectedAudioId,
		setSelectedAudioId,
		selectedCaptionId,
		setSelectedCaptionId,
		sourceAudioTrackSettingsByClip,
		setSourceAudioTrackSettingsByClip,
		defaultSourceAudioTrackSettings,
		setDefaultSourceAudioTrackSettings,
		sourceAudioFallbackRefreshKey,
		setSourceAudioFallbackRefreshKey,
		hasClipSourceAudio,
		setHasClipSourceAudio,
		autoCaptions,
		setAutoCaptions,
		autoCaptionSettings,
		setAutoCaptionSettings,
		undo,
		redo,
		resetHistory,
		canUndo: historyRef.current.canUndo(),
		canRedo: historyRef.current.canRedo(),
	};
}
