import { createWriteStream, constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import { get as httpGet } from "node:http";
import { get as httpsGet } from "node:https";
import path from "node:path";
import { app } from "electron";
import { getAssetRootPath } from "../project/manager";
import { approveUserPath } from "../utils";

export const MUSIC_LIBRARY_DIR = path.join(app.getPath("userData"), "music-library");
const MUSIC_DOWNLOAD_TIMEOUT_MS = 45_000;

export interface DownloadableMusicTrack {
	id: string;
	downloadUrl: string;
}

function downloadUrlToFile(url: string, destinationPath: string): Promise<void> {
	let activeRequest: ReturnType<typeof httpGet> | null = null;
	const abortDownload = (reason: Error) => {
		activeRequest?.destroy(reason);
	};

	const overallTimeout = new Promise<never>((_, reject) => {
		const handle = setTimeout(() => {
			abortDownload(new Error("Music download timed out."));
			reject(new Error("Music download timed out."));
		}, MUSIC_DOWNLOAD_TIMEOUT_MS);
		// Avoid keeping the process alive for stray timer handles.
		handle.unref?.();
	});

	const request = (currentUrl: string, redirectCount = 0): Promise<void> => {
		return new Promise((resolve, reject) => {
			const protocol = currentUrl.startsWith("https:") ? httpsGet : httpGet;
			const req = protocol(currentUrl, { timeout: 20_000 }, (response) => {
				const statusCode = response.statusCode ?? 0;
				const location = response.headers.location;

				if (statusCode >= 300 && statusCode < 400 && location) {
					response.resume();
					if (redirectCount >= 8) {
						reject(new Error("Too many redirects while downloading music."));
						return;
					}
					const nextUrl = new URL(location, currentUrl).toString();
					void request(nextUrl, redirectCount + 1)
						.then(resolve)
						.catch(reject);
					return;
				}

				if (statusCode < 200 || statusCode >= 300) {
					response.resume();
					reject(new Error(`Music download failed with status ${statusCode}.`));
					return;
				}

				const fileStream = createWriteStream(destinationPath);
				response.on("error", (error) => fileStream.destroy(error));
				fileStream.on("error", (error) => {
					response.destroy();
					reject(error);
				});
				fileStream.on("finish", () => resolve());
				response.pipe(fileStream);
			});

			activeRequest = req;
			req.on("error", reject);
			req.on("timeout", () => {
				req.destroy(new Error("Music download timed out."));
			});
		});
	};

	return Promise.race([request(url), overallTimeout]);
}

async function resolveBundledMusicSourcePath(trackId: string): Promise<string | null> {
	const bundledPath = path.join(getAssetRootPath(), "music", safeMusicFileName(trackId));
	try {
		await fs.access(bundledPath, fsConstants.R_OK);
		return bundledPath;
	} catch {
		return null;
	}
}

function safeMusicFileName(trackId: string): string {
	return `${trackId.replace(/[^a-zA-Z0-9._-]/g, "_")}.mp3`;
}

export async function resolveMusicLibraryFilePath(trackId: string): Promise<string | null> {
	const filePath = path.join(MUSIC_LIBRARY_DIR, safeMusicFileName(trackId));
	try {
		await fs.access(filePath, fsConstants.R_OK);
		return filePath;
	} catch {
		return null;
	}
}

export async function downloadMusicTrackToLibrary(
	track: DownloadableMusicTrack,
): Promise<{ path: string; cached: boolean }> {
	await fs.mkdir(MUSIC_LIBRARY_DIR, { recursive: true });
	const destinationPath = path.join(MUSIC_LIBRARY_DIR, safeMusicFileName(track.id));
	const existing = await resolveMusicLibraryFilePath(track.id);
	if (existing) {
		approveUserPath(existing);
		return { path: existing, cached: true };
	}

	const bundledSource = await resolveBundledMusicSourcePath(track.id);
	if (bundledSource) {
		await fs.copyFile(bundledSource, destinationPath);
		approveUserPath(destinationPath);
		return { path: destinationPath, cached: false };
	}

	const tempPath = `${destinationPath}.download`;
	await fs.rm(tempPath, { force: true });
	try {
		await downloadUrlToFile(track.downloadUrl, tempPath);
		await fs.rename(tempPath, destinationPath);
		approveUserPath(destinationPath);
		return { path: destinationPath, cached: false };
	} catch (error) {
		await fs.rm(tempPath, { force: true }).catch(() => undefined);
		throw error;
	}
}

export interface PixabayAudioHit {
	id: number;
	title?: string;
	tags?: string;
	duration?: number;
	audio?: string;
	pageURL?: string;
}

export async function fetchPixabayMusicTracks(
	query: string,
	apiKey: string,
	perPage = 20,
): Promise<
	Array<{
		id: string;
		title: string;
		genre: string;
		tags: string[];
		durationSec: number;
		previewUrl: string;
		downloadUrl: string;
		provider: "pixabay";
		license: string;
		attribution: string;
	}>
> {
	const url = new URL("https://pixabay.com/api/audio/");
	url.searchParams.set("key", apiKey);
	url.searchParams.set("q", query.trim() || "background");
	url.searchParams.set("per_page", String(Math.min(50, Math.max(3, perPage))));

	const response = await fetch(url.toString(), { signal: AbortSignal.timeout(30_000) });
	if (!response.ok) {
		throw new Error(`Pixabay request failed (${response.status}).`);
	}

	const payload = (await response.json()) as { hits?: PixabayAudioHit[] };
	const hits = Array.isArray(payload.hits) ? payload.hits : [];

	return hits
		.filter((hit) => typeof hit.audio === "string" && hit.audio.length > 0)
		.map((hit) => {
			const tags =
				typeof hit.tags === "string"
					? hit.tags
							.split(",")
							.map((tag) => tag.trim())
							.filter(Boolean)
					: [];
			const audioUrl = hit.audio as string;
			return {
				id: `pixabay-${hit.id}`,
				title: hit.title?.trim() || `Pixabay #${hit.id}`,
				genre: "Pixabay",
				tags,
				durationSec: typeof hit.duration === "number" ? hit.duration : 0,
				previewUrl: audioUrl,
				downloadUrl: audioUrl,
				provider: "pixabay" as const,
				license: "Pixabay License — see pixabay.com/service/license",
				attribution: hit.pageURL ? `Pixabay (${hit.pageURL})` : "Pixabay",
			};
		});
}
