/**
 * Recordly media-server URLs for v2 native bubble (same models as Peiqi camera, not embedded UI).
 */
let urlsPromise: Promise<{
	wasmDir: string;
	segmentModel: string;
	faceModel: string;
	hairModel: string;
}> | null = null;

async function getAssetBaseUrl(): Promise<string> {
	const result = await window.electronAPI?.getAssetBaseUrl?.();
	if (!result?.success || !result.url) {
		throw new Error("资源服务不可用");
	}
	return result.url;
}

export async function resolveMediapipeAssetUrls(): Promise<{
	wasmDir: string;
	segmentModel: string;
	faceModel: string;
	hairModel: string;
}> {
	if (!urlsPromise) {
		urlsPromise = (async () => {
			const base = await getAssetBaseUrl();
			const q = (path: string) => `${base}?path=${path}`;
			return {
				wasmDir: q("mediapipe/wasm"),
				segmentModel: q("mediapipe/models/selfie_segmenter.tflite"),
				faceModel: q("mediapipe/models/face_landmarker.task"),
				hairModel: q("mediapipe/models/hair_segmenter.tflite"),
			};
		})();
	}
	return urlsPromise;
}