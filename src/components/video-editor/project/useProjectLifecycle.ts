/* biome-ignore-all lint/correctness/useExhaustiveDependencies: editor domain setters and refs are stable. */
import {
	type Dispatch,
	type MutableRefObject,
	type RefObject,
	type SetStateAction,
	useCallback,
	useEffect,
	useMemo,
	useRef,
} from "react";
import { toast } from "sonner";
import type { AspectRatio } from "@/utils/aspectRatioUtils";
import type { useExportSettings } from "../export/useExportSettings";
import type { UnsavedChangesDecision } from "../layout/EditorDialogs";
import {
	createProjectData,
	deriveNextId,
	fromFileUrl,
	getDefaultBorderRadiusPercent,
	legacyBorderRadiusPixelsToPercent,
	normalizeProjectEditor,
	resolveVideoUrl,
	stripPersistedDevMotionBlurSettings,
	validateProjectData,
} from "../projectPersistence";
import type { useAppearanceState } from "../state/useAppearanceState";
import type { useProjectState } from "../state/useProjectState";
import type { useTimelineState } from "../state/useTimelineState";
import { DEFAULT_WEBCAM_TIME_OFFSET_MS } from "../types";
import type { VideoPlaybackRef } from "../VideoPlayback";
import { cloneStructured } from "../videoEditorUtils";

type Input = {
	t: (key: string) => string;
	project: ReturnType<typeof useProjectState>;
	appearance: ReturnType<typeof useAppearanceState>;
	timeline: ReturnType<typeof useTimelineState>;
	exportSettings: ReturnType<typeof useExportSettings>;
	aspectRatio: AspectRatio;
	setAspectRatio: Dispatch<SetStateAction<AspectRatio>>;
	currentSourcePath: string | null;
	currentPersistedEditorState: Parameters<typeof createProjectData>[1];
	videoPlaybackRef: RefObject<VideoPlaybackRef | null>;
	setIsPlaying: Dispatch<SetStateAction<boolean>>;
	setCurrentTime: Dispatch<SetStateAction<number>>;
	setDuration: Dispatch<SetStateAction<number>>;
	applySessionPresentation: (
		session:
			| { hideOverlayCursorByDefault?: boolean; nativeCaptureUnavailable?: boolean }
			| null
			| undefined,
	) => void;
	refreshProjectLibrary: () => Promise<void>;
	buildPersistedEditorState: (
		editor: Parameters<typeof createProjectData>[1],
	) => Parameters<typeof createProjectData>[1];
	resetHistory: () => void;
	refs: {
		nextZoomIdRef: MutableRefObject<number>;
		nextWebcamLayoutIdRef: MutableRefObject<number>;
		nextClipIdRef: MutableRefObject<number>;
		nextAudioIdRef: MutableRefObject<number>;
		nextAnnotationIdRef: MutableRefObject<number>;
		nextAnnotationZIndexRef: MutableRefObject<number>;
		clipInitializedRef: MutableRefObject<boolean>;
		autoFullTrackClipIdRef: MutableRefObject<string | null>;
		autoFullTrackClipEndMsRef: MutableRefObject<number | null>;
		pendingFreshRecordingAutoZoomPathRef: MutableRefObject<string | null>;
		pendingFreshRecordingAutoSuggestTelemetryCountRef: MutableRefObject<number>;
		autoSuggestedVideoPathRef: MutableRefObject<string | null>;
	};
};

