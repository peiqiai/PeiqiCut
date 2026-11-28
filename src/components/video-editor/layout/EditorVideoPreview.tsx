import { type ComponentProps, type Dispatch, type RefObject, type SetStateAction, useEffect, useState } from "react";
import { resolveVideoUrl } from "../projectPersistence";
import type { AspectRatio } from "@/utils/aspectRatioUtils";
import type { useVideoEditorAudio } from "../audio/useVideoEditorAudio";
import type { useAppearanceState } from "../state/useAppearanceState";
import type { useTimelineState } from "../state/useTimelineState";
import type {
	CursorTelemetryPoint,
	SpeedRegion,
	WebcamLayoutRegion,
	ZoomRegion,
} from "../types";
import VideoPlayback, { type VideoPlaybackRef } from "../VideoPlayback";

/** Recover the on-disk path from a media URL (custom "video?path=" or file://). */
function extractLocalPathFromMediaUrl(url: string): string | null {
	try {
		const parsed = new URL(url, window.location.href);
		const queryPath = parsed.searchParams.get("path");
		if (queryPath) {
			return queryPath;
		}
		if (parsed.protocol === "file:") {
			const decoded = decodeURIComponent(parsed.pathname);
			return decoded.replace(/^\/([A-Za-z]:)/, "$1");
		}
	} catch {
		// fall through
	}
	return null;
}

type PlaybackProps = ComponentProps<typeof VideoPlayback>;
type Handlers = Pick<
	PlaybackProps,
	| "onSelectZoom"
	| "onZoomFocusChange"
	| "onEditAutoCaption"
	| "onSelectAnnotation"
	| "onAnnotationPositionChange"
	| "onAnnotationSizeChange"
>;

type Props = {
	videoPath: string | null;
	previewVersion: number;
	aspectRatio: AspectRatio;
	playbackRef: RefObject<VideoPlaybackRef>;
	currentTime: number;
	isPlaying: boolean;
	previewVolume: number;
	suspendRendering: boolean;
	appearance: ReturnType<typeof useAppearanceState>;
	timeline: ReturnType<typeof useTimelineState>;
	audio: ReturnType<typeof useVideoEditorAudio>;
	effectiveZoomRegions: ZoomRegion[];
	effectiveWebcamLayoutRegions: WebcamLayoutRegion[];
	effectiveSpeedRegions: SpeedRegion[];
	effectiveCursorTelemetry: CursorTelemetryPoint[];
	effectiveShowCursor: boolean;
	setDuration: Dispatch<SetStateAction<number>>;
	setIsPreviewReady: Dispatch<SetStateAction<boolean>>;
	setCurrentTime: Dispatch<SetStateAction<number>>;
	setIsPlaying: Dispatch<SetStateAction<boolean>>;
	setError: Dispatch<SetStateAction<string | null>>;
	handlers: Handlers;
};

