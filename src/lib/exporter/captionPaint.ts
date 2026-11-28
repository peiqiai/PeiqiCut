import type { AutoCaptionSettings } from "@/components/video-editor/types";

/**
 * Shared caption painting primitives.
 *
 * Both the preview/export renderer (`captionRenderer.ts`, canvas path) and the
 * Pixi export renderer (`modernFrameRenderer.ts`, rasterised sprite path) call
 * into these helpers so a style looks identical in the editor and in the file.
 */

const HEX_PATTERN = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Convert `#RGB` / `#RRGGBB` to `rgba()`. Unknown input falls back to black. */
export function withAlpha(color: string, alpha: number) {
	const clamped = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1));
	const match = HEX_PATTERN.exec(color?.trim() ?? "");
	if (!match) {
		return `rgba(0, 0, 0, ${clamped})`;
	}

	const hex =
		match[1].length === 3
			? match[1]
					.split("")
					.map((char) => char + char)
					.join("")
			: match[1];

	const r = Number.parseInt(hex.slice(0, 2), 16);
	const g = Number.parseInt(hex.slice(2, 4), 16);
	const b = Number.parseInt(hex.slice(4, 6), 16);
	return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

/** The caption plate is skipped entirely when its opacity is zero. */
export function isCaptionPlateVisible(settings: AutoCaptionSettings) {
	return (settings.backgroundOpacity ?? 0) > 0.001;
}

export function getCaptionPlateFill(settings: AutoCaptionSettings) {
	return withAlpha(settings.backgroundColor ?? "#000000", settings.backgroundOpacity ?? 0.9);
}

/**
 * Draw one already-positioned caption segment.
 *
 * Order matters: outline first, then a filled pass that also casts the shadow.
 * Painting the shadow from the fill (rather than the outline) keeps the shadow
 * tight to the glyphs instead of tracing the thicker outline shape.
 */
export function paintCaptionSegment(
	ctx: CanvasRenderingContext2D,
	text: string,
	settings: AutoCaptionSettings,
	fontSize: number,
	fillColor: string,
) {
	const strokeWidth = Math.max(0, settings.strokeWidth ?? 0) * fontSize;
	const hasStroke = Boolean(settings.strokeEnabled) && strokeWidth > 0.01;
	const hasShadow = Boolean(settings.shadowEnabled);

	if (hasStroke) {
		ctx.lineJoin = "round";
		ctx.miterLimit = 2;
		ctx.lineWidth = strokeWidth;
		ctx.strokeStyle = settings.strokeColor ?? "#000000";
		ctx.strokeText(text, 0, 0);
	}

	ctx.fillStyle = fillColor;

	if (hasShadow) {
		ctx.shadowColor = settings.shadowColor ?? "#000000";
		ctx.shadowBlur = Math.max(0, settings.shadowBlur ?? 0) * fontSize;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = Math.max(0, settings.shadowOffsetY ?? 0) * fontSize;
	}

	ctx.fillText(text, 0, 0);

	if (hasShadow) {
		ctx.shadowColor = "transparent";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = 0;
	}
}
