/**
 * Chroma key for the webcam bubble.
 *
 * Green-screen matting beats AI segmentation on hair detail as long as the screen is
 * lit evenly: the alpha comes from the colour distance in YCbCr (which is far more
 * tolerant of brightness falloff than RGB), then green spill is pulled out of the
 * semi-transparent edge.
 */

export type ChromaKeySettings = {
	/** 0 = keep everything, 1 = only pixels far from the key colour survive. */
	similarity?: number;
	/** Softness of the falloff. */
	smoothness?: number;
	/** How aggressively green is removed from the edge pixels. */
	spill?: number;
	/** Key colour, hex. Defaults to pure green. */
	color?: string;
};

export const DEFAULT_CHROMA_SIMILARITY = 0.4;
export const DEFAULT_CHROMA_SMOOTHNESS = 0.1;
export const DEFAULT_CHROMA_SPILL = 0.5;
export const DEFAULT_CHROMA_COLOR = "#00ff00";

/** Mask resolution cap: the alpha map is upscaled to the bubble size. */
const MASK_MAX_EDGE = 512;

let workCanvas: HTMLCanvasElement | null = null;
let maskCanvas: HTMLCanvasElement | null = null;

function parseHexColor(hex: string) {
	const value = hex.replace("#", "");
	const full =
		value.length === 3
			? value
					.split("")
					.map((c) => c + c)
					.join("")
			: value;
	const int = Number.parseInt(full, 16);
	if (!Number.isFinite(int)) {
		return { r: 0, g: 255, b: 0 };
	}
	return {
		r: (int >> 16) & 255,
		g: (int >> 8) & 255,
		b: int & 255,
	};
}

function rgbToCbCr(r: number, g: number, b: number) {
	const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
	const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
	return { cb, cr };
}

function smoothstep(edge0: number, edge1: number, x: number) {
	if (edge1 <= edge0) {
		return x >= edge1 ? 1 : 0;
	}
	const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
}

/**
 * Build an alpha mask (white = keep) for the given frame using the key colour.
 */
export function buildChromaKeyMask(
	source: CanvasImageSource,
	sourceWidth: number,
	sourceHeight: number,
	settings: ChromaKeySettings,
): HTMLCanvasElement | null {
	if (sourceWidth <= 0 || sourceHeight <= 0) {
		return null;
	}

	const scale = Math.min(1, MASK_MAX_EDGE / Math.max(sourceWidth, sourceHeight));
	const width = Math.max(1, Math.round(sourceWidth * scale));
	const height = Math.max(1, Math.round(sourceHeight * scale));

	if (!workCanvas) {
		workCanvas = document.createElement("canvas");
	}
	if (workCanvas.width !== width || workCanvas.height !== height) {
		workCanvas.width = width;
		workCanvas.height = height;
	}
	const workCtx = workCanvas.getContext("2d", { willReadFrequently: true });
	if (!workCtx) {
		return null;
	}
	workCtx.clearRect(0, 0, width, height);
	workCtx.drawImage(source, 0, 0, sourceWidth, sourceHeight, 0, 0, width, height);

	if (!maskCanvas) {
		maskCanvas = document.createElement("canvas");
	}
	if (maskCanvas.width !== width || maskCanvas.height !== height) {
		maskCanvas.width = width;
		maskCanvas.height = height;
	}
	const maskCtx = maskCanvas.getContext("2d");
	if (!maskCtx) {
		return null;
	}

	let pixels: Uint8ClampedArray;
	try {
		pixels = workCtx.getImageData(0, 0, width, height).data;
	} catch {
		// Tainted canvas: nothing we can do.
		return null;
	}

	const key = parseHexColor(settings.color ?? DEFAULT_CHROMA_COLOR);
	const keyCbCr = rgbToCbCr(key.r, key.g, key.b);
	const similarity = Math.min(1, Math.max(0, settings.similarity ?? DEFAULT_CHROMA_SIMILARITY));
	const smoothness = Math.min(1, Math.max(0.001, settings.smoothness ?? DEFAULT_CHROMA_SMOOTHNESS));

	// Chroma distance range is roughly 0..255; map the 0..1 controls onto it.
	const inner = similarity * 120;
	const outer = inner + smoothness * 120;

	const imageData = maskCtx.createImageData(width, height);
	const out = imageData.data;
	for (let i = 0; i < pixels.length; i += 4) {
		const { cb, cr } = rgbToCbCr(pixels[i], pixels[i + 1], pixels[i + 2]);
		const distance = Math.hypot(cb - keyCbCr.cb, cr - keyCbCr.cr);
		const alpha = smoothstep(inner, outer, distance) * 255;
		out[i] = 255;
		out[i + 1] = 255;
		out[i + 2] = 255;
		out[i + 3] = alpha;
	}
	maskCtx.putImageData(imageData, 0, 0);
	return maskCanvas;
}

let layerCanvas: HTMLCanvasElement | null = null;

/**
 * Composite only the kept pixels onto the destination, optionally pulling green out
 * of the semi-transparent edge.
 */
