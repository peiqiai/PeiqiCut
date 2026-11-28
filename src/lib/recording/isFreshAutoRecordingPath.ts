/** Toolbar / native WGC recordings use `recording-<timestamp>.mp4` under the recordings folder. */
const NATIVE_RECORDING_PATTERN = /^recording-\d+\.mp4$/i;

/** OBS (and similar) outputs often use `YYYY-MM-DD HH-mm-ss.mp4` beside cursor sidecars. */
const OBS_STYLE_RECORDING_PATTERN =
	/^\d{4}-\d{1,2}-\d{1,2}\s+\d{1,2}-\d{2}-\d{2}\.mp4$/i;

export function isFreshAutoRecordingPath(filePath: string): boolean {
	const base = filePath.split(/[/\\]/).pop() ?? "";
	return (
		NATIVE_RECORDING_PATTERN.test(base) || OBS_STYLE_RECORDING_PATTERN.test(base)
	);
}