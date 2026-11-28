/**
 * Bubble camera v1.0 — thin re-export surface.
 * Source files stay in their original paths; do not move or fork v1 logic here.
 */
export {
	buildWebcamBeautyFilter,
	drawWebcamWithBackdropBlur,
	drawWebcamWithPersonMask,
	hasWebcamBeauty,
	type WebcamBeautySettings,
	DEFAULT_WEBCAM_BEAUTY_SMOOTHING,
	DEFAULT_WEBCAM_BEAUTY_BRIGHTNESS,
	DEFAULT_WEBCAM_BEAUTY_SATURATION,
	DEFAULT_WEBCAM_BACKDROP_BLUR,
} from "@/components/video-editor/webcamBeauty";

export {
	buildChromaKeyMask,
	drawKeyerBackgroundImage,
	drawKeyerBackgroundVideo,
	drawWebcamWithAlphaMask,
	getKeyerBackgroundVideo,
	loadKeyerBackgroundImage,
	playKeyerBackgroundVideo,
} from "@/components/video-editor/chromaKey";

export {
	buildPersonMaskCanvas,
	getSelfieSegmenter,
	disposeSelfieSegmenter,
	getSegmentationStatus,
} from "@/lib/segmentation/selfieSegmenter";