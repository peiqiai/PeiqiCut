type PeiqiRecordingSavedListener = (filePath: string) => void;
const recordingSavedListeners = new Set<PeiqiRecordingSavedListener>();

export function onPeiqiCameraRecordingSaved(listener: PeiqiRecordingSavedListener): () => void {
	recordingSavedListeners.add(listener);
	return () => recordingSavedListeners.delete(listener);
}

let lastSavedRecordingPath: string | null = null;
let pendingRecordingWaiter:
	| {
			resolve: (path: string | null) => void;
			timer: ReturnType<typeof setTimeout>;
	  }
	| null = null;

export function notifyPeiqiCameraRecordingSaved(filePath: string): void {
	const normalized = filePath.trim();
	if (normalized) {
		lastSavedRecordingPath = normalized;
		for (const listener of recordingSavedListeners) {
			try {
				listener(normalized);
			} catch {
				// ignore listener errors
			}
		}
	}
	if (pendingRecordingWaiter) {
		clearTimeout(pendingRecordingWaiter.timer);
		pendingRecordingWaiter.resolve(normalized || null);
		pendingRecordingWaiter = null;
	}
}

export function peekLastPeiqiCameraRecordingPath(): string | null {
	return lastSavedRecordingPath;
}

export function waitForPeiqiCameraRecordingSaved(timeoutMs = 22_000): Promise<string | null> {
	const alreadySaved = peekLastPeiqiCameraRecordingPath();
	if (alreadySaved) {
		return Promise.resolve(alreadySaved);
	}

	return new Promise((resolve) => {
		const timer = setTimeout(() => {
			pendingRecordingWaiter = null;
			resolve(peekLastPeiqiCameraRecordingPath());
		}, Math.max(500, timeoutMs));

		pendingRecordingWaiter = {
			resolve: (path) => {
				clearTimeout(timer);
				pendingRecordingWaiter = null;
				resolve(path?.trim() ? path.trim() : null);
			},
			timer,
		};
	});
}

/** Drop prior save path so post-stop waiters do not link an old webm. */
export function clearPeiqiCameraLastSavedRecordingPath(): void {
	lastSavedRecordingPath = null;
}

export function resetPeiqiCameraRecordingWaitState(): void {
	clearPeiqiCameraLastSavedRecordingPath();
	if (pendingRecordingWaiter) {
		clearTimeout(pendingRecordingWaiter.timer);
		pendingRecordingWaiter = null;
	}
}