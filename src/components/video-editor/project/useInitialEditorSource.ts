/* biome-ignore-all lint/correctness/useExhaustiveDependencies: editor state setters are stable and initial source loading intentionally runs once per launch configuration. */
import { type MutableRefObject, useEffect, useRef } from "react";
import { fromFileUrl, resolveVideoUrl } from "../projectPersistence";
import type { getDevOpenRecordingConfig, getSmokeExportConfig } from "../smokeExportConfig";
import type { useAppearanceState } from "../state/useAppearanceState";
import type { useProjectState } from "../state/useProjectState";
import type { useTimelineState } from "../state/useTimelineState";
import { isFreshAutoRecordingPath } from "../../../lib/recording/isFreshAutoRecordingPath";
import { pathsMatchForSession } from "../../../lib/paths/compareLocalPaths";
import { DEFAULT_WEBCAM_TIME_OFFSET_MS } from "../types";

const FRESH_RECORDING_WEBCAM_INITIAL_DELAY_MS = 2_500;
const FRESH_RECORDING_WEBCAM_LINK_TIMEOUT_MS = 15_000;

function logFreshWebcamLoad(message: string): void {
	void window.electronAPI
		?.writeDiagnosticLog?.(`[fresh-webcam-load] ${message}`)
		.catch(() => undefined);
}

type SessionPresentation = {
	hideOverlayCursorByDefault?: boolean;
	nativeCaptureUnavailable?: boolean;
};

type Input = {
	project: ReturnType<typeof useProjectState>;
	appearance: ReturnType<typeof useAppearanceState>;
	timeline: ReturnType<typeof useTimelineState>;
	smokeConfig: ReturnType<typeof getSmokeExportConfig>;
	devConfig: ReturnType<typeof getDevOpenRecordingConfig>;
	videoSourcePath: string | null;
	pendingFreshRecordingAutoZoomPathRef: MutableRefObject<string | null>;
	applyLoadedProject: (candidate: unknown, path?: string | null) => Promise<boolean>;
	resetSourceScopedEditorState: () => void;
	applySessionPresentation: (session: SessionPresentation | null | undefined) => void;
};

