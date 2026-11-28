import {
	type PointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { isBubbleCameraV2Enabled } from "@/lib/bubbleCamera";
import { createDefaultHudPipelineSettings } from "@/lib/bubbleCamera/v2/defaultPipelineSettings";
import {
	startHudBubbleCameraSession,
	stopHudBubbleCameraSession,
	type HudBubbleCameraSession,
} from "@/lib/bubbleCamera/v2/hudBubbleCameraSession";
import type { PipelineSettings } from "@/lib/bubbleCamera/v2/native/pipeline";
import { canShowFloatingWebcamPreview } from "../floatingWebcamPreview";
import styles from "../LaunchWindow.module.css";

const HUD_BUBBLE_CAMERA_V2 = isBubbleCameraV2Enabled();

const WEBCAM_PREVIEW_DRAG_THRESHOLD = 6;
const HUD_WEBCAM_BUBBLE_NATIVE_RESIZE_GUTTER_PX = 14;
const DEFAULT_WEBCAM_PREVIEW_OFFSET = { x: 0, y: 0 };

function isHudWebcamBubbleNativeResizeGutter(event: { clientX: number; clientY: number }): boolean {
	const gutter = HUD_WEBCAM_BUBBLE_NATIVE_RESIZE_GUTTER_PX;
	return (
		event.clientX < gutter ||
		event.clientY < gutter ||
		event.clientX > window.innerWidth - gutter ||
		event.clientY > window.innerHeight - gutter
	);
}

function isHudWebcamBubbleRendererWindow(): boolean {
	return new URLSearchParams(window.location.search).get("windowType") === "hud-webcam-bubble";
}

function setHudPreviewOverlayIgnoreMouse(ignore: boolean) {
	if (isHudWebcamBubbleRendererWindow()) {
		return;
	}
	window.electronAPI?.hudOverlaySetIgnoreMouse?.(ignore);
}

function resolveBubbleMediaHost(container: HTMLElement): HTMLElement {
	return container.querySelector<HTMLElement>("[data-bubble-media-host]") ?? container;
}

export function useWebcamPreviewOverlay({
	webcamEnabled,
	webcamDeviceId,
	showWebcamControls,
	webcamPopoverOpen,
	hudOverlayMousePassthroughSupported,
	recordingSessionActive,
	getWebcamRecordingStream,
	hostFloatingBubbleInHud = true,
}: {
	webcamEnabled: boolean;
	webcamDeviceId?: string;
	showWebcamControls: boolean;
	webcamPopoverOpen: boolean;
	hudOverlayMousePassthroughSupported: boolean | null;
	recordingSessionActive: boolean;
	getWebcamRecordingStream?: () => MediaStream | null;
	/** Compact HUD renders the bubble in a separate BrowserWindow instead. */
	hostFloatingBubbleInHud?: boolean;
}) {
	const [showFloatingWebcamPreview, setShowFloatingWebcamPreview] = useState(true);
	const [webcamPreviewOffset, setWebcamPreviewOffset] = useState(DEFAULT_WEBCAM_PREVIEW_OFFSET);
	const webcamPreviewOffsetRef = useRef(DEFAULT_WEBCAM_PREVIEW_OFFSET);
	const webcamPreviewRef = useRef<HTMLVideoElement | null>(null);
	const toolbarWebcamPreviewRef = useRef<HTMLVideoElement | null>(null);
	const recordingWebcamPreviewRef = useRef<HTMLVideoElement | null>(null);
	const recordingWebcamPreviewContainerRef = useRef<HTMLDivElement | null>(null);
	const previewStreamRef = useRef<MediaStream | null>(null);
	const previewDragMoveRafRef = useRef<number | null>(null);
	const previewDragPendingPointerRef = useRef<{ clientX: number; clientY: number } | null>(null);
	const webcamPreviewDragStartRef = useRef<{
		pointerId: number;
		startX: number;
		startY: number;
		originX: number;
		originY: number;
		windowOriginX?: number;
		windowOriginY?: number;
		initialLeft: number;
		initialTop: number;
		previewWidth: number;
		previewHeight: number;
		dragging: boolean;
	} | null>(null);
	const isWebcamPreviewDraggingRef = useRef(false);
	const floatingPreviewWanted =
		webcamEnabled &&
		canShowFloatingWebcamPreview(
			showFloatingWebcamPreview,
			hudOverlayMousePassthroughSupported,
		);
	const bubbleRendererWindow = isHudWebcamBubbleRendererWindow();
	const ownsPreviewMediaStream =
		bubbleRendererWindow || getWebcamRecordingStream === undefined;
	const showRecordingWebcamPreview = hostFloatingBubbleInHud && floatingPreviewWanted;
	const managesRecordingBubblePreview =
		showRecordingWebcamPreview || bubbleRendererWindow;
	const showToolbarWebcamPip =
		webcamEnabled &&
		!recordingSessionActive &&
		(showWebcamControls || webcamPopoverOpen);
	/** Compact HUD uses a separate BrowserWindow for the bubble — only that window opens the camera for the float. */
	const shouldStreamFloatingBubble =
		bubbleRendererWindow
			? floatingPreviewWanted
			: showRecordingWebcamPreview;
	const shouldStreamHudToolbarPreview =
		!bubbleRendererWindow &&
		hostFloatingBubbleInHud &&
		!recordingSessionActive &&
		((showWebcamControls && webcamPopoverOpen) || showToolbarWebcamPip);
	const shouldStreamCompactHudToolbarPreview =
		!bubbleRendererWindow &&
		!hostFloatingBubbleInHud &&
		!recordingSessionActive &&
		showToolbarWebcamPip;
	const shouldStreamWebcamPreview =
		webcamEnabled &&
		(shouldStreamFloatingBubble ||
			shouldStreamHudToolbarPreview ||
			shouldStreamCompactHudToolbarPreview);
	const getWebcamRecordingStreamRef = useRef(getWebcamRecordingStream);
	getWebcamRecordingStreamRef.current = getWebcamRecordingStream;
	const recordingSessionActiveRef = useRef(recordingSessionActive);
	recordingSessionActiveRef.current = recordingSessionActive;
	const recordingPreviewVideoOwnedRef = useRef(false);
	const recordingHudBubbleSessionRef = useRef<HudBubbleCameraSession | null>(null);
	const hudBubbleV2SettingsRef = useRef<PipelineSettings>(createDefaultHudPipelineSettings());
	const [hudBubbleV2SettingsRevision, setHudBubbleV2SettingsRevision] = useState(0);
	const bumpHudBubbleV2Settings = useCallback(() => {
		setHudBubbleV2SettingsRevision((value) => value + 1);
	}, []);

	const stopRecordingHudBubbleSession = useCallback(() => {
		stopHudBubbleCameraSession(recordingHudBubbleSessionRef.current);
		recordingHudBubbleSessionRef.current = null;
	}, []);

	const syncRecordingHudBubbleV2 = useCallback(() => {
		if (!HUD_BUBBLE_CAMERA_V2) {
			return;
		}
		const container = recordingWebcamPreviewContainerRef.current;
		const video = recordingWebcamPreviewRef.current;
		if (!container || !video?.srcObject) {
			return;
		}
		if (recordingHudBubbleSessionRef.current) {
			return;
		}
		if (video.videoWidth > 0 && video.readyState >= 2) {
			const settingsForSession = () => hudBubbleV2SettingsRef.current;
			const session = startHudBubbleCameraSession(container, video, settingsForSession);
			if (isHudWebcamBubbleRendererWindow()) {
				session.pipeline.setQuality("hd");
			}
			recordingHudBubbleSessionRef.current = session;
		}
	}, []);

	const ensureRecordingPreviewVideoElement = useCallback(() => {
		const container = recordingWebcamPreviewContainerRef.current;
		if (!container) {
			return null;
		}

		const mediaHost = resolveBubbleMediaHost(container);
		let video = recordingWebcamPreviewRef.current;
		if (!video || !mediaHost.contains(video)) {
			stopRecordingHudBubbleSession();
			video = document.createElement("video");
			video.className = styles.recordingWebcamPreviewVideo;
			video.muted = true;
			video.playsInline = true;
			if (HUD_BUBBLE_CAMERA_V2) {
				video.className = styles.recordingWebcamPreviewVideoSink;
			}
			const createdVideo = video;
			const bumpV2Session = () => {
				void createdVideo.play().catch(() => undefined);
				syncRecordingHudBubbleV2();
			};
			createdVideo.addEventListener("loadeddata", bumpV2Session);
			createdVideo.addEventListener("canplay", bumpV2Session);
			mediaHost.appendChild(video);
			recordingWebcamPreviewRef.current = video;
			recordingPreviewVideoOwnedRef.current = true;
		}

		return video;
	}, [stopRecordingHudBubbleSession, syncRecordingHudBubbleV2]);

	const syncRecordingPreviewVideo = useCallback(() => {
		const video = ensureRecordingPreviewVideoElement();
		const stream = getWebcamRecordingStreamRef.current?.() ?? previewStreamRef.current;
		if (!video || !stream) {
			return;
		}

		if (video.srcObject !== stream) {
			video.srcObject = stream;
		}
		if (video.paused || video.ended) {
			const playPromise = video.play();
			if (playPromise) {
				playPromise.catch(() => undefined);
			}
		}
		syncRecordingHudBubbleV2();
	}, [ensureRecordingPreviewVideoElement, syncRecordingHudBubbleV2]);

	const detachPreviewVideos = useCallback(
		({ pauseElements = true }: { pauseElements?: boolean } = {}) => {
			for (const videoElement of [
				webcamPreviewRef.current,
				toolbarWebcamPreviewRef.current,
				recordingWebcamPreviewRef.current,
			]) {
				if (!videoElement) {
					continue;
				}
				if (pauseElements) {
					videoElement.pause();
				}
				videoElement.srcObject = null;
			}
		},
		[],
	);

	useEffect(() => {
		if (showRecordingWebcamPreview) {
			webcamPreviewOffsetRef.current = DEFAULT_WEBCAM_PREVIEW_OFFSET;
			setWebcamPreviewOffset(DEFAULT_WEBCAM_PREVIEW_OFFSET);
			if (recordingWebcamPreviewContainerRef.current) {
				recordingWebcamPreviewContainerRef.current.style.transform = "translate(0px, 0px)";
			}
		}
	}, [showRecordingWebcamPreview]);

	useEffect(() => {
		if (!webcamEnabled) {
			webcamPreviewOffsetRef.current = DEFAULT_WEBCAM_PREVIEW_OFFSET;
			setWebcamPreviewOffset(DEFAULT_WEBCAM_PREVIEW_OFFSET);
			if (recordingWebcamPreviewContainerRef.current) {
				recordingWebcamPreviewContainerRef.current.style.transform = "translate(0px, 0px)";
			}
			webcamPreviewDragStartRef.current = null;
			isWebcamPreviewDraggingRef.current = false;
			setShowFloatingWebcamPreview(true);
		}
	}, [webcamEnabled]);

	const handleWebcamPreviewPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0) {
			return;
		}
		const previewRect = event.currentTarget.getBoundingClientRect();
		const dragMovesBrowserWindow = isHudWebcamBubbleRendererWindow();

		if (dragMovesBrowserWindow && isHudWebcamBubbleNativeResizeGutter(event)) {
			return;
		}

		if (!dragMovesBrowserWindow) {
			event.preventDefault();
			setHudPreviewOverlayIgnoreMouse(false);
		}
		const baseDrag = {
			pointerId: event.pointerId,
			startX: dragMovesBrowserWindow ? event.screenX : event.clientX,
			startY: dragMovesBrowserWindow ? event.screenY : event.clientY,
			originX: dragMovesBrowserWindow ? 0 : webcamPreviewOffsetRef.current.x,
			originY: dragMovesBrowserWindow ? 0 : webcamPreviewOffsetRef.current.y,
			initialLeft: previewRect.left,
			initialTop: previewRect.top,
			previewWidth: previewRect.width,
			previewHeight: previewRect.height,
			dragging: false,
		};
		webcamPreviewDragStartRef.current = baseDrag;
		if (dragMovesBrowserWindow) {
			void window.electronAPI?.hudWebcamBubbleGetBounds?.().then((bounds) => {
				const dragState = webcamPreviewDragStartRef.current;
				if (!dragState || dragState.pointerId !== event.pointerId || !bounds) {
					return;
				}
				dragState.windowOriginX = bounds.x;
				dragState.windowOriginY = bounds.y;
			});
		}
		if (!dragMovesBrowserWindow) {
			event.currentTarget.setPointerCapture(event.pointerId);
		}
	}, []);

	const handleWebcamPreviewPointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
		const dragState = webcamPreviewDragStartRef.current;
		if (!dragState || dragState.pointerId !== event.pointerId) {
			return;
		}

		const dragMovesBrowserWindow = isHudWebcamBubbleRendererWindow();
		const pointerX = dragMovesBrowserWindow ? event.screenX : event.clientX;
		const pointerY = dragMovesBrowserWindow ? event.screenY : event.clientY;
		const deltaX = pointerX - dragState.startX;
		const deltaY = pointerY - dragState.startY;

		if (!dragState.dragging && Math.hypot(deltaX, deltaY) < WEBCAM_PREVIEW_DRAG_THRESHOLD) {
			return;
		}

		if (!dragState.dragging) {
			dragState.dragging = true;
			isWebcamPreviewDraggingRef.current = true;
			if (dragMovesBrowserWindow) {
				event.preventDefault();
				event.currentTarget.setPointerCapture(event.pointerId);
			}
		}

		previewDragPendingPointerRef.current = dragMovesBrowserWindow
			? { clientX: event.screenX, clientY: event.screenY }
			: { clientX: event.clientX, clientY: event.clientY };
		if (previewDragMoveRafRef.current !== null) {
			return;
		}

		previewDragMoveRafRef.current = requestAnimationFrame(() => {
			previewDragMoveRafRef.current = null;
			const latestDragState = webcamPreviewDragStartRef.current;
			const pointer = previewDragPendingPointerRef.current;
			if (!latestDragState || !pointer) {
				return;
			}

			const latestDeltaX = pointer.clientX - latestDragState.startX;
			const latestDeltaY = pointer.clientY - latestDragState.startY;
			if (
				isHudWebcamBubbleRendererWindow() &&
				latestDragState.windowOriginX !== undefined &&
				latestDragState.windowOriginY !== undefined
			) {
				window.electronAPI?.hudWebcamBubbleSetBounds?.({
					x: latestDragState.windowOriginX + latestDeltaX,
					y: latestDragState.windowOriginY + latestDeltaY,
				});
				return;
			}
			const nextOffset = {
				x: latestDragState.originX + latestDeltaX,
				y: latestDragState.originY + latestDeltaY,
			};
			webcamPreviewOffsetRef.current = nextOffset;
			if (recordingWebcamPreviewContainerRef.current) {
				recordingWebcamPreviewContainerRef.current.style.transform = `translate(${nextOffset.x}px, ${nextOffset.y}px)`;
			}
		});
	}, []);

	const handleWebcamPreviewPointerUp = useCallback((event: PointerEvent<HTMLDivElement>) => {
		const dragState = webcamPreviewDragStartRef.current;
		if (!dragState || dragState.pointerId !== event.pointerId) {
			return;
		}
		if (previewDragMoveRafRef.current !== null) {
			cancelAnimationFrame(previewDragMoveRafRef.current);
			previewDragMoveRafRef.current = null;
		}
		previewDragPendingPointerRef.current = null;

		const wasDragging = dragState.dragging;
		webcamPreviewDragStartRef.current = null;
		isWebcamPreviewDraggingRef.current = false;
		setWebcamPreviewOffset({ ...webcamPreviewOffsetRef.current });
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId);
		}
		if (wasDragging) {
			setHudPreviewOverlayIgnoreMouse(true);
		}
	}, []);

	const ensurePreviewVideoPlaying = useCallback((videoElement: HTMLVideoElement | null) => {
		if (!videoElement || !videoElement.srcObject) {
			return;
		}
		if (!videoElement.paused && !videoElement.ended) {
			return;
		}
		const playPromise = videoElement.play();
		if (playPromise) {
			playPromise.catch(() => undefined);
		}
	}, []);

	const attachPreviewStreamToNode = useCallback(
		(videoElement: HTMLVideoElement | null) => {
			const previewStream = previewStreamRef.current;
			if (!videoElement || !previewStream) {
				return;
			}

			if (videoElement.srcObject !== previewStream) {
				videoElement.srcObject = previewStream;
			}
			ensurePreviewVideoPlaying(videoElement);
		},
		[ensurePreviewVideoPlaying],
	);

	const setWebcamPreviewNode = useCallback(
		(node: HTMLVideoElement | null) => {
			webcamPreviewRef.current = node;
			attachPreviewStreamToNode(node);
		},
		[attachPreviewStreamToNode],
	);

	const setRecordingWebcamPreviewNode = useCallback((_node: HTMLVideoElement | null) => {
		// Recording bubble uses an imperative <video> to survive toolbar-driven React remounts.
	}, []);

	const setToolbarWebcamPreviewNode = useCallback(
		(node: HTMLVideoElement | null) => {
			toolbarWebcamPreviewRef.current = node;
			attachPreviewStreamToNode(node);
		},
		[attachPreviewStreamToNode],
	);

	useEffect(() => {
		return () => {
			if (previewDragMoveRafRef.current !== null) {
				cancelAnimationFrame(previewDragMoveRafRef.current);
			}
			previewDragMoveRafRef.current = null;
			previewDragPendingPointerRef.current = null;
		};
	}, []);

	const attachPreviewToAllNodes = useCallback(() => {
		if (recordingSessionActiveRef.current) {
			syncRecordingPreviewVideo();
			return;
		}
		attachPreviewStreamToNode(webcamPreviewRef.current);
		attachPreviewStreamToNode(toolbarWebcamPreviewRef.current);
		if (managesRecordingBubblePreview) {
			syncRecordingPreviewVideo();
			return;
		}
		attachPreviewStreamToNode(recordingWebcamPreviewRef.current);
	}, [
		attachPreviewStreamToNode,
		managesRecordingBubblePreview,
		syncRecordingPreviewVideo,
	]);

	useLayoutEffect(() => {
		if (!managesRecordingBubblePreview) {
			return;
		}
		syncRecordingPreviewVideo();
	}, [managesRecordingBubblePreview, syncRecordingPreviewVideo]);

	useEffect(() => {
		if (managesRecordingBubblePreview) {
			return;
		}
		stopRecordingHudBubbleSession();
		const video = recordingWebcamPreviewRef.current;
		if (video && recordingPreviewVideoOwnedRef.current) {
			video.pause();
			video.srcObject = null;
			video.remove();
			recordingPreviewVideoOwnedRef.current = false;
		}
		recordingWebcamPreviewRef.current = null;
	}, [managesRecordingBubblePreview, stopRecordingHudBubbleSession]);

	useEffect(() => {
		if (!managesRecordingBubblePreview) {
			return;
		}

		let frame = 0;
		const keepPreviewAlive = () => {
			syncRecordingPreviewVideo();
			frame = requestAnimationFrame(keepPreviewAlive);
		};
		frame = requestAnimationFrame(keepPreviewAlive);
		return () => cancelAnimationFrame(frame);
	}, [managesRecordingBubblePreview, syncRecordingPreviewVideo]);

	// During recording, wire preview elements to the recorder stream once per session.
	// Do not tear down on unrelated HUD re-renders (toolbar, timers, popovers).
	useEffect(() => {
		if (!recordingSessionActive || !shouldStreamWebcamPreview) {
			return;
		}
		if (isHudWebcamBubbleRendererWindow()) {
			return;
		}

		let mounted = true;
		let waitForRecordingStream: number | null = null;

		const attachSharedRecordingStream = () => {
			const sharedStream = getWebcamRecordingStreamRef.current?.() ?? null;
			if (!sharedStream) {
				return false;
			}

			previewStreamRef.current = sharedStream;
			attachPreviewToAllNodes();
			return true;
		};

		if (!attachSharedRecordingStream()) {
			waitForRecordingStream = window.setInterval(() => {
				if (!mounted) {
					return;
				}
				if (attachSharedRecordingStream() && waitForRecordingStream !== null) {
					window.clearInterval(waitForRecordingStream);
					waitForRecordingStream = null;
				}
			}, 100);
		}

		return () => {
			mounted = false;
			if (waitForRecordingStream !== null) {
				window.clearInterval(waitForRecordingStream);
				waitForRecordingStream = null;
			}
		};
	}, [attachPreviewToAllNodes, recordingSessionActive, shouldStreamWebcamPreview]);

	// Tear down the recording preview only when the session ends.
	useEffect(() => {
		if (recordingSessionActive) {
			return;
		}
		detachPreviewVideos({ pauseElements: false });
		previewStreamRef.current = null;
	}, [detachPreviewVideos, recordingSessionActive]);

	// Owned preview stream (idle HUD bubble, or the detached bubble BrowserWindow).
	useEffect(() => {
		if (!shouldStreamWebcamPreview) {
			return;
		}
		if (recordingSessionActive && !ownsPreviewMediaStream) {
			return;
		}

		let mounted = true;
		let ownedPreviewStream: MediaStream | null = null;

		const startIdlePreview = async () => {
			const useV2BubbleResolution =
				isHudWebcamBubbleRendererWindow() && HUD_BUBBLE_CAMERA_V2;
			const videoConstraints = {
				width: { ideal: useV2BubbleResolution ? 1280 : 320 },
				height: { ideal: useV2BubbleResolution ? 720 : 320 },
				frameRate: { ideal: 24, max: 30 },
				...(webcamDeviceId ? { deviceId: { ideal: webcamDeviceId } } : {}),
			};

			const tryGetUserMedia = () =>
				navigator.mediaDevices.getUserMedia({
					video: videoConstraints,
					audio: false,
				});

			try {
				let previewStream: MediaStream;
				try {
					previewStream = await tryGetUserMedia();
				} catch (firstError) {
					if (!webcamDeviceId) {
						throw firstError;
					}
					previewStream = await navigator.mediaDevices.getUserMedia({
						video: {
							width: { ideal: useV2BubbleResolution ? 1280 : 320 },
							height: { ideal: useV2BubbleResolution ? 720 : 320 },
							frameRate: { ideal: 24, max: 30 },
						},
						audio: false,
					});
				}

				if (!mounted) {
					previewStream.getTracks().forEach((track) => track.stop());
					return;
				}

				ownedPreviewStream = previewStream;
				previewStreamRef.current = previewStream;
				attachPreviewToAllNodes();
			} catch (error) {
				console.warn("Failed to start live webcam preview:", error);
			}
		};

		void startIdlePreview();

		return () => {
			mounted = false;
			detachPreviewVideos();
			ownedPreviewStream?.getTracks().forEach((track) => track.stop());
			if (previewStreamRef.current === ownedPreviewStream) {
				previewStreamRef.current = null;
			}
			ownedPreviewStream = null;
		};
	}, [
		attachPreviewToAllNodes,
		detachPreviewVideos,
		ownsPreviewMediaStream,
		recordingSessionActive,
		shouldStreamWebcamPreview,
		webcamDeviceId,
	]);

	return {
		showFloatingWebcamPreview,
		setShowFloatingWebcamPreview,
		webcamPreviewOffset,
		recordingWebcamPreviewContainerRef,
		isWebcamPreviewDraggingRef,
		webcamPreviewDragStartRef,
		handleWebcamPreviewPointerDown,
		handleWebcamPreviewPointerMove,
		handleWebcamPreviewPointerUp,
		setWebcamPreviewNode,
		setRecordingWebcamPreviewNode,
		setToolbarWebcamPreviewNode,
		showRecordingWebcamPreview,
		floatingPreviewWanted,
		hudBubbleV2Enabled: HUD_BUBBLE_CAMERA_V2,
		hudBubbleV2SettingsRef,
		hudBubbleV2SettingsRevision,
		bumpHudBubbleV2Settings,
		recordingHudBubbleSessionRef,
	};
}
