import type { MusicTrack } from "./types";

export function filterMusicTracks(tracks: MusicTrack[], query: string): MusicTrack[] {
	const needle = query.trim().toLowerCase();
	if (!needle) {
		return tracks;
	}

	return tracks.filter((track) => {
		const haystack = [
			track.title,
			track.genre,
			track.provider,
			...track.tags,
			track.attribution,
		]
			.join(" ")
			.toLowerCase();
		return haystack.includes(needle);
	});
}