export function EditorVideoPreview({
	videoPath,
	previewVersion,
	aspectRatio,
	playbackRef,
	currentTime,
	isPlaying,
	previewVolume,
	suspendRendering,
	appearance,
	timeline,
	audio,
	effectiveZoomRegions,
	effectiveWebcamLayoutRegions,
	effectiveSpeedRegions,
	effectiveCursorTelemetry,
	effectiveShowCursor,
	setDuration,
	setIsPreviewReady,
	setCurrentTime,
	setIsPlaying,
	setError,
	handlers,
}: Props) {
	// Editing uses a 1080p proxy when the source is larger; the export pipeline
	// keeps reading the original file, so output quality is unchanged.
	const [previewVideoPath, setPreviewVideoPath] = useState<string | null>(videoPath);

	useEffect(() => {
		let cancelled = false;
		setPreviewVideoPath(videoPath);
		if (!videoPath) {
			return;
		}
		void (async () => {
			try {
				const localPath = extractLocalPathFromMediaUrl(videoPath);
				if (!localPath) {
					return;
				}
				const result = await window.electronAPI.ensurePreviewProxy(localPath);
				if (cancelled || !result?.success || !result.proxyPath) {
					return;
				}
				const proxyUrl = await resolveVideoUrl(result.proxyPath);
				// Only swap when the media server served it; a file:// fallback can be
				// blocked across drives and would surface as a network error.
				if (!cancelled && proxyUrl.startsWith("http")) {
					setPreviewVideoPath(proxyUrl);
				}
			} catch (error) {
				console.warn("[preview] proxy unavailable, using original:", error);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [videoPath]);

	return (
		<VideoPlayback
			key={`${previewVideoPath || "no-video"}:${previewVersion}:inline`}
			aspectRatio={aspectRatio}
			ref={playbackRef}
			videoPath={previewVideoPath || ""}
			onDurationChange={setDuration}
			onPreviewReadyChange={setIsPreviewReady}
			onTimeUpdate={setCurrentTime}
			currentTime={currentTime}
			onPlayStateChange={setIsPlaying}
			onError={setError}
			wallpaper={appearance.wallpaper}
			zoomRegions={effectiveZoomRegions}
			webcamLayoutRegions={effectiveWebcamLayoutRegions}
			selectedZoomId={timeline.selectedZoomId}
			isPlaying={isPlaying}
			showShadow={appearance.shadowIntensity > 0}
			shadowIntensity={appearance.shadowIntensity}
			backgroundBlur={appearance.backgroundBlur}
			connectZooms={appearance.connectZooms}
			zoomInDurationMs={appearance.zoomInDurationMs}
			zoomInOverlapMs={appearance.zoomInOverlapMs}
			zoomOutDurationMs={appearance.zoomOutDurationMs}
			connectedZoomGapMs={appearance.connectedZoomGapMs}
			connectedZoomDurationMs={appearance.connectedZoomDurationMs}
			zoomInEasing={appearance.zoomInEasing}
			zoomOutEasing={appearance.zoomOutEasing}
			connectedZoomEasing={appearance.connectedZoomEasing}
			borderRadius={appearance.borderRadius}
			padding={appearance.padding}
			cropRegion={appearance.cropRegion}
			webcam={appearance.webcam}
			webcamVideoPath={
				appearance.webcam.sourcePath ? appearance.resolvedWebcamVideoUrl : null
			}
			trimRegions={timeline.trimRegions}
			clipRegions={timeline.clipRegions}
			clipTransitions={timeline.clipTransitions}
			speedRegions={effectiveSpeedRegions}
			annotationRegions={timeline.annotationRegions}
			autoCaptions={timeline.autoCaptions}
			autoCaptionSettings={timeline.autoCaptionSettings}
			selectedAnnotationId={timeline.selectedAnnotationId}
			cursorTelemetry={effectiveCursorTelemetry}
			showCursor={effectiveShowCursor}
			cursorStyle={appearance.cursorStyle}
			cursorSize={appearance.cursorSize}
			cursorSmoothing={appearance.cursorSmoothing}
			cursorSpringStiffnessMultiplier={appearance.cursorSpringStiffnessMultiplier}
			cursorSpringDampingMultiplier={appearance.cursorSpringDampingMultiplier}
			cursorSpringMassMultiplier={appearance.cursorSpringMassMultiplier}
			cameraSpringStiffnessMultiplier={appearance.cameraSpringStiffnessMultiplier}
			cameraSpringDampingMultiplier={appearance.cameraSpringDampingMultiplier}
			cameraSpringMassMultiplier={appearance.cameraSpringMassMultiplier}
			zoomSmoothness={appearance.zoomSmoothness}
			zoomClassicMode={appearance.zoomClassicMode}
			zoomMotionBlur={appearance.zoomMotionBlur}
			zoomMotionBlurTuning={appearance.zoomMotionBlurTuning}
			cursorMotionBlur={appearance.cursorMotionBlur}
			cursorClickEffect={appearance.cursorClickEffect}
			cursorClickEffectColor={appearance.cursorClickEffectColor}
			cursorClickEffectScale={appearance.cursorClickEffectScale}
			cursorClickEffectOpacity={appearance.cursorClickEffectOpacity}
			cursorClickEffectDurationMs={appearance.cursorClickEffectDurationMs}
			cursorClickBounce={appearance.cursorClickBounce}
			cursorClickBounceDuration={appearance.cursorClickBounceDuration}
			cursorSway={appearance.cursorSway}
			volume={
				audio.shouldMutePreviewVideo || audio.isCurrentClipMuted
					? 0
					: Math.max(
							0,
							Math.min(1, previewVolume * audio.embeddedSourcePreviewGain),
						)
			}
			suspendRendering={suspendRendering}
			{...handlers}
		/>
	);
}


