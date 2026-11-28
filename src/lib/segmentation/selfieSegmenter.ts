import { FilesetResolver, ImageSegmenter } from "@mediapipe/tasks-vision";

/**
 * Selfie segmentation for the webcam bubble.
 *
 * Model + wasm are shipped in public/mediapipe (copied from the camera-master
 * project). The segmenter runs in VIDEO mode and emits a 256x256 confidence mask
 * where 1 = person. GPU delegate is preferred; some drivers fail to create it, so
 * we fall back to CPU.
 */

type SegmenterBundle = {
	segmenter: ImageSegmenter;
	maskCanvas: HTMLCanvasElement;
	maskCtx: CanvasRenderingContext2D;
	cropCanvas: HTMLCanvasElement;
	cropCtx: CanvasRenderingContext2D;
	refineCanvas: HTMLCanvasElement;
	refineCtx: CanvasRenderingContext2D;
	refineSmooth: Float32Array | null;
	cropSmooth: { cx: number; cy: number; side: number } | null;
	cropRect: { x: number; y: number; w: number; h: number };
	lastTimestampMs: number;
	smoothedAlpha: Float32Array | null;
};

let bundlePromise: Promise<SegmenterBundle | null> | null = null;

export type SegmentationStatus = "idle" | "loading" | "ready" | "unavailable";

let status: SegmentationStatus = "idle";

function diag(message: string) {
	try {
		void window.electronAPI?.writeDiagnosticLog?.(`[segmentation] ${message}`).catch(() => undefined);
	} catch {
		// diagnostics must never break the feature
	}
}
let lastError: string | null = null;
let diagnosedFirstMask = false;

export function getSegmentationStatus(): { status: SegmentationStatus; error: string | null } {
	return { status, error: lastError };
}

let assetBaseUrlPromise: Promise<string | null> | null = null;

/**
 * The renderer runs from file://, where fetch() cannot read bundled files, so the
 * media server exposes them over http.
 */
function getAssetBaseUrl(): Promise<string | null> {
	if (!assetBaseUrlPromise) {
		assetBaseUrlPromise = window.electronAPI
			.getAssetBaseUrl()
			.then((result) => (result?.success && result.url ? result.url : null))
			.catch(() => null);
	}
	return assetBaseUrlPromise;
}

async function createSegmenter(): Promise<SegmenterBundle | null> {
	status = "loading";
	diag("init start");
	try {
		const assetBase = await getAssetBaseUrl();
		if (!assetBase) {
			throw new Error("资源服务不可用");
		}
		const fileset = await FilesetResolver.forVisionTasks(`${assetBase}?path=mediapipe/wasm`);
		const modelUrl = `${assetBase}?path=mediapipe/models/selfie_segmenter.tflite`;
		const response = await fetch(modelUrl);
		if (!response.ok) {
			throw new Error(`模型加载失败(${response.status})`);
		}
		const model = new Uint8Array(await response.arrayBuffer());

		const baseOptions = { modelAssetBuffer: model };
		const options = {
			baseOptions,
			runningMode: "VIDEO" as const,
			outputCategoryMask: false,
			outputConfidenceMasks: true,
		};

		// CPU delegate: the GPU delegate crashes the renderer process after a few
		// hundred inferences in Electron 43 (WebGL context teardown), and the bubble
		// is small enough that CPU inference keeps up.
		const segmenter = await ImageSegmenter.createFromOptions(fileset, {
			...options,
			baseOptions: { ...baseOptions, delegate: "CPU" as const },
		});

		const maskCanvas = document.createElement("canvas");
		maskCanvas.width = 256;
		maskCanvas.height = 256;
		const maskCtx = maskCanvas.getContext("2d");
		if (!maskCtx) {
			segmenter.close();
			return null;
		}
		const cropCanvas = document.createElement("canvas");
		cropCanvas.width = 256;
		cropCanvas.height = 256;
		const cropCtx = cropCanvas.getContext("2d");
		const refineCanvas = document.createElement("canvas");
		refineCanvas.width = 256;
		refineCanvas.height = 256;
		const refineCtx = refineCanvas.getContext("2d");
		if (!cropCtx || !refineCtx) {
			segmenter.close();
			return null;
		}
		status = "ready";
		diag("ready");
		return {
			segmenter,
			maskCanvas,
			maskCtx,
			cropCanvas,
			cropCtx,
			refineCanvas,
			refineCtx,
			refineSmooth: null,
			cropSmooth: null,
			cropRect: { x: 0.15, y: 0.05, w: 0.7, h: 0.7 },
			lastTimestampMs: -1,
			smoothedAlpha: null,
		};
	} catch (error) {
		status = "unavailable";
		lastError = error instanceof Error ? error.message : String(error);
		diag(`init failed: ${lastError}`);
		console.warn("[segmentation] unavailable:", error);
		return null;
	}
}

