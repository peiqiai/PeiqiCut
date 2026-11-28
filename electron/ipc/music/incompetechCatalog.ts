/** Kevin MacLeod / Incompetech — CC-BY, attribution required. Direct MP3 URLs, no API key. */

function slug(title: string): string {
	return title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

function incompetechTrack(
	title: string,
	genre: string,
	tags: string[],
	durationSec: number,
) {
	const url = `https://incompetech.com/music/royalty-free/mp3-royalty-free/${encodeURIComponent(`${title}.mp3`)}`;
	return {
		id: `incompetech-${slug(title)}`,
		title,
		genre,
		tags,
		durationSec,
		previewUrl: url,
		downloadUrl: url,
		provider: "bundled" as const,
		license: "Incompetech — royalty-free with attribution (CC BY)",
		attribution: "Kevin MacLeod — incompetech.com",
	};
}

export const INCOMPETECH_CATALOG = [
	incompetechTrack("Carefree", "Pop", ["upbeat", "happy", "vlog"], 205),
	incompetechTrack("Local Forecast - Elevator", "Corporate", ["neutral", "news", "soft"], 180),
	incompetechTrack("Achaidh Cheide", "Celtic", ["calm", "acoustic"], 140),
	incompetechTrack("Sneaky Snitch", "Comedy", ["funny", "light", "youtube"], 150),
	incompetechTrack("Monkeys Spinning Monkeys", "Comedy", ["playful", "kids"], 85),
	incompetechTrack("Cipher", "Electronic", ["tech", "tutorial", "focus"], 200),
	incompetechTrack("Daily Beetle", "Rock", ["energetic", "driving"], 170),
	incompetechTrack("Funkorama", "Funk", ["groovy", "upbeat"], 220),
	incompetechTrack("Happy Alley", "Pop", ["bright", "corporate"], 120),
	incompetechTrack("Investigations", "Cinematic", ["suspense", "documentary"], 210),
	incompetechTrack("Wallpaper", "Ambient", ["soft", "background", "calm"], 195),
	incompetechTrack("Inspired", "Cinematic", ["motivational", "trailer"], 165),
	incompetechTrack("Volatile Reaction", "Rock", ["action", "intense"], 190),
	incompetechTrack("Lobby Time", "Light", ["elevator", "waiting"], 95),
	incompetechTrack("Scheming Weasel", "Comedy", ["sneaky", "fast"], 75),
	incompetechTrack("Dreamer", "Ambient", ["sleep", "meditation"], 240),
	incompetechTrack("Isolated", "Dark", ["tension", "drone"], 180),
	incompetechTrack("Past the Edge", "Cinematic", ["epic", "drama"], 200),
	incompetechTrack("Pooka", "Celtic", ["mystery", "folk"], 160),
	incompetechTrack("Winner Winner", "Electronic", ["game", "victory"], 130),
];