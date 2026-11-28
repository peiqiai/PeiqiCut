import bundledCatalog from "../../../src/data/music-catalog.json";
import { INCOMPETECH_CATALOG } from "./incompetechCatalog";

function soundHelixTrack(songNumber: number) {
	const url = `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${songNumber}.mp3`;
	return {
		id: `soundhelix-song-${songNumber}`,
		title: `SoundHelix Song ${songNumber}`,
		genre: "Royalty-free",
		tags: ["background", "soundhelix"],
		durationSec: 300,
		previewUrl: url,
		downloadUrl: url,
		provider: "soundhelix",
		license: "SoundHelix Audio Examples — free use with attribution",
		attribution: "Thomas Pfau / SoundHelix.com",
	};
}

/** Extra SoundHelix (7–16) + Incompetech (Kevin MacLeod, no API). */
export function buildMergedMusicCatalog() {
	const bundled = Array.isArray(bundledCatalog.tracks) ? [...bundledCatalog.tracks] : [];
	const existingIds = new Set(bundled.map((track) => track.id));
	const extras = [
		...Array.from({ length: 10 }, (_, index) => soundHelixTrack(index + 7)),
		...INCOMPETECH_CATALOG,
	].filter((track) => !existingIds.has(track.id));
	return {
		...bundledCatalog,
		providerNote:
			"Built-in: SoundHelix + Incompetech (Kevin MacLeod, attribution). No API key. Optional PIXABAY_API_KEY enables extra search.",
		tracks: [...bundled, ...extras],
	};
}