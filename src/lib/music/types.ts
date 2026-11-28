export type MusicTrackProvider = "soundhelix" | "pixabay" | "bundled";

export interface MusicTrack {
	id: string;
	title: string;
	genre: string;
	tags: string[];
	durationSec: number;
	previewUrl: string;
	downloadUrl: string;
	provider: MusicTrackProvider;
	license: string;
	attribution: string;
}

export interface MusicCatalog {
	version: number;
	providerNote?: string;
	tracks: MusicTrack[];
}