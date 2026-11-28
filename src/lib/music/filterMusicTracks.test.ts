import { describe, expect, it } from "vitest";
import { filterMusicTracks } from "./filterMusicTracks";
import type { MusicTrack } from "./types";

const sampleTracks: MusicTrack[] = [
	{
		id: "a",
		title: "Calm River",
		genre: "Ambient",
		tags: ["calm"],
		durationSec: 120,
		previewUrl: "https://example.com/a.mp3",
		downloadUrl: "https://example.com/a.mp3",
		provider: "soundhelix",
		license: "Example",
		attribution: "Artist A",
	},
	{
		id: "b",
		title: "Rock Drive",
		genre: "Rock",
		tags: ["energetic"],
		durationSec: 180,
		previewUrl: "https://example.com/b.mp3",
		downloadUrl: "https://example.com/b.mp3",
		provider: "pixabay",
		license: "Example",
		attribution: "Artist B",
	},
];

describe("filterMusicTracks", () => {
	it("returns all tracks for empty query", () => {
		expect(filterMusicTracks(sampleTracks, "")).toHaveLength(2);
	});

	it("matches genre and tags", () => {
		expect(filterMusicTracks(sampleTracks, "rock")).toEqual([sampleTracks[1]]);
		expect(filterMusicTracks(sampleTracks, "calm")).toEqual([sampleTracks[0]]);
	});
});