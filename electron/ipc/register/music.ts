import { ipcMain } from "electron";
import { createRecordingPreferencesStore } from "../settings/recordingPreferencesStore";
import { RECORDINGS_SETTINGS_FILE } from "../constants";
import { buildMergedMusicCatalog } from "../music/catalog";
import { downloadMusicTrackToLibrary, fetchPixabayMusicTracks } from "../music/library";
import { resolveApprovedLocalMediaPath } from "../project/manager";
import { probeMediaDurationSeconds } from "../recording/diagnostics";

const MUSIC_DOWNLOAD_IPC_TIMEOUT_MS = 60_000;

const recordingPreferencesStore = createRecordingPreferencesStore(RECORDINGS_SETTINGS_FILE);

let warmedBuiltinMusicCache = false;

function warmBuiltinMusicCache() {
	if (warmedBuiltinMusicCache) {
		return;
	}
	warmedBuiltinMusicCache = true;
	const catalog = buildMergedMusicCatalog();
	for (const track of catalog.tracks.slice(0, 16)) {
		void downloadMusicTrackToLibrary({
			id: track.id,
			downloadUrl: track.downloadUrl,
		}).catch(() => undefined);
	}
}

async function resolvePixabayApiKey(): Promise<string> {
	const envKey = process.env.PIXABAY_API_KEY?.trim();
	if (envKey) {
		return envKey;
	}
	const prefs = await recordingPreferencesStore.read();
	const prefsKey =
		typeof prefs.pixabayApiKey === "string" ? prefs.pixabayApiKey.trim() : "";
	return prefsKey;
}

export function registerMusicHandlers() {
	ipcMain.handle("list-music-catalog", async () => {
		const apiKey = await resolvePixabayApiKey();
		warmBuiltinMusicCache();
		return {
			success: true,
			catalog: buildMergedMusicCatalog(),
			pixabayEnabled: Boolean(apiKey),
		};
	});

	ipcMain.handle("search-pixabay-music", async (_event, query?: string, perPage?: number) => {
		const apiKey = await resolvePixabayApiKey();
		if (!apiKey) {
			return { success: true, tracks: [], pixabayEnabled: false };
		}

		try {
			const tracks = await fetchPixabayMusicTracks(String(query ?? ""), apiKey, perPage);
			return { success: true, tracks, pixabayEnabled: true };
		} catch (error) {
			console.error("Pixabay music search failed:", error);
			return { success: false, tracks: [], pixabayEnabled: true, error: String(error) };
		}
	});

	ipcMain.handle(
		"download-music-track",
		async (_event, track: { id?: string; downloadUrl?: string }) => {
			try {
				if (!track?.id || !track?.downloadUrl) {
					return { success: false, error: "Invalid music track payload." };
				}

				const result = await Promise.race([
					downloadMusicTrackToLibrary({
						id: track.id,
						downloadUrl: track.downloadUrl,
					}),
					new Promise<never>((_, reject) => {
						const handle = setTimeout(() => {
							reject(new Error("Music download timed out."));
						}, MUSIC_DOWNLOAD_IPC_TIMEOUT_MS);
						handle.unref?.();
					}),
				]);
				return { success: true, path: result.path, cached: result.cached };
			} catch (error) {
				console.error("Music track download failed:", error);
				return { success: false, error: String(error) };
			}
		},
	);

	ipcMain.handle("probe-local-media-duration-ms", async (_event, filePath?: string) => {
		try {
			if (!filePath?.trim()) {
				return { success: false as const };
			}
			const resolved = await resolveApprovedLocalMediaPath(filePath);
			if (!resolved) {
				return { success: false as const };
			}
			const durationSeconds = await probeMediaDurationSeconds(resolved);
			if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
				return { success: false as const };
			}
			return {
				success: true as const,
				durationMs: Math.round(durationSeconds * 1000),
			};
		} catch (error) {
			console.warn("probe-local-media-duration-ms failed:", error);
			return { success: false as const };
		}
	});
}
