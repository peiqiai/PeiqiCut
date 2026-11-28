export interface CaptionFontOption {
	id: string;
	label: string;
	family: string;
}

/**
 * Font families available to captions. The four bundled families are declared in
 * `src/fonts/captionFonts.css` and shipped inside the app (SIL OFL 1.1), so they
 * render identically on a machine that has none of them installed.
 */
export const CAPTION_FONT_OPTIONS: CaptionFontOption[] = [
	{
		id: "system",
		label: "系统默认",
		family: '"PingFang SC", "Microsoft YaHei", "SF Pro Text", "Helvetica Neue", sans-serif',
	},
	{
		id: "smiley",
		label: "得意黑",
		family: '"Smiley Sans", "Microsoft YaHei", sans-serif',
	},
	{
		id: "kuaile",
		label: "站酷快乐体",
		family: '"ZCOOL KuaiLe", "Microsoft YaHei", sans-serif',
	},
	{
		id: "qingke",
		label: "站酷高端黑",
		family: '"ZCOOL QingKe HuangYou", "Microsoft YaHei", sans-serif',
	},
	{
		id: "mashan",
		label: "马善政毛笔",
		family: '"Ma Shan Zheng", "Microsoft YaHei", sans-serif',
	},
];

const BUNDLED_FONT_FAMILIES = [
	"Smiley Sans",
	"ZCOOL KuaiLe",
	"ZCOOL QingKe HuangYou",
	"Ma Shan Zheng",
];

let preloadPromise: Promise<void> | null = null;

/**
 * Canvas silently falls back to a default family when the requested face has not
 * finished loading, which would bake the wrong glyphs into an export. Resolve
 * this once at startup and before caption generation.
 */
export function preloadCaptionFonts(): Promise<void> {
	if (!preloadPromise) {
		preloadPromise = (async () => {
			if (typeof document === "undefined" || !("fonts" in document)) {
				return;
			}
			await Promise.all(
				BUNDLED_FONT_FAMILIES.map((family) =>
					document.fonts.load(`400 32px "${family}"`).catch(() => undefined),
				),
			);
		})();
	}
	return preloadPromise;
}

/** Map a stored `fontFamily` value back to its option id for the settings dropdown. */
export function getCaptionFontId(fontFamily: string | undefined) {
	const normalized = (fontFamily ?? "").trim();
	const match = CAPTION_FONT_OPTIONS.find((option) => option.family === normalized);
	return match?.id ?? "system";
}
