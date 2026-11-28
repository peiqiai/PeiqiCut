import { fixWebmDuration } from "@fix-webm-duration/fix";
import { type MutableRefObject, useEffect, useRef } from "react";
import type { HudBubbleCameraSession } from "@/lib/bubbleCamera/v2/hudBubbleCameraSession";
import { setHudBubbleCompositorCaptureFrameRequester } from "@/lib/bubbleCamera/v2/hudBubbleCameraSession";
import {
	getVideoExtensionForMimeType,
	isWebmMimeType,
	selectWebcamRecordingMimeType,
} from "@/hooks/recordingMimeType";

const WEBCAM_BITRATE = 16_000_000;
const WEBCAM_CAPTURE_FRAME_RATE = 30;
const WEBCAM_SUFFIX = "-webcam";
const RECORDING_FILE_PREFIX = "recording-";
const RECORDER_TIMESLICE_MS = 250;

type CompositedRecordingCommand =
	| { phase: "prepare" }
	| { phase: "begin" }
	| { phase: "stop"; sessionTimestamp?: number; durationMs?: number };

export function useHudWebcamBubbleCompositedRecording({
	recordingHudBubbleSessionRef,
}: {
	recordingHudBubbleSessionRef: MutableRefObject<HudBubbleCameraSession | null>;
}) {
	const recorderRef = useRef<MediaRecorder | null>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const chunksRef = useRef<Blob[]>([]);
	async function waitForCompositorCanvas(): Promise<HTMLCanvasElement | null> {
		for (let attempt = 0; attempt < 120; attempt += 1) {
			const canvas = recordingHudBubbleSessionRef.current?.canvas;
			if (canvas && canvas.width > 0 && canvas.height > 0) {
				return canvas;
			}
			await new Promise<void>((resolve) => {
				window.setTimeout(resolve, 50);
			});
		}
		return null;
	}

	const startCompositorRecorder = async () => {
		if (recorderRef.current) {
			return;
		}
		const canvas = await waitForCompositorCanvas();
		if (!canvas) {
			return;
		}
		const captureStream = canvas.captureStream(WEBCAM_CAPTURE_FRAME_RATE);
		const compositorTrack = captureStream.getVideoTracks()[0] as MediaStreamTrack & {
			requestFrame?: () => void;
		};
		if (typeof compositorTrack.requestFrame === "function") {
			setHudBubbleCompositorCaptureFrameRequester(() => {
				compositorTrack.requestFrame?.();
			});
		} else {
			setHudBubbleCompositorCaptureFrameRequester(null);
		}
		streamRef.current = captureStream;
		chunksRef.current = [];
		const mimeType = selectWebcamRecordingMimeType();
		const recorder = new MediaRecorder(captureStream, {
			videoBitsPerSecond: WEBCAM_BITRATE,
			...(mimeType ? { mimeType } : {}),
		});
		recorder.ondataavailable = (event) => {
			if (event.data && event.data.size > 0) {
				chunksRef.current.push(event.data);
			}
		};
		recorderRef.current = recorder;
		recorder.start(RECORDER_TIMESLICE_MS);
	};

	const stopCompositorRecorder = async (
		meta: Extract<CompositedRecordingCommand, { phase: "stop" }>,
	): Promise<string | null> => {
		const recorder = recorderRef.current;
		recorderRef.current = null;
		if (!recorder || recorder.state === "inactive") {
			setHudBubbleCompositorCaptureFrameRequester(null);
			streamRef.current?.getTracks().forEach((track) => track.stop());
			streamRef.current = null;
			chunksRef.current = [];
			return null;
		}

		return new Promise<string | null>((resolve) => {
			recorder.onstop = async () => {
				try {
					const webcamMimeType = recorder.mimeType || selectWebcamRecordingMimeType();
					if (chunksRef.current.length === 0) {
						resolve(null);
						return;
					}
					const sessionTimestamp = meta.sessionTimestamp ?? Date.now();
					const duration = Math.max(0, meta.durationMs ?? 0);
					const webcamFileName = `${RECORDING_FILE_PREFIX}${sessionTimestamp}${WEBCAM_SUFFIX}${getVideoExtensionForMimeType(webcamMimeType)}`;
					const webcamBlob = new Blob(
						chunksRef.current,
						webcamMimeType ? { type: webcamMimeType } : undefined,
					);
					chunksRef.current = [];
					const finalBlob = isWebmMimeType(webcamMimeType)
						? await fixWebmDuration(webcamBlob, duration)
						: webcamBlob;
					const arrayBuffer = await finalBlob.arrayBuffer();
					const result = await window.electronAPI.storeRecordedVideo(
						arrayBuffer,
						webcamFileName,
					);
					resolve(result.success ? (result.path ?? null) : null);
				} catch (error) {
					console.error("Failed to save composited webcam recording:", error);
					resolve(null);
				} finally {
					setHudBubbleCompositorCaptureFrameRequester(null);
					streamRef.current?.getTracks().forEach((track) => track.stop());
					streamRef.current = null;
				}
			};
			recorder.stop();
		});
	};

	useEffect(() => {
		const cleanup = window.electronAPI.onHudWebcamBubbleCompositedRecording?.(
			async (command) => {
				if (command.phase === "prepare") {
					const canvas = await waitForCompositorCanvas();
					window.electronAPI?.hudWebcamBubbleCompositedRecordingPhaseAck?.({
						ok: Boolean(canvas),
					});
					return;
				}
				if (command.phase === "begin") {
					const before = recorderRef.current;
					await startCompositorRecorder();
					window.electronAPI?.hudWebcamBubbleCompositedRecordingPhaseAck?.({
						ok: Boolean(recorderRef.current || before),
					});
					return;
				}
				if (command.phase === "stop") {
					const path = await stopCompositorRecorder({
						phase: "stop",
						sessionTimestamp: command.sessionTimestamp,
						durationMs: command.durationMs,
					});
					window.electronAPI?.hudWebcamBubbleCompositedRecordingResult?.(path);
				}
			},
		);
		return () => cleanup?.();
	}, [recordingHudBubbleSessionRef]);

}