export function drawWebcamWithAlphaMask(
	ctx: CanvasRenderingContext2D,
	source: CanvasImageSource,
	src: { sx: number; sy: number; sw: number; sh: number },
	dst: { dx: number; dy: number; dw: number; dh: number },
	mask: HTMLCanvasElement,
	spill: number,
) {
	const width = Math.max(1, Math.round(dst.dw));
	const height = Math.max(1, Math.round(dst.dh));
	if (!layerCanvas) {
		layerCanvas = document.createElement("canvas");
	}
	if (layerCanvas.width !== width || layerCanvas.height !== height) {
		layerCanvas.width = width;
		layerCanvas.height = height;
	}
	const layerCtx = layerCanvas.getContext("2d");
	if (!layerCtx) {
		return;
	}

	layerCtx.clearRect(0, 0, width, height);
	layerCtx.drawImage(source, src.sx, src.sy, src.sw, src.sh, 0, 0, width, height);
	layerCtx.globalCompositeOperation = "destination-in";
	layerCtx.drawImage(mask, 0, 0, width, height);
	layerCtx.globalCompositeOperation = "source-over";

	// Despill: green survives in the soft edge and shows up as a halo.
	const spillAmount = Math.min(1, Math.max(0, spill));
	if (spillAmount > 0.001) {
		try {
			const data = layerCtx.getImageData(0, 0, width, height);
			const px = data.data;
			for (let i = 0; i < px.length; i += 4) {
				if (px[i + 3] === 0) continue;
				const g = px[i + 1];
				const limit = Math.max(px[i], px[i + 2]);
				if (g > limit) {
					px[i + 1] = g - (g - limit) * spillAmount;
				}
			}
			layerCtx.putImageData(data, 0, 0);
		} catch {
			// ignore: despill is cosmetic
		}
	}

	ctx.drawImage(layerCanvas, dst.dx, dst.dy, dst.dw, dst.dh);
}

const imageCache = new Map<string, HTMLImageElement>();

/** Load (and cache) a local image for use as the keyed backdrop. */
export function loadKeyerBackgroundImage(filePath: string): HTMLImageElement | null {
	const cached = imageCache.get(filePath);
	if (cached) {
		return cached.complete && cached.naturalWidth > 0 ? cached : null;
	}
	const image = new Image();
	image.decoding = "async";
	image.src = `file:///${filePath.replace(/\\/g, "/").replace(/^\/+/, "")}`;
	imageCache.set(filePath, image);
	return null;
}

/** Draw the image cover-fitted into the destination rect. */
export function drawKeyerBackgroundImage(
	ctx: CanvasRenderingContext2D,
	image: HTMLImageElement,
	width: number,
	height: number,
) {
	if (!image.naturalWidth || !image.naturalHeight) {
		return;
	}
	const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
	const drawWidth = image.naturalWidth * scale;
	const drawHeight = image.naturalHeight * scale;
	ctx.drawImage(
		image,
		(width - drawWidth) / 2,
		(height - drawHeight) / 2,
		drawWidth,
		drawHeight,
	);
}

type KeyerVideoEntry = {
	video: HTMLVideoElement;
	ready: boolean;
	lastSeekMs: number;
};

const videoCache = new Map<string, KeyerVideoEntry>();

function toFileUrl(filePath: string) {
	return `file:///${filePath.replace(/\\/g, "/").replace(/^\/+/, "")}`;
}

/** Lazily create (and reuse) a looping background video element. */
export function getKeyerBackgroundVideo(filePath: string): HTMLVideoElement | null {
	const cached = videoCache.get(filePath);
	if (cached) {
		return cached.ready ? cached.video : null;
	}
	const video = document.createElement("video");
	video.src = toFileUrl(filePath);
	video.loop = true;
	video.muted = true;
	video.playsInline = true;
	video.preload = "auto";
	const entry: KeyerVideoEntry = { video, ready: false, lastSeekMs: -1 };
	video.addEventListener("loadeddata", () => {
		entry.ready = true;
	});
	videoCache.set(filePath, entry);
	return null;
}

/**
 * Draw the background video cover-fitted. In the preview the element just plays; in
 * the export we seek by timeline position so the result is deterministic.
 */
export function drawKeyerBackgroundVideo(
	ctx: CanvasRenderingContext2D,
	video: HTMLVideoElement,
	width: number,
	height: number,
	options: { timeMs?: number; seek?: boolean } = {},
) {
	if (!video.videoWidth || !video.videoHeight) {
		return;
	}
	if (options.seek && typeof options.timeMs === "number") {
		const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
		const target = duration > 0 ? (options.timeMs / 1000) % duration : 0;
		if (Math.abs(video.currentTime - target) > 0.05) {
			video.currentTime = target;
		}
	}
	const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
	const drawWidth = video.videoWidth * scale;
	const drawHeight = video.videoHeight * scale;
	ctx.drawImage(
		video,
		(width - drawWidth) / 2,
		(height - drawHeight) / 2,
		drawWidth,
		drawHeight,
	);
}

/** Start the preview playback for a background video. */
export function playKeyerBackgroundVideo(filePath: string) {
	const entry = videoCache.get(filePath);
	if (!entry?.ready) {
		return;
	}
	const { video } = entry;
	if (video.paused) {
		void video.play().catch(() => undefined);
	}
}

export function pauseKeyerBackgroundVideo(filePath: string) {
	const entry = videoCache.get(filePath);
	if (!entry) {
		return;
	}
	entry.video.pause();
}