export async function getSelfieSegmenter(): Promise<SegmenterBundle | null> {
	if (!bundlePromise) {
		bundlePromise = createSegmenter();
	}
	return bundlePromise;
}

export function disposeSelfieSegmenter() {
	void bundlePromise?.then((bundle) => bundle?.segmenter.close()).catch(() => undefined);
	bundlePromise = null;
}

/**
 * Segment one video frame and return an alpha mask (white = person).
 * Uses ROI refine when possible and returns a full-frame mask at video resolution;
 * otherwise falls back to 256×256 coarse mask.
 */
export async function buildPersonMaskCanvas(
	source: HTMLVideoElement,
	timestampMs: number,
): Promise<HTMLCanvasElement | null> {
	if (!source.videoWidth || !source.videoHeight) {
		return null;
	}
	const bundle = await getSelfieSegmenter();
	if (!bundle) {
		return null;
	}

	// MediaPipe requires strictly increasing timestamps in VIDEO mode.
	const timestamp = Math.max(Math.round(timestampMs), bundle.lastTimestampMs + 1);
	bundle.lastTimestampMs = timestamp;

	let result: ReturnType<ImageSegmenter["segmentForVideo"]>;
	try {
		result = bundle.segmenter.segmentForVideo(source, timestamp);
	} catch (error) {
		status = "unavailable";
		lastError = error instanceof Error ? error.message : String(error);
		diag(`frame failed: ${lastError}`);
		console.warn("[segmentation] frame failed:", error);
		return null;
	}

	const mask = result.confidenceMasks?.[0];
	if (!mask) {
		result.close?.();
		return null;
	}

	const values = mask.getAsFloat32Array();
	const { maskCanvas, maskCtx } = bundle;
	const maskWidth = mask.width || 256;
	const maskHeight = mask.height || 256;
	if (maskCanvas.width !== maskWidth || maskCanvas.height !== maskHeight) {
		maskCanvas.width = maskWidth;
		maskCanvas.height = maskHeight;
	}
	const imageData = maskCtx.createImageData(maskWidth, maskHeight);
	const pixels = imageData.data;
	// confidenceMasks[0] is the PERSON confidence (verified from the log: the centre
	// of a face-on frame reads 1.00 while the corners read 0.00), so use it directly.
	// Temporal smoothing: without it the mask edge jitters frame to frame and the
	// bubble flickers.
	const previous = bundle.smoothedAlpha;
	if (!previous || previous.length !== values.length) {
		bundle.smoothedAlpha = new Float32Array(values.length);
		for (let i = 0; i < values.length; i += 1) {
			bundle.smoothedAlpha[i] = Math.max(0, Math.min(1, values[i]));
		}
	} else {
		const alphaBlend = 0.55;
		for (let i = 0; i < values.length; i += 1) {
			const next = Math.max(0, Math.min(1, values[i]));
			previous[i] = previous[i] * alphaBlend + next * (1 - alphaBlend);
		}
	}
	const smoothed = bundle.smoothedAlpha;
	if (!smoothed) {
		result.close?.();
		return null;
	}
	for (let i = 0; i < values.length; i += 1) {
		const alpha = smoothed[i] * 255;
		const offset = i * 4;
		pixels[offset] = 255;
		pixels[offset + 1] = 255;
		pixels[offset + 2] = 255;
		pixels[offset + 3] = alpha;
	}
	maskCtx.putImageData(imageData, 0, 0);

	// Only close the result: it owns the masks, and closing a mask separately
	// double-frees the native buffer (crashes the renderer process).
	let personCount = 0;
	for (let i = 0; i < values.length; i += 1) {
		if (values[i] > 0.8) personCount += 1;
	}
	if (!diagnosedFirstMask) {
		diagnosedFirstMask = true;
		const centerIndex = Math.floor(maskHeight / 2) * maskWidth + Math.floor(maskWidth / 2);
		diag(
			`first mask ok: ${values.length}px, person=${Math.round((personCount / values.length) * 1000) / 10}%, center=${values[centerIndex]?.toFixed(2)} corner=${values[0]?.toFixed(2)}, video=${source.videoWidth}x${source.videoHeight}`,
		);
	}
	result.close?.();

	const bounds = personBounds(smoothed, maskWidth, maskHeight);
	const refinedForCrop = bounds
		? refinePersonMask(bundle, source, timestamp + 1, bounds)
		: false;

	if (refinedForCrop) {
		const vw = source.videoWidth;
		const vh = source.videoHeight;
		const full = document.createElement("canvas");
		full.width = vw;
		full.height = vh;
		const fctx = full.getContext("2d");
		if (fctx) {
			fctx.drawImage(maskCanvas, 0, 0, vw, vh);
			const crop = bundle.cropRect;
			const px = crop.x * vw;
			const py = crop.y * vh;
			const pw = crop.w * vw;
			const ph = crop.h * vh;
			fctx.drawImage(bundle.refineCanvas, px, py, pw, ph);
			return full;
		}
	}
	return maskCanvas;
}