export function useProjectLifecycle(input: Input) {
	const { project, appearance } = input;
	const inputRef = useRef(input);
	inputRef.current = input;
	const pendingSaveDialogRef = useRef<{ resolve(saved: boolean): void } | null>(null);
	const pendingUnsavedDialogRef = useRef<{
		resolve(decision: UnsavedChangesDecision): void;
	} | null>(null);

	const applyLoadedProject = useCallback(async (candidate: unknown, path?: string | null) => {
		const current = inputRef.current;
		const { project, appearance, timeline, exportSettings, refs } = current;
		if (!validateProjectData(candidate)) return false;
		const loadedProject = candidate;
		const sourcePath = fromFileUrl(loadedProject.videoPath);
		const persistedEditor = stripPersistedDevMotionBlurSettings(loadedProject.editor ?? {});
		const editor = normalizeProjectEditor({
			...persistedEditor,
			borderRadius:
				loadedProject.version < 2 && typeof persistedEditor.borderRadius === "number"
					? persistedEditor.borderRadius === 0
						? getDefaultBorderRadiusPercent()
						: legacyBorderRadiusPixelsToPercent(persistedEditor.borderRadius)
					: persistedEditor.borderRadius,
		});
		try {
			current.videoPlaybackRef.current?.pause();
		} catch {
			/* preview may be tearing down */
		}
		current.setIsPlaying(false);
		current.setCurrentTime(0);
		current.setDuration(0);
		project.setError(null);
		project.setVideoSourcePath(sourcePath);
		project.setCurrentProjectPath(path ?? null);
		refs.pendingFreshRecordingAutoZoomPathRef.current = null;
		if (editor.webcam.sourcePath) {
			await window.electronAPI.setCurrentRecordingSession?.(
				{
					videoPath: sourcePath,
					webcamPath: editor.webcam.sourcePath,
					timeOffsetMs: editor.webcam.timeOffsetMs,
				},
				{ preserveProjectPath: Boolean(path) },
			);
			const session = await window.electronAPI.getCurrentRecordingSession?.();
			current.applySessionPresentation(session?.success ? session.session : null);
		} else {
			await window.electronAPI.setCurrentVideoPath(sourcePath, {
				preserveProjectPath: Boolean(path),
			});
			current.applySessionPresentation(null);
		}
		const sourceVideoUrl = await resolveVideoUrl(sourcePath);
		project.setVideoPath(sourceVideoUrl);

		appearance.setWallpaper(editor.wallpaper);
		appearance.setShadowIntensity(editor.shadowIntensity);
		appearance.setBackgroundBlur(editor.backgroundBlur);
		appearance.setZoomMotionBlur(editor.zoomMotionBlur);
		appearance.setZoomMotionBlurTuning({ ...editor.zoomMotionBlurTuning });
		appearance.setZoomTemporalMotionBlur(editor.zoomTemporalMotionBlur);
		appearance.setZoomMotionBlurSampleCount(editor.zoomMotionBlurSampleCount);
		appearance.setZoomMotionBlurShutterFraction(editor.zoomMotionBlurShutterFraction);
		appearance.setConnectZooms(editor.connectZooms);
		appearance.setZoomInDurationMs(editor.zoomInDurationMs);
		appearance.setZoomInOverlapMs(editor.zoomInOverlapMs);
		appearance.setZoomOutDurationMs(editor.zoomOutDurationMs);
		appearance.setConnectedZoomGapMs(editor.connectedZoomGapMs);
		appearance.setConnectedZoomDurationMs(editor.connectedZoomDurationMs);
		appearance.setZoomInEasing(editor.zoomInEasing);
		appearance.setZoomOutEasing(editor.zoomOutEasing);
		appearance.setConnectedZoomEasing(editor.connectedZoomEasing);
		appearance.setShowCursor(editor.showCursor);
		appearance.setLoopCursor(editor.loopCursor);
		appearance.setCursorStyle(editor.cursorStyle);
		appearance.setCursorSize(editor.cursorSize);
		appearance.setCursorSmoothing(editor.cursorSmoothing);
		appearance.setCursorSpringStiffnessMultiplier(editor.cursorSpringStiffnessMultiplier);
		appearance.setCursorSpringDampingMultiplier(editor.cursorSpringDampingMultiplier);
		appearance.setCursorSpringMassMultiplier(editor.cursorSpringMassMultiplier);
		appearance.setCameraSpringStiffnessMultiplier(editor.cameraSpringStiffnessMultiplier);
		appearance.setCameraSpringDampingMultiplier(editor.cameraSpringDampingMultiplier);
		appearance.setCameraSpringMassMultiplier(editor.cameraSpringMassMultiplier);
		appearance.setCursorClickEffect(editor.cursorClickEffect);
		appearance.setCursorClickEffectColor(editor.cursorClickEffectColor);
		appearance.setCursorClickEffectScale(editor.cursorClickEffectScale);
		appearance.setCursorClickEffectOpacity(editor.cursorClickEffectOpacity);
		appearance.setCursorClickEffectDurationMs(editor.cursorClickEffectDurationMs);
		appearance.setZoomSmoothness(editor.zoomSmoothness);
		appearance.setZoomClassicMode(editor.zoomClassicMode);
		appearance.setCursorMotionBlur(editor.cursorMotionBlur);
		appearance.setCursorClickBounce(editor.cursorClickBounce);
		appearance.setCursorClickBounceDuration(editor.cursorClickBounceDuration);
		appearance.setCursorSway(editor.cursorSway);
		appearance.setBorderRadius(editor.borderRadius);
		appearance.setPadding(editor.padding);
		appearance.setCropRegion(editor.cropRegion);
		appearance.setWebcam({
			...editor.webcam,
			enabled: editor.webcam.sourcePath ? true : editor.webcam.enabled,
		});
		timeline.setZoomRegions(editor.zoomRegions);
		if (
			appearance.autoApplyFreshRecordingAutoZooms &&
			editor.zoomRegions.length === 0
		) {
			refs.pendingFreshRecordingAutoZoomPathRef.current = sourceVideoUrl;
		}
		timeline.setWebcamLayoutRegions(editor.webcamLayoutRegions ?? []);
		timeline.setTrimRegions(editor.trimRegions);
		timeline.setClipRegions(editor.clipRegions);
		timeline.setClipTransitions(editor.clipTransitions ?? []);
		refs.clipInitializedRef.current = editor.clipRegions.length > 0;
		refs.autoFullTrackClipIdRef.current = null;
		refs.autoFullTrackClipEndMsRef.current = null;
		timeline.setSpeedRegions(editor.speedRegions);
		timeline.setAnnotationRegions(editor.annotationRegions);
		timeline.setAudioRegions(editor.audioRegions);
		timeline.setSourceAudioTrackSettingsByClip(editor.sourceAudioTrackSettingsByClip ?? {});
		timeline.setDefaultSourceAudioTrackSettings(editor.defaultSourceAudioTrackSettings ?? {});
		timeline.setAutoCaptions(editor.autoCaptions);
		timeline.setAutoCaptionSettings(editor.autoCaptionSettings);
		// Loading a project is not an undoable edit.
		timeline.resetHistory();
		current.setAspectRatio(editor.aspectRatio);
		exportSettings.setExportEncodingMode(editor.exportEncodingMode);
		exportSettings.setExportBackendPreference(editor.exportBackendPreference);
		exportSettings.setExportPipelineModel(editor.exportPipelineModel);
		exportSettings.setExportQuality(editor.exportQuality);
		exportSettings.setMp4FrameRate(editor.mp4FrameRate);
		exportSettings.setExportFormat(editor.exportFormat);
		exportSettings.setGifFrameRate(editor.gifFrameRate);
		exportSettings.setGifLoop(editor.gifLoop);
		exportSettings.setGifSizePreset(editor.gifSizePreset);
		timeline.setSelectedZoomId(null);
		timeline.setSelectedWebcamLayoutId(null);
		timeline.setSelectedClipId(null);
		timeline.setSelectedAnnotationId(null);
		timeline.setSelectedAudioId(null);
		refs.nextZoomIdRef.current = deriveNextId(
			"zoom",
			editor.zoomRegions.map(({ id }) => id),
		);
		refs.nextWebcamLayoutIdRef.current = deriveNextId(
			"webcam-layout",
			(editor.webcamLayoutRegions ?? []).map(({ id }) => id),
		);
		refs.nextClipIdRef.current = deriveNextId(
			"clip",
			editor.clipRegions.map(({ id }) => id),
		);
		refs.nextAudioIdRef.current = deriveNextId(
			"audio",
			editor.audioRegions.map(({ id }) => id),
		);
		refs.nextAnnotationIdRef.current = deriveNextId(
			"annotation",
			editor.annotationRegions.map(({ id }) => id),
		);
		refs.nextAnnotationZIndexRef.current =
			editor.annotationRegions.reduce((max, region) => Math.max(max, region.zIndex), 0) + 1;
		current.resetHistory();
		project.setLastSavedSnapshot(
			cloneStructured(
				createProjectData(
					sourcePath,
					current.buildPersistedEditorState(editor),
					loadedProject.projectId ?? null,
				),
			),
		);
		await current.refreshProjectLibrary();
		return true;
	}, []);

	const currentProjectSnapshot = useMemo(
		() =>
			input.currentSourcePath
				? createProjectData(
						input.currentSourcePath,
						input.currentPersistedEditorState,
						project.lastSavedSnapshot?.projectId ?? null,
					)
				: null,
		[
			input.currentSourcePath,
			input.currentPersistedEditorState,
			project.lastSavedSnapshot?.projectId,
		],
	);
	const resolveProjectSaveDialog = useCallback(
		(saved: boolean) => {
			const pending = pendingSaveDialogRef.current;
			pendingSaveDialogRef.current = null;
			project.setProjectSaveDialogOpen(false);
			project.setIsSavingProjectDialog(false);
			pending?.resolve(saved);
		},
		[project.setProjectSaveDialogOpen, project.setIsSavingProjectDialog],
	);
	const openProjectSaveDialog = useCallback(
		(initialName: string) => {
			pendingSaveDialogRef.current?.resolve(false);
			project.setProjectSaveDialogDraft(initialName);
			project.setProjectSaveDialogOpen(true);
			project.setIsSavingProjectDialog(false);
			return new Promise<boolean>((resolve) => {
				pendingSaveDialogRef.current = { resolve };
			});
		},
		[
			project.setProjectSaveDialogDraft,
			project.setProjectSaveDialogOpen,
			project.setIsSavingProjectDialog,
		],
	);
	const resolveUnsavedChangesDialog = useCallback(
		(decision: UnsavedChangesDecision) => {
			const pending = pendingUnsavedDialogRef.current;
			pendingUnsavedDialogRef.current = null;
			project.setUnsavedChangesDialogOpen(false);
			pending?.resolve(decision);
		},
		[project.setUnsavedChangesDialogOpen],
	);
	const openUnsavedChangesDialog = useCallback(
		(actionLabel: string) => {
			pendingUnsavedDialogRef.current?.resolve("cancel");
			project.setUnsavedChangesDialogActionLabel(actionLabel);
			project.setUnsavedChangesDialogOpen(true);
			return new Promise<UnsavedChangesDecision>((resolve) => {
				pendingUnsavedDialogRef.current = { resolve };
			});
		},
		[project.setUnsavedChangesDialogActionLabel, project.setUnsavedChangesDialogOpen],
	);

	const syncRecordingSessionWebcam = useCallback(
		async (webcamPath: string | null, offset?: number) => {
			if (!input.currentSourcePath || !window.electronAPI.setCurrentRecordingSession) return;
			await window.electronAPI.setCurrentRecordingSession(
				{
					videoPath: input.currentSourcePath,
					webcamPath,
					timeOffsetMs:
						webcamPath && Number.isFinite(offset)
							? (offset ?? DEFAULT_WEBCAM_TIME_OFFSET_MS)
							: webcamPath
								? appearance.webcam.timeOffsetMs
								: DEFAULT_WEBCAM_TIME_OFFSET_MS,
				},
				{ preserveProjectPath: Boolean(project.currentProjectPath) },
			);
		},
		[input.currentSourcePath, project.currentProjectPath, appearance.webcam.timeOffsetMs],
	);
	const syncActiveVideoSource = useCallback(
		async (sourcePath: string, webcamPath?: string | null) => {
			if (webcamPath) {
				await window.electronAPI.setCurrentRecordingSession?.(
					{
						videoPath: sourcePath,
						webcamPath,
						timeOffsetMs: appearance.webcam.timeOffsetMs,
					},
					{ preserveProjectPath: Boolean(project.currentProjectPath) },
				);
			} else
				await window.electronAPI.setCurrentVideoPath(sourcePath, {
					preserveProjectPath: Boolean(project.currentProjectPath),
				});
		},
		[appearance.webcam.timeOffsetMs, project.currentProjectPath],
	);
	const resetSourceScopedEditorState = useCallback(() => {
		const current = inputRef.current;
		const { timeline, refs } = current;
		timeline.setZoomRegions([]);
		timeline.setWebcamLayoutRegions([]);
		timeline.setTrimRegions([]);
		timeline.setClipRegions([]);
		timeline.setClipTransitions([]);
		refs.clipInitializedRef.current = false;
		refs.autoFullTrackClipIdRef.current = null;
		refs.autoFullTrackClipEndMsRef.current = null;
		timeline.setSpeedRegions([]);
		timeline.setAnnotationRegions([]);
		timeline.setAudioRegions([]);
		timeline.setCursorTelemetry([]);
		timeline.setCursorTelemetrySourcePath(null);
		timeline.setSourceAudioTrackSettingsByClip({});
		timeline.setDefaultSourceAudioTrackSettings({});
		timeline.setHasClipSourceAudio(false);
		timeline.setAutoCaptions([]);
		timeline.setAutoCaptionSettings((previous) => ({ ...previous, enabled: false }));
		timeline.resetHistory();
		timeline.setSelectedZoomId(null);
		timeline.setSelectedWebcamLayoutId(null);
		timeline.setSelectedClipId(null);
		timeline.setSelectedAnnotationId(null);
		timeline.setSelectedAudioId(null);
		refs.nextZoomIdRef.current = 1;
		refs.nextWebcamLayoutIdRef.current = 1;
		refs.nextClipIdRef.current = 1;
		refs.nextAudioIdRef.current = 1;
		refs.nextAnnotationIdRef.current = 1;
		refs.nextAnnotationZIndexRef.current = 1;
		refs.pendingFreshRecordingAutoSuggestTelemetryCountRef.current = 0;
		refs.autoSuggestedVideoPathRef.current = null;
		current.resetHistory();
	}, []);
	const handleUploadWebcam = useCallback(async () => {
		const result = await window.electronAPI.openVideoFilePicker();
		if (!result.success || !result.path) return;

		let pickedPath = result.path;

		// Recorders that stamp their start time in the filename (camera-master writes
		// camera-<readable>-<epochMs>.webm) can be aligned automatically against the
		// video's own recording start, so the user does not drag an offset.
		let resolvedOffsetMs = DEFAULT_WEBCAM_TIME_OFFSET_MS;
		const fileName = pickedPath.split(/[\\/]/).pop() ?? "";
		const stampMatch = /-(\d{13})\.[a-z0-9]+$/i.exec(fileName);
		if (stampMatch && input.currentSourcePath) {
			const cameraEpochMs = Number(stampMatch[1]);
			try {
				const epoch = await window.electronAPI.getRecordingStartEpoch(input.currentSourcePath);
				if (epoch?.success && typeof epoch.startedAtEpochMs === "number") {
					resolvedOffsetMs = Math.round(cameraEpochMs - epoch.startedAtEpochMs);
					void window.electronAPI
						.writeDiagnosticLog?.(
							`[webcam-sync] camera=${cameraEpochMs} video=${epoch.startedAtEpochMs} offset=${resolvedOffsetMs}ms`,
						)
						.catch(() => undefined);
				} else {
					void window.electronAPI
						.writeDiagnosticLog?.(
							`[webcam-sync] no video epoch; camera=${cameraEpochMs} file=${fileName}`,
						)
						.catch(() => undefined);
				}
			} catch {
				// keep the default offset
			}
		}

		// Normalise once at import: MediaRecorder-style WebM (VP9, VFR) costs ~42 ms per
		// seek and the exporter seeks the webcam every frame, so it is converted to a
		if (input.currentSourcePath) {
			try {
				const linked = await window.electronAPI.linkWebcamRecording({
					webcamPath: pickedPath,
					videoPath: input.currentSourcePath,
				});
				if (linked?.success && linked.webcamPath) {
					pickedPath = linked.webcamPath;
					if (typeof linked.timeOffsetMs === "number") {
						resolvedOffsetMs = linked.timeOffsetMs;
					}
				}
			} catch {
				// keep picked file
			}
		}

		await syncRecordingSessionWebcam(pickedPath, resolvedOffsetMs);
		const mediaAccess = await window.electronAPI.getLocalMediaUrl(fromFileUrl(pickedPath));
		const previewUrl =
			mediaAccess?.success && mediaAccess.url
				? mediaAccess.url
				: await resolveVideoUrl(pickedPath);
		appearance.setResolvedWebcamVideoUrl(previewUrl);
		appearance.setWebcam((previous) => ({
			...previous,
			enabled: true,
			sourcePath: pickedPath,
			timeOffsetMs: resolvedOffsetMs,
		}));
		void window.electronAPI
			.writeDiagnosticLog?.(
				`[webcam-preview] linked path=${pickedPath} mediaOk=${Boolean(mediaAccess?.success)}`,
			)
			.catch(() => undefined);
		if (mediaAccess?.success) {
			toast.success(input.t("settings.effects.webcamFootageAdded"));
		} else {
			toast.warning(input.t("settings.effects.webcamFootagePreviewFailed"));
		}
	}, [
		appearance.setWebcam,
		appearance.setResolvedWebcamVideoUrl,
		syncRecordingSessionWebcam,
		input.t,
		input.currentSourcePath,
	]);
	const handleClearWebcam = useCallback(async () => {
		appearance.setWebcam((previous) => ({
			...previous,
			enabled: false,
			sourcePath: null,
			timeOffsetMs: DEFAULT_WEBCAM_TIME_OFFSET_MS,
		}));
		await syncRecordingSessionWebcam(null);
		toast.success(input.t("settings.effects.webcamFootageRemoved"));
	}, [appearance.setWebcam, syncRecordingSessionWebcam, input.t]);

	// 预览保留原始 peiqi webm。坏掉的 H.264 缓存曾把气泡弄成永远空白；导出时再归一化。
	// Offer the draft back when the same video is reopened after a crash or a forced
	// close. The draft is only removed on a real project save or an explicit discard.
	const draftPromptRef = useRef<string | null>(null);
	useEffect(() => {
		const source = input.currentSourcePath;
		if (!source || draftPromptRef.current === source) {
			return;
		}
		let cancelled = false;
		void window.electronAPI
			.listProjectDrafts(source)
			.then((result) => {
				if (cancelled || !result?.success || !result.drafts?.length) {
					return;
				}
				const draft = result.drafts[0];
				draftPromptRef.current = source;
				const when = new Date(draft.savedAt).toLocaleString();
				toast("发现未保存的草稿", {
					description: `${when} 自动保存的剪辑`,
					duration: 20000,
					action: {
						label: "恢复",
						onClick: () => {
							void applyLoadedProject(draft.project, undefined);
						},
					},
					cancel: {
						label: "丢弃",
						onClick: () => {
							void window.electronAPI.clearProjectDraft(source).catch(() => undefined);
						},
					},
				});
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [input.currentSourcePath, applyLoadedProject]);
	return {
		applyLoadedProject,
		currentProjectSnapshot,
		resolveProjectSaveDialog,
		openProjectSaveDialog,
		resolveUnsavedChangesDialog,
		openUnsavedChangesDialog,
		syncActiveVideoSource,
		resetSourceScopedEditorState,
		handleUploadWebcam,
		handleClearWebcam,
	};
}