export function useInitialEditorSource({
	project,
	appearance,
	timeline,
	smokeConfig,
	devConfig,
	videoSourcePath,
	pendingFreshRecordingAutoZoomPathRef,
	applyLoadedProject,
	resetSourceScopedEditorState,
	applySessionPresentation,
}: Input) {
	const initialLoadStartedRef = useRef(false);

	useEffect(() => {
		// This effect owns launch-time hydration. Several of the callbacks it uses
		// intentionally close over live editor state, so their identities may change
		// after hydration updates that state. Never interpret that as a request to
		// reload the source and reset the editor again.
		if (initialLoadStartedRef.current) return;
		initialLoadStartedRef.current = true;

		async function loadInitialData() {
			try {
				if (smokeConfig.enabled && smokeConfig.projectPath) {
					const result = await window.electronAPI.openProjectFileAtPath(
						smokeConfig.projectPath,
					);
					if (!result.success || !result.project) {
						project.setError(
							`Smoke export failed to load project ${smokeConfig.projectPath}: ${result.error || result.message || "unknown error"}`,
						);
						return;
					}
					if (
						!(await applyLoadedProject(
							result.project,
							result.path ?? smokeConfig.projectPath,
						))
					) {
						project.setError(
							`Smoke export could not apply project ${smokeConfig.projectPath}`,
						);
						return;
					}
					project.setError(null);
					return;
				}

				if (!smokeConfig.enabled && devConfig.inputPath) {
					const sourcePath = fromFileUrl(devConfig.inputPath);
					const webcamPath = devConfig.webcamInputPath
						? fromFileUrl(devConfig.webcamInputPath)
						: null;
					let alignedOffsetMs = DEFAULT_WEBCAM_TIME_OFFSET_MS;
					if (webcamPath) {
						// 先写入 session 放行读路径，再解析预览 URL，避免 getLocalMediaUrl 403。
						await window.electronAPI.setCurrentRecordingSession?.({
							videoPath: sourcePath,
							webcamPath,
							timeOffsetMs: alignedOffsetMs,
						});
						try {
							const stamp = /-(\d{13})\.[a-z0-9]+$/i.exec(
								webcamPath.split(/[\\/]/).pop() ?? "",
							);
							const epoch =
								await window.electronAPI.getRecordingStartEpoch(sourcePath);
							if (
								stamp &&
								epoch?.success &&
								typeof epoch.startedAtEpochMs === "number"
							) {
								alignedOffsetMs = Math.round(
									Number(stamp[1]) - epoch.startedAtEpochMs,
								);
								await window.electronAPI.setCurrentRecordingSession?.({
									videoPath: sourcePath,
									webcamPath,
									timeOffsetMs: alignedOffsetMs,
								});
							}
						} catch {
							// keep default
						}
					} else {
						await window.electronAPI.setCurrentVideoPath(sourcePath);
					}
					const sourceUrl = await resolveVideoUrl(sourcePath);
					project.setVideoSourcePath(sourcePath);
					project.setVideoPath(sourceUrl);
					project.setCurrentProjectPath(null);
					project.setLastSavedSnapshot(null);
					resetSourceScopedEditorState();
					pendingFreshRecordingAutoZoomPathRef.current =
						appearance.autoApplyFreshRecordingAutoZooms ? sourceUrl : null;
					appearance.setWebcam((previous) => ({
						...previous,
						enabled: Boolean(webcamPath),
						sourcePath: webcamPath,
						timeOffsetMs: alignedOffsetMs,
					}));
					if (webcamPath) {
						const webcamUrl = await resolveVideoUrl(webcamPath);
						appearance.setResolvedWebcamVideoUrl(webcamUrl);
					}
					void window.electronAPI
						.writeDiagnosticLog?.(
							`[webcam-sync] auto-align offset=${alignedOffsetMs}ms video=${sourcePath} cam=${webcamPath ?? ""}`,
						)
						.catch(() => undefined);
					project.setError(null);
					return;
				}

				if (smokeConfig.enabled) {
					if (!smokeConfig.inputPath) {
						project.setError("Smoke export input path is missing.");
						return;
					}
					const sourcePath = fromFileUrl(smokeConfig.inputPath);
					const webcamPath = smokeConfig.webcamInputPath
						? fromFileUrl(smokeConfig.webcamInputPath)
						: null;
					if (webcamPath) {
						await window.electronAPI.setCurrentRecordingSession?.({
							videoPath: sourcePath,
							webcamPath,
							timeOffsetMs: DEFAULT_WEBCAM_TIME_OFFSET_MS,
						});
					} else {
						await window.electronAPI.setCurrentVideoPath(sourcePath);
					}
					const sourceUrl = await resolveVideoUrl(sourcePath);
					project.setVideoSourcePath(sourcePath);
					project.setVideoPath(sourceUrl);
					project.setCurrentProjectPath(null);
					project.setLastSavedSnapshot(null);
					resetSourceScopedEditorState();
					pendingFreshRecordingAutoZoomPathRef.current = null;
					appearance.setWebcam((previous) => ({
						...previous,
						enabled: Boolean(webcamPath),
						sourcePath: webcamPath,
						timeOffsetMs: DEFAULT_WEBCAM_TIME_OFFSET_MS,
						shadow: smokeConfig.webcamShadow ?? previous.shadow,
						size: smokeConfig.webcamSize ?? previous.size,
						width: smokeConfig.webcamSize ?? previous.width ?? previous.size,
						height: smokeConfig.webcamSize ?? previous.height ?? previous.size,
					}));
					project.setError(null);
					return;
				}

				const sessionResult = await window.electronAPI.getCurrentRecordingSession?.();
				if (sessionResult?.success && sessionResult.session?.videoPath) {
					const sourcePath = fromFileUrl(sessionResult.session.videoPath);
					const sourceUrl = await resolveVideoUrl(sourcePath);
					project.setVideoSourcePath(sourcePath);
					project.setVideoPath(sourceUrl);
					project.setCurrentProjectPath(null);
					project.setLastSavedSnapshot(null);
					resetSourceScopedEditorState();
					pendingFreshRecordingAutoZoomPathRef.current =
						appearance.autoApplyFreshRecordingAutoZooms ? sourceUrl : null;
					applySessionPresentation(sessionResult.session);
					const sessionWebcamPath = sessionResult.session?.webcamPath
						? fromFileUrl(sessionResult.session.webcamPath)
						: null;
					let sessionOffsetMs =
						sessionResult.session?.timeOffsetMs ?? DEFAULT_WEBCAM_TIME_OFFSET_MS;
					if (sessionWebcamPath && (!sessionOffsetMs || sessionOffsetMs === 0)) {
						try {
							const stamp = /-(\d{13})\.[a-z0-9]+$/i.exec(
								sessionWebcamPath.split(/[\\/]/).pop() ?? "",
							);
							const epoch =
								await window.electronAPI.getRecordingStartEpoch(sourcePath);
							if (
								stamp &&
								epoch?.success &&
								typeof epoch.startedAtEpochMs === "number"
							) {
								sessionOffsetMs = Math.round(
									Number(stamp[1]) - epoch.startedAtEpochMs,
								);
								await window.electronAPI.setCurrentRecordingSession?.({
									videoPath: sourcePath,
									webcamPath: sessionWebcamPath,
									timeOffsetMs: sessionOffsetMs,
								});
							}
						} catch {
							// keep existing offset
						}
					}
					appearance.setWebcam((previous) => ({
						...previous,
						enabled: Boolean(sessionWebcamPath),
						sourcePath: sessionWebcamPath,
						timeOffsetMs: sessionOffsetMs,
					}));
					if (sessionWebcamPath) {
						void resolveVideoUrl(sessionWebcamPath).then((url) => {
							if (url) {
								appearance.setResolvedWebcamVideoUrl(url);
							}
						});
					}
					return;
				}

				const currentProject = await window.electronAPI.loadCurrentProjectFile();
				if (
					currentProject.success &&
					currentProject.project &&
					(await applyLoadedProject(currentProject.project, currentProject.path ?? null))
				) {
					return;
				}

				const currentVideo = await window.electronAPI.getCurrentVideoPath();
				if (!currentVideo.success || !currentVideo.path) {
					project.setError("No video to load. Please record or select a video.");
					return;
				}
				const sourcePath = fromFileUrl(currentVideo.path);
				const sourceUrl = await resolveVideoUrl(sourcePath);
				project.setVideoSourcePath(sourcePath);
				project.setVideoPath(sourceUrl);
				project.setCurrentProjectPath(null);
				project.setLastSavedSnapshot(null);
				resetSourceScopedEditorState();
				pendingFreshRecordingAutoZoomPathRef.current =
					appearance.autoApplyFreshRecordingAutoZooms &&
					isFreshAutoRecordingPath(sourcePath)
						? sourceUrl
						: null;
				applySessionPresentation(null);
				appearance.setWebcam((previous) => ({
					...previous,
					enabled: false,
					sourcePath: null,
					timeOffsetMs: DEFAULT_WEBCAM_TIME_OFFSET_MS,
				}));
			} catch (error) {
				project.setError(`Error loading video: ${String(error)}`);
			} finally {
				project.setLoading(false);
			}
		}
		void loadInitialData();
	}, [
		applyLoadedProject,
		applySessionPresentation,
		devConfig,
		resetSourceScopedEditorState,
		smokeConfig,
	]);

	useEffect(() => {
		if (!window.electronAPI.onRecordingSessionChanged) return;
		return window.electronAPI.onRecordingSessionChanged((session) => {
			const sessionSourcePath = session?.videoPath ? fromFileUrl(session.videoPath) : null;
			const webcamPath = session?.webcamPath ? fromFileUrl(session.webcamPath) : null;
			if (!session?.videoPath) {
				return;
			}
			if (videoSourcePath && !pathsMatchForSession(sessionSourcePath, videoSourcePath)) {
				return;
			}
			if (
				appearance.autoApplyFreshRecordingAutoZooms &&
				sessionSourcePath &&
				project.videoPath
			) {
				pendingFreshRecordingAutoZoomPathRef.current = project.videoPath;
			}
			appearance.setWebcam((previous) => ({
				...previous,
				enabled: Boolean(webcamPath),
				sourcePath: webcamPath,
				timeOffsetMs: webcamPath
					? (session.timeOffsetMs ?? previous.timeOffsetMs)
					: DEFAULT_WEBCAM_TIME_OFFSET_MS,
			}));
			if (webcamPath) {
				void resolveVideoUrl(webcamPath).then((url) => {
					if (url) {
						appearance.setResolvedWebcamVideoUrl(url);
					}
				});
			}
			timeline.setSourceAudioFallbackRefreshKey((key) => key + 1);
		});
	}, [
		videoSourcePath,
		appearance.autoApplyFreshRecordingAutoZooms,
		appearance.setWebcam,
		appearance.setResolvedWebcamVideoUrl,
		project.videoPath,
		pendingFreshRecordingAutoZoomPathRef,
		timeline.setSourceAudioFallbackRefreshKey,
	]);

	useEffect(() => {
		let cancelled = false;
		if (!appearance.webcam.sourcePath) {
			appearance.setResolvedWebcamVideoUrl(null);
			return;
		}
		void resolveVideoUrl(appearance.webcam.sourcePath).then((url) => {
			if (cancelled) return;
			appearance.setResolvedWebcamVideoUrl(url);
			void window.electronAPI
				?.writeDiagnosticLog?.(
					`[webcam-preview] resolveUrl ok=${Boolean(url)} path=${appearance.webcam.sourcePath} url=${url?.slice(0, 80) ?? ""}`,
				)
				.catch(() => undefined);
		});
		return () => {
			cancelled = true;
		};
	}, [appearance.webcam.sourcePath, appearance.setResolvedWebcamVideoUrl]);

	useEffect(() => {
		if (!appearance.autoApplyFreshRecordingAutoZooms) {
			pendingFreshRecordingAutoZoomPathRef.current = null;
		}
	}, [appearance.autoApplyFreshRecordingAutoZooms, pendingFreshRecordingAutoZoomPathRef]);

	const freshRecordingWebcamLoadFinishedRef = useRef<string | null>(null);

	useEffect(() => {
		if (!videoSourcePath || !isFreshAutoRecordingPath(videoSourcePath)) {
			return;
		}
		if (appearance.webcam.sourcePath) {
			return;
		}
		if (freshRecordingWebcamLoadFinishedRef.current === videoSourcePath) {
			return;
		}

		let cancelled = false;

		const applyLinkedWebcam = async (
			webcamPath: string,
			timeOffsetMs: number,
			source: string,
		): Promise<boolean> => {
			await window.electronAPI.setCurrentRecordingSession?.({
				videoPath: videoSourcePath,
				webcamPath,
				timeOffsetMs,
			});
			appearance.setWebcam((previous) => ({
				...previous,
				enabled: true,
				sourcePath: webcamPath,
				timeOffsetMs,
			}));
			const webcamUrl = await resolveVideoUrl(webcamPath);
			if (!cancelled && webcamUrl) {
				appearance.setResolvedWebcamVideoUrl(webcamUrl);
			}
			logFreshWebcamLoad(
				`applied source=${source} ok=${Boolean(webcamUrl)} video=${videoSourcePath} cam=${webcamPath}`,
			);
			return Boolean(webcamUrl);
		};

		const handle = window.setTimeout(() => {
			void (async () => {
				if (cancelled) {
					return;
				}
				logFreshWebcamLoad(`attempt start video=${videoSourcePath}`);
				try {
					const sessionResult = await window.electronAPI.getCurrentRecordingSession?.();
					const session = sessionResult?.success ? sessionResult.session : null;
					const sessionVideo = session?.videoPath ? fromFileUrl(session.videoPath) : null;
					const sessionWebcam = session?.webcamPath ? fromFileUrl(session.webcamPath) : null;
					if (
						sessionWebcam &&
						pathsMatchForSession(sessionVideo, videoSourcePath)
					) {
						await applyLinkedWebcam(
							sessionWebcam,
							session?.timeOffsetMs ?? DEFAULT_WEBCAM_TIME_OFFSET_MS,
							"session-memory",
						);
						if (!cancelled) {
							freshRecordingWebcamLoadFinishedRef.current = videoSourcePath;
						}
						return;
					}

					const reconcile = await window.electronAPI.reconcileRecordingSessionWebcam?.(
						videoSourcePath,
					);
					if (
						reconcile?.success &&
						reconcile.webcamPath
					) {
						const webcamPath = fromFileUrl(reconcile.webcamPath);
						await applyLinkedWebcam(
							webcamPath,
							reconcile.timeOffsetMs ?? DEFAULT_WEBCAM_TIME_OFFSET_MS,
							"disk-reconcile",
						);
						if (!cancelled) {
							freshRecordingWebcamLoadFinishedRef.current = videoSourcePath;
						}
						return;
					}

					if (typeof window.electronAPI.linkCompanionCameraRecording !== "function") {
						logFreshWebcamLoad(`abort no-link-api video=${videoSourcePath}`);
						if (!cancelled) {
							freshRecordingWebcamLoadFinishedRef.current = videoSourcePath;
						}
						return;
					}

					const linkResult = await Promise.race([
						window.electronAPI.linkCompanionCameraRecording(videoSourcePath),
						new Promise<null>((resolve) =>
							window.setTimeout(() => resolve(null), FRESH_RECORDING_WEBCAM_LINK_TIMEOUT_MS),
						),
					]);
					if (cancelled) {
						return;
					}
					if (!linkResult?.success || !linkResult.webcamPath) {
						logFreshWebcamLoad(
							`give-up timeout=${linkResult === null} success=${linkResult?.success ?? false} video=${videoSourcePath}`,
						);
						freshRecordingWebcamLoadFinishedRef.current = videoSourcePath;
						return;
					}

					const webcamPath = fromFileUrl(linkResult.webcamPath);
					await applyLinkedWebcam(
						webcamPath,
						linkResult.timeOffsetMs ?? DEFAULT_WEBCAM_TIME_OFFSET_MS,
						"companion-link",
					);
					freshRecordingWebcamLoadFinishedRef.current = videoSourcePath;
				} catch (error) {
					logFreshWebcamLoad(`error ${String(error)} video=${videoSourcePath}`);
					if (!cancelled) {
						freshRecordingWebcamLoadFinishedRef.current = videoSourcePath;
					}
				}
			})();
		}, FRESH_RECORDING_WEBCAM_INITIAL_DELAY_MS);

		return () => {
			cancelled = true;
			window.clearTimeout(handle);
		};
	}, [
		appearance.setResolvedWebcamVideoUrl,
		appearance.setWebcam,
		appearance.webcam.sourcePath,
		videoSourcePath,
	]);
}