function personBounds(
	mask: Float32Array,
	width: number,
	height: number,
): { x: number; y: number; w: number; h: number } | null {
	let minX = width;
	let minY = height;
	let maxX = -1;
	let maxY = -1;
	let count = 0;
	for (let y = 0; y < height; y++) {
		const row = y * width;
		for (let x = 0; x < width; x++) {
			if (mask[row + x] > 0.5) {
				count++;
				if (x < minX) minX = x;
				if (x > maxX) maxX = x;
				if (y < minY) minY = y;
				if (y > maxY) maxY = y;
			}
		}
	}
	if (count < width * height * 0.02 || maxX <= minX || maxY <= minY) {
		return null;
	}
	let x = minX / width;
	let y = minY / height;
	let w = (maxX - minX + 1) / width;
	let h = (maxY - minY + 1) / height;
	const pad = Math.max(w, h) * 0.16;
	const padTop = pad * 1.4;
	x = Math.max(0, x - pad);
	y = Math.max(0, y - padTop);
	w = Math.min(1 - x, w + pad * 2);
	h = Math.min(1 - y, h + pad + padTop);
	return { x, y, w, h };
}

function refinePersonMask(
	bundle: SegmenterBundle,
	source: HTMLVideoElement,
	timestamp: number,
	bounds: { x: number; y: number; w: number; h: number },
): boolean {
	const side = Math.min(1, Math.max(bounds.w, bounds.h) * 1.38);
	const cx = bounds.x + bounds.w / 2;
	const cy = bounds.y + bounds.h / 2;
	if (!bundle.cropSmooth) {
		bundle.cropSmooth = { cx, cy, side };
	} else {
		const alpha = 0.22;
		bundle.cropSmooth.cx += (cx - bundle.cropSmooth.cx) * alpha;
		bundle.cropSmooth.cy += (cy - bundle.cropSmooth.cy) * alpha;
		bundle.cropSmooth.side += (side - bundle.cropSmooth.side) * alpha;
	}
	const cropSide = Math.min(1, Math.max(0.2, bundle.cropSmooth.side));
	const x = Math.min(Math.max(bundle.cropSmooth.cx - cropSide / 2, 0), 1 - cropSide);
	const y = Math.min(Math.max(bundle.cropSmooth.cy - cropSide / 2, 0), 1 - cropSide);
	bundle.cropRect = { x, y, w: cropSide, h: cropSide };

	const vw = source.videoWidth;
	const vh = source.videoHeight;
	if (!vw || !vh) {
		return false;
	}
	try {
		bundle.cropCtx.drawImage(
			source,
			x * vw,
			y * vh,
			cropSide * vw,
			cropSide * vh,
			0,
			0,
			256,
			256,
		);
	} catch {
		return false;
	}

	let result: ReturnType<ImageSegmenter["segmentForVideo"]>;
	try {
		result = bundle.segmenter.segmentForVideo(bundle.cropCanvas, timestamp);
	} catch {
		return false;
	}
	const mask = result.confidenceMasks?.[0];
	if (!mask) {
		result.close?.();
		return false;
	}
	const values = mask.getAsFloat32Array();
	const rw = mask.width || 256;
	const rh = mask.height || 256;
	if (!bundle.refineSmooth || bundle.refineSmooth.length !== values.length) {
		bundle.refineSmooth = new Float32Array(values.length);
		for (let i = 0; i < values.length; i++) {
			bundle.refineSmooth[i] = Math.max(0, Math.min(1, values[i]));
		}
	} else {
		const smooth = bundle.refineSmooth;
		for (let i = 0; i < values.length; i++) {
			const next = Math.max(0, Math.min(1, values[i]));
			smooth[i] += (next - smooth[i]) * 0.5;
		}
	}
	if (bundle.refineCanvas.width !== rw || bundle.refineCanvas.height !== rh) {
		bundle.refineCanvas.width = rw;
		bundle.refineCanvas.height = rh;
	}
	const imageData = bundle.refineCtx.createImageData(rw, rh);
	const pixels = imageData.data;
	const refined = bundle.refineSmooth;
	if (!refined) {
		result.close?.();
		return false;
	}
	for (let i = 0; i < refined.length; i++) {
		const alpha = refined[i] * 255;
		const offset = i * 4;
		pixels[offset] = 255;
		pixels[offset + 1] = 255;
		pixels[offset + 2] = 255;
		pixels[offset + 3] = alpha;
	}
	bundle.refineCtx.putImageData(imageData, 0, 0);
	result.close?.();
	return true;
}


// Dev hook: lets the segmentation pipeline be exercised without driving the UI.
if (typeof window !== "undefined") {
	(window as unknown as Record<string, unknown>).__segTest = {
		getSelfieSegmenter,
		buildPersonMaskCanvas,
	};
}










