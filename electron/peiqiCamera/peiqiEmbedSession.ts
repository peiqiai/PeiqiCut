/** Active Recordly screen-recording session output dir for embedded Peiqi saves. */
let sessionRecordingsDir: string | null = null;

export function setPeiqiEmbedSessionRecordingsDir(dir: string | null | undefined): void {
	const trimmed = typeof dir === "string" ? dir.trim() : "";
	sessionRecordingsDir = trimmed || null;
}

export function getPeiqiEmbedSessionRecordingsDir(): string | null {
	return sessionRecordingsDir;
}