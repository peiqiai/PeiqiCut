import {
	CaretUpIcon,
	DotsThreeVerticalIcon,
	MicrophoneIcon,
	MicrophoneSlashIcon,
	MinusIcon,
	MonitorIcon,
	SpeakerHighIcon,
	SpeakerXIcon,
	TimerIcon,
	VideoCameraIcon,
	VideoCameraSlashIcon,
	XIcon,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { RxDragHandleDots2 } from "react-icons/rx";
import { HudBubbleV2SettingsPanel } from "@/components/launch/HudBubbleV2SettingsPanel";
import { Separator } from "@/components/ui/separator";
import { useScopedT } from "../../contexts/I18nContext";
import { useMicrophoneDevices } from "../../hooks/useMicrophoneDevices";
import { useScreenRecorder } from "../../hooks/useScreenRecorder";
import { useVideoDevices } from "../../hooks/useVideoDevices";
import { supportsHudCaptureProtection } from "../../lib/hudCaptureProtection";
import { Button } from "../ui/button";
import { HudInteractionContext } from "./contexts/HudInteractionContext";
import { canToggleFloatingWebcamPreview } from "./floatingWebcamPreview";
import { useHudBarDrag } from "./hooks/useHudBarDrag";
import { useLaunchHudInteractionState } from "./hooks/useLaunchHudInteractionState";
import { useLaunchWindowActions } from "./hooks/useLaunchWindowActions";
import { useLaunchWindowSystemState } from "./hooks/useLaunchWindowSystemState";
import { useRecordingTimer } from "./hooks/useRecordingTimer";
import { useWebcamPreviewOverlay } from "./hooks/useWebcamPreviewOverlay";
import styles from "./LaunchWindow.module.css";
import { MarqueeText } from "./MarqueeText";
import { CountdownPopover } from "./popovers/CountdownPopover";
import {
	LaunchPopoverCoordinatorProvider,
	useLaunchPopoverCoordinator,
} from "./popovers/LaunchPopoverCoordinator";
import { MicPopover } from "./popovers/MicPopover";
import { MorePopover } from "./popovers/MorePopover";
import { ProjectPopover } from "./popovers/ProjectPopover";
import { SourcePopover } from "./popovers/SourcePopover";
import { WebcamPopover } from "./popovers/WebcamPopover";
import { RecordingBackendControls, type RecordingBackend } from "./RecordingBackendControls";
import { CaptureSettingsControls } from "./CaptureSettingsControls";
import { HudLevelIconButton } from "./HudLevelIconButton";
import { WebcamToolbarTrigger } from "./WebcamToolbarTrigger";
import {
	normalizeCaptureResolutionPreset,
	type CaptureFpsOption,
	type CaptureResolutionPreset,
} from "@/lib/recording/captureSettings";

const SHOW_DEV_UPDATE_PREVIEW = import.meta.env.DEV;

export function LaunchWindow() {
	return (
		<LaunchPopoverCoordinatorProvider>
			<LaunchWindowContent />
		</LaunchPopoverCoordinatorProvider>
	);
}

function LaunchWindowContent() {
	const t = useScopedT("launch");
	const { openId, requestClose, requestOpen } = useLaunchPopoverCoordinator();

	const {
		recording,
		paused,
		finalizing,
		countdownActive,
		toggleRecording,
		microphoneEnabled,
		setMicrophoneEnabled,
		microphoneDeviceId,
		setMicrophoneDeviceId,
		microphoneNoiseReductionEnabled,
		setMicrophoneNoiseReductionEnabled,
		microphoneNoiseReductionEnvLocked,
		systemAudioEnabled,
		setSystemAudioEnabled,
		webcamEnabled,
		setWebcamEnabled,
		webcamDeviceId,
		setWebcamDeviceId,
		countdownDelay,
		setCountdownDelay,
		preparePermissions,
		prepareWebcamRecorder,
		beginWebcamCapture,
		stopWebcamRecorder,
		getWebcamRecordingStream,
		applyCapturePreferences,
	} = useScreenRecorder();

	// OBS WebSocket integration: Recordly tells OBS when to record (screen capture
	// stays on the GPU via OBS/NVENC), samples the cursor for the same interval, and
	// records the webcam on its own track so the editor can still composite the
	// bubble with its smooth follow-zoom behaviour.
	const [obsRecordingActive, setObsRecordingActive] = useState(false);
	const [obsStopping, setObsStopping] = useState(false);
	const [recordingBackend, setRecordingBackend] = useState<RecordingBackend>("obs");

	// Only the native recorder reports state here. Doing it for OBS made the renderer
	// set `recording = true`, which re-lays out the HUD (an extra-looking bar) and
	// started a second cursor capture in the main process alongside the OBS one.
	//
	// Critical: do NOT OR in `finalizing`. Stop sets recording=false + finalizing=true in
	// the same turn; if this effect still passed true, set-recording-state(true) would
	// wipe click samples and restart an empty capture before stopNative can persist
	// `.cursor.json` — so click-zoom never loads for Recordly/原声 recordings.
	useEffect(() => {
		void window.electronAPI?.setRecordingState(recording);
	}, [recording]);
	const [obsWebSocketPassword, setObsWebSocketPassword] = useState("");
	const [captureResolutionPreset, setCaptureResolutionPreset] =
		useState<CaptureResolutionPreset>("native");
	const [captureFps, setCaptureFps] = useState<CaptureFpsOption>(30);

	useEffect(() => {
		void window.electronAPI.getRecordingPreferences().then((result) => {
			if (!result?.success) {
				return;
			}
			if (typeof result.obsWebSocketPassword === "string") {
				setObsWebSocketPassword(result.obsWebSocketPassword);
			}
			const qualityPreset =
				result.captureQualityPreset === "quality" ? "quality" : "performance";
			setCaptureResolutionPreset(
				normalizeCaptureResolutionPreset(result.captureResolutionPreset),
			);
			const persistedFps =
				typeof result.captureMaxFps === "number" && result.captureMaxFps > 0
					? result.captureMaxFps
					: qualityPreset === "quality"
						? 60
						: 30;
			setCaptureFps(
				persistedFps >= 60 ? 60 : persistedFps <= 15 ? 15 : 30,
			);
		});
	}, []);

	const handleCaptureSettingsChange = useCallback(
		(next: {
			captureResolutionPreset: CaptureResolutionPreset;
			captureQualityPreset: "quality" | "performance";
			captureMaxFps: number;
		}) => {
			setCaptureResolutionPreset(next.captureResolutionPreset);
			setCaptureFps(
				next.captureMaxFps >= 60 ? 60 : next.captureMaxFps <= 15 ? 15 : 30,
			);
			applyCapturePreferences(next);
			void window.electronAPI.setRecordingPreferences(next);
		},
		[applyCapturePreferences],
	);

	const finalizeObsStop = useCallback(
		async (
			result: {
				success: boolean;
				outputPath?: string | null;
				linkedWebcamPath?: string | null;
				webcamTimeOffsetMs?: number | null;
				recordingStartedAtMs?: number | null;
				error?: string;
			},
			hudWebcamPath: string | null,
		) => {
			if (!result?.success) {
				toast.error(t("recording.obsStartFailed"), {
					description:
						typeof result?.error === "string" && result.error.length > 0
							? result.error
							: "OBS 停止失败，请检查 WebSocket 连接。",
					duration: 8000,
				});
				window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
				return;
			}
			setObsRecordingActive(false);
			void window.electronAPI.setRecordingState(false);
			if (!result.outputPath) {
				toast.message("OBS 已停止", {
					description: "未自动找到 mp4 路径，可在编辑器中手动打开成片。",
					duration: 8000,
				});
				await window.electronAPI.switchToEditor();
				return;
			}
			let linkedWebcamPath =
				typeof result.linkedWebcamPath === "string" ? result.linkedWebcamPath : null;
			if (!linkedWebcamPath && hudWebcamPath) {
				const link = await window.electronAPI.linkWebcamRecording({
					webcamPath: hudWebcamPath,
					videoPath: result.outputPath,
				});
				if (link?.success && link.webcamPath) {
					linkedWebcamPath = link.webcamPath;
				}
			}
			if (!linkedWebcamPath) {
				const companionLink =
					await window.electronAPI.linkCompanionCameraRecording?.(result.outputPath);
				if (companionLink?.success && companionLink.webcamPath) {
					linkedWebcamPath = companionLink.webcamPath;
				}
			}
			const setVideoResult = await window.electronAPI.setCurrentVideoPath(result.outputPath);
			if (!linkedWebcamPath && setVideoResult?.webcamPath) {
				linkedWebcamPath = setVideoResult.webcamPath;
			}
			const timeOffsetMs =
				typeof result.webcamTimeOffsetMs === "number"
					? result.webcamTimeOffsetMs
					: undefined;
			await window.electronAPI.setCurrentRecordingSession?.({
				videoPath: result.outputPath,
				webcamPath: linkedWebcamPath,
				timeOffsetMs: timeOffsetMs ?? 0,
			});
			if (!linkedWebcamPath) {
				const notBeforeMs =
					typeof result.recordingStartedAtMs === "number"
						? result.recordingStartedAtMs
						: Date.now() - 5 * 60_000;
				void window.electronAPI.scheduleDeferredWebcamLink?.({
					videoPath: result.outputPath,
					notBeforeMs,
				});
				toast.message(t("recording.webcamDeferredLinkWaiting"), { duration: 10_000 });
			}
			await window.electronAPI.switchToEditor();
		},
		[t],
	);

	const stopObsFlow = useCallback(async () => {
		if (obsStopping) {
			return;
		}
		setObsStopping(true);
		window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
		try {
			const result = await window.electronAPI.stopObsRecording();
			const hudWebcamPath = await Promise.race([
				stopWebcamRecorder(),
				new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 600)),
			]);
			await finalizeObsStop(result, hudWebcamPath);
		} catch (error) {
			console.error("OBS stop failed:", error);
			toast.error(t("recording.obsStartFailed"), {
				description: error instanceof Error ? error.message : String(error),
				duration: 8000,
			});
		} finally {
			setObsStopping(false);
		}
	}, [obsStopping, stopWebcamRecorder, finalizeObsStop, t]);

	/** Stop button / tray: prefer live OBS status over React state (state can desync). */
	const handleStopClick = useCallback(async () => {
		if (obsStopping) {
			return;
		}
		window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
		let obsActive = obsRecordingActive;
		if (!obsActive) {
			try {
				const probe = await window.electronAPI.getObsRecordStatus();
				obsActive = Boolean(probe?.success && probe.recording);
			} catch {
				obsActive = recordingBackend === "obs";
			}
		}
		if (obsActive || obsRecordingActive) {
			setObsRecordingActive(true);
			await stopObsFlow();
			return;
		}
		if (recording) {
			toggleRecording();
		}
	}, [obsRecordingActive, obsStopping, recording, stopObsFlow, toggleRecording]);

	const toggleObsRecording = useCallback(async () => {
		if (obsRecordingActive) {
			await stopObsFlow();
			return;
		}

		if (webcamEnabled) {
			await prepareWebcamRecorder();
			beginWebcamCapture();
		}

		const result = await window.electronAPI.startObsRecording({
			password: obsWebSocketPassword,
		});
		if (!result?.success) {
			await stopWebcamRecorder();
			const detail =
				typeof result?.error === "string" && result.error.length > 0
					? result.error
					: t("recording.obsStartFailed");
			toast.error(t("recording.obsStartFailed"), { description: detail, duration: 8000 });
			return;
		}
		setRecordingBackend("obs");
		setObsRecordingActive(true);
	}, [
		obsRecordingActive,
		stopObsFlow,
		webcamEnabled,
		prepareWebcamRecorder,
		beginWebcamCapture,
		stopWebcamRecorder,
		obsWebSocketPassword,
		t,
	]);

	const { elapsed, formatTime } = useRecordingTimer(recording, paused);
	const { elapsed: obsElapsed, formatTime: formatObsTime } = useRecordingTimer(
		obsRecordingActive,
		false,
	);
	const obsAudioMode = recordingBackend === "obs" || obsRecordingActive;
	const hudContentRef = useRef<HTMLDivElement>(null);
	const hudBarRef = useRef<HTMLDivElement>(null);

	const {
		selectedSource,
		hasSelectedSource,
		projectLibraryEntries,
		projectDraftEntries,
		handleSourceSelect,
		openVideoFile,
		openProjectFromLibrary,
		openDraftVideo,
		discardProjectDraft,
		syncSelectedSource,
		refreshProjectsAndDrafts,
	} = useLaunchWindowActions();

	useEffect(() => {
		void refreshProjectsAndDrafts();
	}, [refreshProjectsAndDrafts]);

	const showWebcamControls = webcamEnabled && !recording;
	const recordingSessionActive = recording || obsRecordingActive;
	const showWebcamPopoverPreview = showWebcamControls && !recordingSessionActive;
	const { devices, selectedDeviceId, setSelectedDeviceId } = useMicrophoneDevices(
		microphoneEnabled || openId === "mic",
		microphoneDeviceId,
	);
	const {
		devices: videoDevices,
		selectedDeviceId: selectedVideoDeviceId,
		setSelectedDeviceId: setSelectedVideoDeviceId,
	} = useVideoDevices(webcamEnabled || openId === "webcam");

	const {
		hudOverlayMousePassthroughSupported,
		hudOverlayCompactWindow,
		platform,
		appVersion,
		hideHudFromCapture,
		chooseRecordingsDirectory,
		toggleHudCaptureProtection,
	} = useLaunchWindowSystemState(preparePermissions);

	const hudCaptureProtectionSupported = supportsHudCaptureProtection(platform ?? "");

	useEffect(() => {
		if (!selectedDeviceId) {
			return;
		}

		setMicrophoneDeviceId(selectedDeviceId === "default" ? undefined : selectedDeviceId);
	}, [selectedDeviceId, setMicrophoneDeviceId]);

	useEffect(() => {
		if (selectedVideoDeviceId && selectedVideoDeviceId !== "default") {
			setWebcamDeviceId(selectedVideoDeviceId);
		}
	}, [selectedVideoDeviceId, setWebcamDeviceId]);

	const {
		showFloatingWebcamPreview,
		setShowFloatingWebcamPreview,
		showRecordingWebcamPreview,
		webcamPreviewOffset,
		recordingWebcamPreviewContainerRef,
		isWebcamPreviewDraggingRef,
		webcamPreviewDragStartRef,
		handleWebcamPreviewPointerDown,
		handleWebcamPreviewPointerMove,
		handleWebcamPreviewPointerUp,
		setWebcamPreviewNode,
		setToolbarWebcamPreviewNode,
		hudBubbleV2Enabled,
		hudBubbleV2SettingsRef,
		hudBubbleV2SettingsRevision,
		bumpHudBubbleV2Settings,
		recordingHudBubbleSessionRef,
		floatingPreviewWanted,
	} = useWebcamPreviewOverlay({
		webcamEnabled,
		webcamDeviceId,
		showWebcamControls,
		webcamPopoverOpen: openId === "webcam",
		hudOverlayMousePassthroughSupported,
		recordingSessionActive: recording || obsRecordingActive,
		getWebcamRecordingStream,
		hostFloatingBubbleInHud: hudOverlayCompactWindow !== true,
	});

	useEffect(() => {
		window.electronAPI?.hudOverlaySetWebcamPreviewVisible?.(floatingPreviewWanted);
	}, [floatingPreviewWanted]);

	useEffect(() => {
		if (hudOverlayCompactWindow !== true) {
			window.electronAPI?.hudWebcamBubbleSync?.({
				active: false,
				recordingSessionActive: recording || obsRecordingActive,
			});
			return;
		}
		window.electronAPI?.hudWebcamBubbleSync?.({
			active: floatingPreviewWanted,
			webcamDeviceId,
			recordingSessionActive: recording || obsRecordingActive,
		});
	}, [
		hudOverlayCompactWindow,
		floatingPreviewWanted,
		webcamDeviceId,
		recording,
		obsRecordingActive,
	]);

	useEffect(() => {
		return () => {
			window.electronAPI?.hudOverlaySetWebcamPreviewVisible?.(false);
		};
	}, []);

	const {
		recordingHudOffset,
		hudBarTransformRef,
		isHudDraggingRef,
		handleHudBarPointerDown,
		handleHudBarPointerMove,
		handleHudBarPointerUp,
	} = useHudBarDrag({
		hudContentRef,
		hudBarRef,
		recordingWebcamPreviewContainerRef,
		dragMovesHudWindow:
			hudOverlayCompactWindow !== false &&
			platform !== "linux" &&
			hudOverlayMousePassthroughSupported !== false,
	});

	// Only lock passthrough while stopping/finalizing; during OBS record keep the
	// original hover-to-click HUD so the desktop stays usable under the same toolbar.
	const recordingHudLocked = recording || obsStopping || finalizing;

	const { handleHudMouseEnter, handleHudMouseLeave, beginInteractiveHudAction } =
		useLaunchHudInteractionState({
			openId,
			recordingHudLocked,
			isHudDraggingRef,
			isWebcamPreviewDraggingRef,
			webcamPreviewDragStartRef,
		});

	const toggleObsRecordingRef = useRef(toggleObsRecording);
	toggleObsRecordingRef.current = toggleObsRecording;
	const toggleRecordingRef = useRef(toggleRecording);
	toggleRecordingRef.current = toggleRecording;

	const handleStopClickRef = useRef(handleStopClick);
	handleStopClickRef.current = handleStopClick;

	useEffect(() => {
		const onCaptureStop = (event: globalThis.PointerEvent) => {
			if (event.button !== 0) {
				return;
			}
			const target = event.target;
			if (!(target instanceof Element) || !target.closest("[data-hud-stop-recording]")) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
			void handleStopClickRef.current();
		};
		window.addEventListener("pointerdown", onCaptureStop, true);
		return () => window.removeEventListener("pointerdown", onCaptureStop, true);
	}, []);

	useEffect(() => {
		const cleanup = window.electronAPI?.onStopRecordingFromTray?.(() => {
			if (obsRecordingActive) {
				return;
			}
			if (recording) {
				toggleRecordingRef.current();
			}
		});
		return () => cleanup?.();
	}, [obsRecordingActive, recording]);

	const finalizeObsStopRef = useRef(finalizeObsStop);
	finalizeObsStopRef.current = finalizeObsStop;

	useEffect(() => {
		const cleanup = window.electronAPI?.onObsStopCompleted?.((result) => {
			if (obsStopping) {
				return;
			}
			setObsStopping(true);
			window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
			void (async () => {
				let hudWebcamPath: string | null = null;
				try {
					hudWebcamPath = await Promise.race([
						stopWebcamRecorder(),
						new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 600)),
					]);
					await finalizeObsStopRef.current(result, hudWebcamPath);
				} catch (error) {
					console.error("HUD webcam stop after OBS:", error);
				} finally {
					setObsStopping(false);
				}
			})();
		});
		return () => cleanup?.();
	}, [obsStopping, stopWebcamRecorder, t]);

	useEffect(() => {
		let mounted = true;

		void window.electronAPI.getSelectedSource().then((source) => {
			if (mounted) syncSelectedSource(source);
		});

		const cleanup = window.electronAPI.onSelectedSourceChanged((source) => {
			if (mounted) syncSelectedSource(source);
		});

		return () => {
			mounted = false;
			cleanup?.();
		};
	}, [syncSelectedSource]);

	const hudStateTransition = {
		duration: 0.24,
		ease: [0.22, 1, 0.36, 1] as const,
	};

	const idleControls = (
		<>
			{platform !== "linux" && (
				<>
					<SourcePopover
						selectedSource={selectedSource}
						onSourceSelect={handleSourceSelect}
						onOpen={beginInteractiveHudAction}
						trigger={
							<Button
								variant="outline"
								size="lg"
								className={`${styles.electronNoDrag} group gap-2 px-3 min-w-0 max-w-[180px] rounded-[11px] font-medium text-[12px] shrink-0 border-[var(--launch-border)] bg-[var(--launch-surface)] text-[var(--launch-text)] hover:border-[var(--launch-border-strong)] hover:bg-[var(--launch-hover)] transition-[color,background-color,border-color] ${openId === "sources" ? "border-[var(--launch-border-strong)] bg-[var(--launch-hover)]" : ""}`}
								title={selectedSource}
								onPointerDown={() => beginInteractiveHudAction()}
							>
								<MonitorIcon size={16} className="shrink-0" />
								<div className="flex-1 min-w-0 overflow-hidden">
									<MarqueeText text={selectedSource} />
								</div>
								<CaretUpIcon
									size={10}
									className={`text-[#6b6b78] ml-0.5 shrink-0 transition-transform duration-200 ${
										openId === "sources" ? "" : "rotate-180"
									}`}
								/>
							</Button>
						}
					/>

					<Separator orientation="vertical" className="mx-[5px] h-6" />
				</>
			)}

			<HudLevelIconButton
				disabled={obsAudioMode || recording}
				levelEnabled={false}
				syntheticPulse={systemAudioEnabled && recording && !obsAudioMode}
				captureActive={systemAudioEnabled && recording && !obsAudioMode}
				active={systemAudioEnabled && !obsAudioMode}
				title={
					obsAudioMode
						? t("recording.obsAudioReadOnly")
						: systemAudioEnabled
							? t("recording.disableSystemAudio")
							: t("recording.enableSystemAudio")
				}
				onClick={() => {
					if (obsAudioMode || recording) {
						return;
					}
					setSystemAudioEnabled(!systemAudioEnabled);
				}}
				className={obsAudioMode ? styles.recordingAudioObsMuted : ""}
			>
				{systemAudioEnabled ? <SpeakerHighIcon size={18} /> : <SpeakerXIcon size={18} />}
			</HudLevelIconButton>

			<MicPopover
				disabled={recording}
				audioManagedByObs={obsAudioMode}
				systemAudioEnabled={systemAudioEnabled}
				onToggleSystemAudio={() => setSystemAudioEnabled(!systemAudioEnabled)}
				microphoneEnabled={microphoneEnabled}
				onDisableMicrophone={() => setMicrophoneEnabled(false)}
				microphoneNoiseReductionEnabled={microphoneNoiseReductionEnabled}
				microphoneNoiseReductionEnvLocked={microphoneNoiseReductionEnvLocked}
				onToggleMicrophoneNoiseReduction={() =>
					setMicrophoneNoiseReductionEnabled(!microphoneNoiseReductionEnabled)
				}
				devices={devices}
				microphoneDeviceId={microphoneDeviceId}
				selectedDeviceId={selectedDeviceId}
				onSelectDevice={(deviceId) => {
					setMicrophoneEnabled(true);
					setSelectedDeviceId(deviceId);
					setMicrophoneDeviceId(deviceId === "default" ? undefined : deviceId);
				}}
				trigger={
					<HudLevelIconButton
						levelEnabled={microphoneEnabled && !obsAudioMode}
						deviceId={microphoneDeviceId ?? selectedDeviceId}
						microphoneNoiseReductionEnabled={microphoneNoiseReductionEnabled}
						active={microphoneEnabled && !obsAudioMode}
						captureActive={recording && microphoneEnabled && !obsAudioMode}
						title={
							obsAudioMode
								? t("recording.obsMicHudTitle")
								: microphoneEnabled
									? t("recording.disableMicrophone")
									: t("recording.enableMicrophone")
						}
						className={obsAudioMode ? styles.recordingAudioObsMuted : ""}
					>
						{microphoneEnabled ? (
							<MicrophoneIcon size={18} />
						) : (
							<MicrophoneSlashIcon size={18} />
						)}
					</HudLevelIconButton>
				}
			/>

			<WebcamPopover
				disabled={recording}
				webcamEnabled={webcamEnabled}
				onDisableWebcam={() => setWebcamEnabled(false)}
				canToggleFloatingPreview={canToggleFloatingWebcamPreview(
					hudOverlayMousePassthroughSupported,
				)}
				showFloatingWebcamPreview={showFloatingWebcamPreview}
				onToggleFloatingPreview={() => setShowFloatingWebcamPreview((current) => !current)}
				showWebcamControls={showWebcamPopoverPreview}
				setWebcamPreviewNode={setWebcamPreviewNode}
				videoDevices={videoDevices}
				webcamDeviceId={webcamDeviceId}
				selectedVideoDeviceId={selectedVideoDeviceId}
				onSelectVideoDevice={(deviceId) => {
					setWebcamEnabled(true);
					setSelectedVideoDeviceId(deviceId);
					setWebcamDeviceId(deviceId);
				}}
				trigger={
					<WebcamToolbarTrigger
						webcamEnabled={webcamEnabled}
						showToolbarPip={showWebcamPopoverPreview}
						setToolbarWebcamPreviewNode={setToolbarWebcamPreviewNode}
					>
						<Button
							variant="ghost"
							size="icon"
							iconSize="lg"
							title={
								webcamEnabled
									? t("recording.disableWebcam")
									: t("recording.enableWebcam")
							}
							className={webcamEnabled ? styles.ibActive : ""}
						>
							{webcamEnabled ? (
								<VideoCameraIcon size={18} />
							) : (
								<VideoCameraSlashIcon size={18} />
							)}
						</Button>
					</WebcamToolbarTrigger>
				}
			/>

			<CountdownPopover
				countdownDelay={countdownDelay}
				onSelectDelay={setCountdownDelay}
				trigger={
					<Button
						variant="ghost"
						size="icon"
						iconSize="lg"
						title={t("recording.countdownDelay")}
						className={countdownDelay > 0 ? styles.ibActive : ""}
					>
						<TimerIcon size={18} />
					</Button>
				}
			/>

			<Separator orientation="vertical" className="mx-[5px] h-6" />

			<RecordingBackendControls
				backend={recordingBackend}
				onBackendChange={setRecordingBackend}
				captureSettings={
					<CaptureSettingsControls
						disabled={
							recording ||
							recordingBackend === "obs" ||
							obsRecordingActive ||
							obsStopping
						}
						resolutionPreset={captureResolutionPreset}
						captureFps={captureFps}
						onChange={handleCaptureSettingsChange}
					/>
				}
				countdownActive={countdownActive}
				canStartRecordly={hasSelectedSource || platform === "linux"}
				onStartRecordly={() => {
					void toggleRecording();
				}}
				onStartObs={() => {
					void toggleObsRecording();
				}}
				onNeedSource={() => {
					beginInteractiveHudAction();
					requestOpen("sources");
				}}
				obsRecording={obsRecordingActive}
				obsStopping={obsStopping}
				obsElapsed={obsElapsed}
				formatObsTime={formatObsTime}
				onStopObs={() => {
					void handleStopClick();
				}}
				recordlyRecording={recording}
				recordlyElapsed={elapsed}
				formatRecordlyTime={formatTime}
				onStopRecordly={() => {
					void handleStopClick();
				}}
			/>

			<Separator orientation="vertical" className="mx-[5px] h-6" />

			<div className="relative w-0 h-0">
				<ProjectPopover
					entries={projectLibraryEntries}
					draftEntries={projectDraftEntries}
					onOpenDraft={openDraftVideo}
					onDiscardDraft={discardProjectDraft}
					onOpenProject={openProjectFromLibrary}
					trigger={<div className="absolute inset-0 pointer-events-none opacity-0" />}
				/>
			</div>

			<MorePopover
				supportsHudCaptureProtection={hudCaptureProtectionSupported}
				hideHudFromCapture={hideHudFromCapture}
				onToggleHudCaptureProtection={() => {
					void toggleHudCaptureProtection();
				}}
				onChooseRecordingsDirectory={() => {
					void chooseRecordingsDirectory();
				}}
				onOpenVideoFile={() => {
					void openVideoFile();
				}}
				onOpenProjectBrowser={() => {
					void refreshProjectsAndDrafts().then(() => {
						requestOpen("projects");
					});
				}}
				showDevUpdatePreview={SHOW_DEV_UPDATE_PREVIEW}
				onPreviewUpdateUi={() => {
					if (openId) requestClose(openId);
					void window.electronAPI.previewUpdateToast().catch((error) => {
						console.warn("Failed to preview update toast:", error);
					});
				}}
				appVersion={appVersion}
				trigger={
					<Button variant="ghost" size="icon" iconSize="lg" title={t("recording.more")}>
						<DotsThreeVerticalIcon size={18} />
					</Button>
				}
			/>

			<Button
				variant="ghost"
				size="icon"
				iconSize="lg"
				onClick={() => window.electronAPI?.hudOverlayHide?.()}
				title={t("recording.hideHud")}
			>
				<MinusIcon size={16} />
			</Button>

			<Button
				variant="ghost"
				size="icon"
				iconSize="lg"
				onClick={() => window.electronAPI?.hudOverlayClose?.()}
				title={t("recording.closeApp")}
			>
				<XIcon size={16} />
			</Button>
		</>
	);

	const showBubbleInHudWindow =
		showRecordingWebcamPreview && hudOverlayCompactWindow !== true;
	const hudMode = "idle";
	const useNativeHudBarDrag =
		platform === "linux" || hudOverlayMousePassthroughSupported === false;
	const shouldAnimateHudLayout =
		!recording && !obsRecordingActive && !obsStopping && !showRecordingWebcamPreview;

	return (
		<HudInteractionContext.Provider
			value={{ onMouseEnter: handleHudMouseEnter, onMouseLeave: handleHudMouseLeave }}
		>
			<div
				className="relative w-full flex justify-center bg-transparent overflow-visible items-end pb-5 pointer-events-none"
				style={{ height: "100vh" }}
			>
				<div
					ref={hudContentRef}
					className={`${styles.hudChromeStack} flex items-center overflow-visible flex-col justify-end pointer-events-none`}
				>
					<div className="flex flex-col items-center pointer-events-none p-2">
						<div
							ref={hudBarTransformRef}
							style={{
								transform: `translate3d(${recordingHudOffset.x}px, ${recordingHudOffset.y}px, 0)`,
							}}
						>
							<motion.div
								ref={hudBarRef}
								layout={false}
								transition={hudStateTransition}
								style={{ borderRadius: 20 }}
								className={`${styles.bar} launch-theme mb-2 pointer-events-auto`}
								onMouseEnter={handleHudMouseEnter}
								onMouseLeave={handleHudMouseLeave}
							>
								<div
									// Linux compositors and non-passthrough Windows fallback windows
									// need native window dragging; the JS drag path only translates
									// content inside the HUD window.
									className={`flex items-center px-0.5 cursor-grab active:cursor-grabbing ${
										useNativeHudBarDrag ? styles.electronDrag : ""
									}`}
									onPointerDown={handleHudBarPointerDown}
									onPointerMove={handleHudBarPointerMove}
									onPointerUp={handleHudBarPointerUp}
									onPointerCancel={handleHudBarPointerUp}
								>
									<RxDragHandleDots2 size={14} className="text-[#6b6b78]" />
								</div>

								<div className={styles.barStateViewport}>
									<AnimatePresence initial={false} mode="wait">
										<motion.div
											key={hudMode}
											layout={shouldAnimateHudLayout}
											className={styles.barState}
											initial={{
												opacity: 0,
												y: 10,
												scale: 0.985,
												filter: "blur(8px)",
											}}
											animate={{
												opacity: 1,
												y: 0,
												scale: 1,
												filter: "blur(0px)",
											}}
											exit={{
												opacity: 0,
												y: -10,
												scale: 0.985,
												filter: "blur(6px)",
											}}
											transition={hudStateTransition}
										>
											{idleControls}
										</motion.div>
									</AnimatePresence>
								</div>
							</motion.div>
						</div>
					</div>
				</div>
				{showBubbleInHudWindow ? (
					<div
						ref={recordingWebcamPreviewContainerRef}
						className={`${styles.recordingWebcamPreview} ${styles.electronNoDrag} pointer-events-auto`}
						data-hud-interactive
						title={t("recording.webcam")}
						style={{
							transform: `translate(${webcamPreviewOffset.x}px, ${webcamPreviewOffset.y}px)`,
						}}
						onMouseEnter={handleHudMouseEnter}
						onMouseLeave={handleHudMouseLeave}
						onPointerDown={handleWebcamPreviewPointerDown}
						onPointerMove={handleWebcamPreviewPointerMove}
						onPointerUp={handleWebcamPreviewPointerUp}
						onPointerCancel={handleWebcamPreviewPointerUp}
					>
						<div className={styles.recordingWebcamPreviewMediaHost} data-bubble-media-host />
						{hudBubbleV2Enabled ? (
							<HudBubbleV2SettingsPanel
								anchorRef={recordingWebcamPreviewContainerRef}
								settingsRef={hudBubbleV2SettingsRef}
								revision={hudBubbleV2SettingsRevision}
								bumpSettings={bumpHudBubbleV2Settings}
								sessionRef={recordingHudBubbleSessionRef}
							/>
						) : null}
					</div>
				) : null}

			</div>
		</HudInteractionContext.Provider>
	);
}



