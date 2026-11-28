export interface WebcamBeautySettings {
	/** 0 = off, 1 = strongest skin smoothing. */
	beautySmoothing?: number;
	/** 1 = unchanged. */
	beautyBrightness?: number;
	/** 1 = unchanged. */
	beautySaturation?: number;
	/** 0 = off, 1 = strongest background blur inside the bubble. */
	backdropBlur?: number;
}

export const DEFAULT_WEBCAM_BEAUTY_SMOOTHING = 0;
export const DEFAULT_WEBCAM_BEAUTY_BRIGHTNESS = 1;
export const DEFAULT_WEBCAM_BEAUTY_SATURATION = 1;
export const DEFAULT_WEBCAM_BACKDROP_BLUR = 0;

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

/**
 * Canvas filter string for the webcam layer.
 *
 * Smoothing is a small gaussian blur plus a touch of contrast: blurring alone
 * washes the image out, and the contrast step keeps the eyes/edges readable so it
 * reads as "soft skin" rather than "out of focus".
 */
export function buildWebcamBeautyFilter(settings: WebcamBeautySettings): string {
	const parts: string[] = [];

	const smoothing = clamp(settings.beautySmoothing ?? 0, 0, 1);
	if (smoothing > 0.001) {
		parts.push(`blur(${(smoothing * 1.6).toFixed(2)}px)`);
		parts.push(`contrast(${(1 + smoothing * 0.08).toFixed(3)})`);
	}

	const brightness = clamp(settings.beautyBrightness ?? 1, 0.5, 1.8);
	if (Math.abs(brightness - 1) > 0.001) {
		parts.push(`brightness(${brightness.toFixed(3)})`);
	}

	const saturation = clamp(settings.beautySaturation ?? 1, 0, 2);
	if (Math.abs(saturation - 1) > 0.001) {
		parts.push(`saturate(${saturation.toFixed(3)})`);
	}

	return parts.join(" ");
}

export function hasWebcamBeauty(settings: WebcamBeautySettings) {
	return buildWebcamBeautyFilter(settings).length > 0;
}

let scratchCanvas: HTMLCanvasElement | null = null;

/**
 * Draw the webcam frame with a "portrait" backdrop blur: the whole frame is
 * blurred and a sharp elliptical centre is composited back on top with a soft
 * falloff. There is no face segmentation here — it is a cheap stand-in that
 * reads well for a small bubble.
 */
export function drawWebcamWithBackdropBlur(
	ctx: CanvasRenderingContext2D,
	source: CanvasImageSource,
	src: { sx: number; sy: number; sw: number; sh: number },
	dst: { dx: number; dy: number; dw: number; dh: number },
	strength: number,
) {
	const amount = clamp(strength, 0, 1);
	if (amount <= 0.001) {
		ctx.drawImage(source, src.sx, src.sy, src.sw, src.sh, dst.dx, dst.dy, dst.dw, dst.dh);
		return;
	}

	const previousFilter = ctx.filter;

	// 1. Blurred backdrop fills the bubble.
	ctx.filter = `${previousFilter && previousFilter !== "none" ? `${previousFilter} ` : ""}blur(${(amount * 16).toFixed(1)}px)`;
	ctx.drawImage(source, src.sx, src.sy, src.sw, src.sh, dst.dx, dst.dy, dst.dw, dst.dh);
	ctx.filter = previousFilter;

	// 2. Sharp centre, masked by a radial gradient.
	const width = Math.max(1, Math.round(dst.dw));
	const height = Math.max(1, Math.round(dst.dh));
	if (!scratchCanvas) {
		scratchCanvas = document.createElement("canvas");
	}
	if (scratchCanvas.width !== width || scratchCanvas.height !== height) {
		scratchCanvas.width = width;
		scratchCanvas.height = height;
	}
	const scratchCtx = scratchCanvas.getContext("2d");
	if (!scratchCtx) {
		return;
	}

	scratchCtx.clearRect(0, 0, width, height);
	scratchCtx.filter = previousFilter;
	scratchCtx.drawImage(source, src.sx, src.sy, src.sw, src.sh, 0, 0, width, height);
	scratchCtx.filter = "none";

	const centerX = width / 2;
	const centerY = height / 2;
	// Shrinks the sharp area as the blur increases.
	const outerRadius = (Math.max(width, height) / 2) * (0.72 - amount * 0.22);
	const innerRadius = outerRadius * 0.45;
	const gradient = scratchCtx.createRadialGradient(
		centerX,
		centerY,
		Math.max(1, innerRadius),
		centerX,
		centerY,
		Math.max(2, outerRadius),
	);
	gradient.addColorStop(0, "rgba(0,0,0,1)");
	gradient.addColorStop(1, "rgba(0,0,0,0)");

	scratchCtx.globalCompositeOperation = "destination-in";
	scratchCtx.fillStyle = gradient;
	scratchCtx.fillRect(0, 0, width, height);
	scratchCtx.globalCompositeOperation = "source-over";

	ctx.drawImage(scratchCanvas, dst.dx, dst.dy, dst.dw, dst.dh);
}

let personLayerCanvas: HTMLCanvasElement | null = null;

/**
 * Portrait blur driven by a real segmentation mask: the frame is blurred, then the
 * sharp person is composited back on top through the mask. Falls back to the radial
 * approximation when no mask is available yet.
 */
export function drawWebcamWithPersonMask(
	ctx: CanvasRenderingContext2D,
	source: CanvasImageSource,
	src: { sx: number; sy: number; sw: number; sh: number },
	dst: { dx: number; dy: number; dw: number; dh: number },
	strength: number,
	maskCanvas: HTMLCanvasElement,
) {
	const amount = clamp(strength, 0, 1);
	if (amount <= 0.001) {
		ctx.drawImage(source, src.sx, src.sy, src.sw, src.sh, dst.dx, dst.dy, dst.dw, dst.dh);
		return;
	}

	const previousFilter = ctx.filter;
	ctx.filter = `${previousFilter && previousFilter !== "none" ? `${previousFilter} ` : ""}blur(${(amount * 16).toFixed(1)}px)`;
	ctx.drawImage(source, src.sx, src.sy, src.sw, src.sh, dst.dx, dst.dy, dst.dw, dst.dh);
	ctx.filter = previousFilter;

	const width = Math.max(1, Math.round(dst.dw));
	const height = Math.max(1, Math.round(dst.dh));
	if (!personLayerCanvas) {
		personLayerCanvas = document.createElement("canvas");
	}
	if (personLayerCanvas.width !== width || personLayerCanvas.height !== height) {
		personLayerCanvas.width = width;
		personLayerCanvas.height = height;
	}
	const layerCtx = personLayerCanvas.getContext("2d");
	if (!layerCtx) {
		return;
	}

	layerCtx.clearRect(0, 0, width, height);
	layerCtx.filter = previousFilter;
	layerCtx.drawImage(source, src.sx, src.sy, src.sw, src.sh, 0, 0, width, height);
	layerCtx.filter = "none";
	layerCtx.globalCompositeOperation = "destination-in";
	// Feather the mask edge; a hard cut reads as "cut out and pasted".
	layerCtx.filter = `blur(${Math.max(1, Math.round(Math.min(width, height) * 0.012))}px)`;
	layerCtx.drawImage(maskCanvas, 0, 0, width, height);
	layerCtx.filter = "none";
	layerCtx.globalCompositeOperation = "source-over";

	ctx.drawImage(personLayerCanvas, dst.dx, dst.dy, dst.dw, dst.dh);
}

