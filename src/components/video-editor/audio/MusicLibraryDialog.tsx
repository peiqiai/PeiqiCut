import { MagnifyingGlass, Pause, Play, Plus } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useScopedT } from "@/contexts/I18nContext";
import bundledCatalog from "@/data/music-catalog.json";
import { filterMusicTracks } from "@/lib/music/filterMusicTracks";
import type { MusicTrack } from "@/lib/music/types";
import { cn } from "@/lib/utils";
import type { AudioRegion } from "../types";
import { addLocalAudioToTimeline } from "./addLocalAudioToTimeline";

interface MusicLibraryDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	currentTimeMs: number;
	totalMs: number;
	videoDuration: number;
	audioRegions: AudioRegion[];
	onAudioAdded: (
		span: { start: number; end: number },
		audioPath: string,
		trackIndex?: number,
	) => void;
	preferredTrackIndex?: number;
}

function formatDuration(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds <= 0) {
		return "—";
	}
	const minutes = Math.floor(seconds / 60);
	const remainder = Math.floor(seconds % 60);
	return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function MusicLibraryDialog({
	open,
	onOpenChange,
	currentTimeMs,
	totalMs,
	videoDuration,
	audioRegions,
	onAudioAdded,
	preferredTrackIndex,
}: MusicLibraryDialogProps) {
	const tMusic = useScopedT("settings");
	const [query, setQuery] = useState("");
	const [bundledTracks, setBundledTracks] = useState<MusicTrack[]>(
		Array.isArray(bundledCatalog.tracks) ? (bundledCatalog.tracks as MusicTrack[]) : [],
	);
	const [remoteTracks, setRemoteTracks] = useState<MusicTrack[]>([]);
	const [pixabayEnabled, setPixabayEnabled] = useState(false);
	const [pixabayApiKeyDraft, setPixabayApiKeyDraft] = useState("");
	const [loadingRemote, setLoadingRemote] = useState(false);
	const [downloadingId, setDownloadingId] = useState<string | null>(null);
	const [previewingId, setPreviewingId] = useState<string | null>(null);
	const previewAudioRef = useRef<HTMLAudioElement | null>(null);

	const catalogTracks = useMemo(
		() => [...bundledTracks, ...remoteTracks],
		[remoteTracks, bundledTracks],
	);

	const visibleTracks = useMemo(
		() => filterMusicTracks(catalogTracks, query),
		[catalogTracks, query],
	);

	const stopPreview = useCallback(() => {
		const audio = previewAudioRef.current;
		if (audio) {
			audio.pause();
			audio.removeAttribute("src");
			audio.load();
			previewAudioRef.current = null;
		}
		setPreviewingId(null);
	}, []);

	useEffect(() => {
		if (!open) {
			stopPreview();
			return;
		}

		let cancelled = false;
		void Promise.all([
			window.electronAPI.listMusicCatalog(),
			window.electronAPI.getRecordingPreferences?.(),
		])
			.then(([catalogResult, prefs]) => {
				if (cancelled) return;
				const catalog = catalogResult.catalog as { tracks?: MusicTrack[] } | undefined;
				if (catalogResult.success && Array.isArray(catalog?.tracks)) {
					setBundledTracks(catalog.tracks);
				}
				setPixabayEnabled(Boolean(catalogResult.pixabayEnabled));
				const savedKey =
					typeof prefs?.pixabayApiKey === "string" ? prefs.pixabayApiKey : "";
				setPixabayApiKeyDraft(savedKey);
			})
			.catch(() => undefined);

		return () => {
			cancelled = true;
		};
	}, [open, stopPreview]);

	const savePixabayApiKey = useCallback(async () => {
		const trimmed = pixabayApiKeyDraft.trim();
		await window.electronAPI.setRecordingPreferences?.({ pixabayApiKey: trimmed });
		const catalogResult = await window.electronAPI.listMusicCatalog();
		setPixabayEnabled(Boolean(catalogResult.pixabayEnabled));
		if (trimmed) {
			toast.success(tMusic("music.apiKeySaved", "Pixabay API key saved"));
		}
	}, [pixabayApiKeyDraft, tMusic]);

	useEffect(() => {
		if (!open || !pixabayEnabled) {
			return;
		}

		let cancelled = false;
		const handle = window.setTimeout(() => {
			setLoadingRemote(true);
			void window.electronAPI
				.searchPixabayMusic(query, 24)
				.then((searchResult) => {
					if (!cancelled && searchResult.success) {
						setRemoteTracks(searchResult.tracks as MusicTrack[]);
					}
				})
				.catch((error) => console.warn("Pixabay music search failed:", error))
				.finally(() => {
					if (!cancelled) {
						setLoadingRemote(false);
					}
				});
		}, 300);

		return () => {
			cancelled = true;
			window.clearTimeout(handle);
		};
	}, [open, pixabayEnabled, query]);

	useEffect(() => () => stopPreview(), [stopPreview]);

	const togglePreview = useCallback(
		(track: MusicTrack) => {
			if (previewingId === track.id) {
				stopPreview();
				return;
			}
			stopPreview();
			const audio = new Audio(track.previewUrl);
			previewAudioRef.current = audio;
			audio.addEventListener("ended", () => setPreviewingId(null), { once: true });
			void audio
				.play()
				.then(() => setPreviewingId(track.id))
				.catch(() => {
					toast.error(tMusic("music.previewFailed", "Preview failed"));
					stopPreview();
				});
		},
		[previewingId, stopPreview, tMusic],
	);

	const handleAddTrack = useCallback(
		async (track: MusicTrack) => {
			if (downloadingId) {
				return;
			}
			setDownloadingId(track.id);
			try {
				const downloadResult = await window.electronAPI.downloadMusicTrack({
					id: track.id,
					downloadUrl: track.downloadUrl,
				});
				if (!downloadResult.success || !downloadResult.path) {
					toast.error(
						downloadResult.error ?? tMusic("music.downloadFailed", "Download failed"),
					);
					return;
				}

				const placed = await addLocalAudioToTimeline({
					audioPath: downloadResult.path,
					videoDuration,
					totalMs,
					currentTimeMs,
					audioRegions,
					preferredTrackIndex,
					fallbackDurationMs:
						Number.isFinite(track.durationSec) && track.durationSec > 0
							? Math.round(track.durationSec * 1000)
							: undefined,
					onAudioAdded,
				});
				if (placed) {
					stopPreview();
					onOpenChange(false);
					toast.success(tMusic("music.addedToTimeline", "Added to timeline"));
				} else {
					toast.error(
						tMusic(
							"music.placeFailed",
							"Could not place audio on the timeline. Move the playhead or trim the project.",
						),
					);
				}
			} catch (error) {
				toast.error(String(error));
			} finally {
				setDownloadingId(null);
			}
		},
		[
			audioRegions,
			currentTimeMs,
			downloadingId,
			onAudioAdded,
			onOpenChange,
			preferredTrackIndex,
			stopPreview,
			tMusic,
			totalMs,
			videoDuration,
		],
	);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[85vh] max-w-xl overflow-hidden border-foreground/10 bg-editor-surface-alt p-0">
				<DialogHeader className="space-y-1 border-b border-foreground/10 px-5 py-4">
					<DialogTitle>{tMusic("music.title", "Music library")}</DialogTitle>
					<DialogDescription className="text-xs text-muted-foreground">
						{tMusic(
							"music.description",
							"Preview royalty-free tracks and add them at the playhead. Licensed use may require attribution in published videos.",
						)}
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-3 px-5 pb-5">
					<div className="relative">
						<MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
						<Input
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							placeholder={tMusic(
								"music.searchPlaceholder",
								"Search by title, genre, or tag…",
							)}
							className="h-9 border-foreground/10 bg-foreground/[0.03] pl-9 text-sm"
						/>
					</div>

					<div className="space-y-1 text-[10px] text-muted-foreground">
						<div className="flex items-center justify-between gap-2">
							<span>
								{tMusic("music.trackCount", "{{count}} tracks", {
									count: visibleTracks.length,
								})}
							</span>
							{loadingRemote ? (
								<span>{tMusic("music.loadingRemote", "Loading online catalog…")}</span>
							) : pixabayEnabled ? (
								<span>{tMusic("music.pixabayEnabled", "Pixabay search enabled")}</span>
							) : null}
						</div>
						<p>{tMusic("music.bundledSources", "Built-in: SoundHelix + Incompetech — no API key needed.")}</p>
					</div>

					<ul className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
						{visibleTracks.length === 0 ? (
							<li className="rounded-lg bg-foreground/[0.03] px-3 py-8 text-center text-xs text-muted-foreground">
								{tMusic("music.empty", "No tracks match your search.")}
							</li>
						) : (
							visibleTracks.map((track) => {
								const isPreviewing = previewingId === track.id;
								const isDownloading = downloadingId === track.id;
								return (
									<li
										key={track.id}
										className="rounded-lg border border-foreground/5 bg-foreground/[0.02] px-3 py-2.5"
									>
										<div className="flex items-start gap-2">
											<div className="min-w-0 flex-1">
												<p className="truncate text-sm font-medium text-foreground">
													{track.title}
												</p>
												<p className="text-[10px] text-muted-foreground">
													{track.genre}
													{" · "}
													{formatDuration(track.durationSec)}
													{" · "}
													{track.provider}
												</p>
												<p className="mt-1 line-clamp-2 text-[10px] text-muted-foreground/70">
													{tMusic("music.attribution", "Attribution")}:{" "}
													{track.attribution}
												</p>
											</div>
											<div className="flex shrink-0 items-center gap-1">
												<Button
													type="button"
													variant="ghost"
													size="icon"
													className={cn(
														"h-8 w-8",
														isPreviewing &&
															"text-[#a855f7] bg-[#a855f7]/10",
													)}
													onClick={() => togglePreview(track)}
													title={tMusic("music.preview", "Preview")}
													aria-label={tMusic("music.preview", "Preview")}
												>
													{isPreviewing ? (
														<Pause className="h-4 w-4" />
													) : (
														<Play className="h-4 w-4" />
													)}
												</Button>
												<Button
													type="button"
													size="sm"
													disabled={Boolean(downloadingId)}
													className="h-8 gap-1 bg-[#a855f7] text-xs text-white hover:bg-[#9333ea]"
													onClick={() => void handleAddTrack(track)}
												>
													<Plus className="h-3.5 w-3.5" />
													{isDownloading
														? tMusic("music.adding", "Adding…")
														: tMusic(
																"music.addToTimeline",
																"Add to timeline",
															)}
												</Button>
											</div>
										</div>
									</li>
								);
							})
						)}
					</ul>

					<details className="rounded-lg border border-foreground/10 bg-foreground/[0.02] px-3 py-2">
						<summary className="cursor-pointer text-[10px] font-medium text-muted-foreground">
							{tMusic("music.optionalPixabay", "Optional: Pixabay API (extra search)")}
						</summary>
						<p className="mt-2 text-[10px] text-muted-foreground/70">
							{tMusic(
								"music.apiKeyDescription",
								"If you already have a Pixabay API key, paste it here for more tracks. Not required.",
							)}
						</p>
						<div className="mt-2 flex gap-2">
							<Input
								value={pixabayApiKeyDraft}
								onChange={(event) => setPixabayApiKeyDraft(event.target.value)}
								placeholder={tMusic("music.apiKeyPlaceholder", "Paste API key")}
								className="h-8 flex-1 border-foreground/10 bg-foreground/[0.03] text-xs"
								type="password"
								autoComplete="off"
							/>
							<Button
								type="button"
								size="sm"
								variant="outline"
								className="h-8 shrink-0 text-xs"
								onClick={() => void savePixabayApiKey()}
							>
								{tMusic("music.apiKeySave", "Save")}
							</Button>
						</div>
					</details>
				</div>
			</DialogContent>
		</Dialog>
	);
}
