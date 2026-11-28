import type { Sprite } from "pixi.js";
import type { Graphics } from "pixi.js";
import {
	getClipTransitionBlendState,
	type ClipTransition,
	type ClipTransitionBlendState,
} from "../clipTransitions";
import type { ClipRegion } from "../types";
import { mapSourceTimeToTimelineTime } from "../types";

export function resolveClipTransitionBlend(
	sourceTimeMs: number,
	clips: ClipRegion[],
	transitions: ClipTransition[],
): ClipTransitionBlendState | null {
	if (transitions.length === 0 || clips.length < 2) {
		return null;
	}
	const timelineMs = mapSourceTimeToTimelineTime(sourceTimeMs, clips);
	return getClipTransitionBlendState(timelineMs, clips, transitions);
}

export type ClipTransitionVisualResult = {
	/** When true, the secondary (incoming) video should update Pixi textures. */
	needsSecondaryDecode: boolean;
};

type VisualCache = {
	outgoingSeekMs: number;
	incomingSeekMs: number;
	overlayAlpha: number;
	inBlend: boolean;
	outgoingAlpha: number;
	incomingAlpha: number;
	slideOffset: number;
	mainSpriteX: number;
};

const visualCache: VisualCache = {
	outgoingSeekMs: -1,
	incomingSeekMs: -1,
	overlayAlpha: -1,
	inBlend: false,
	outgoingAlpha: -1,
	incomingAlpha: -1,
	slideOffset: Number.NaN,
	mainSpriteX: Number.NaN,
};

export function resetClipTransitionVisualCache(): void {
	visualCache.outgoingSeekMs = -1;
	visualCache.incomingSeekMs = -1;
	visualCache.overlayAlpha = -1;
	visualCache.inBlend = false;
	visualCache.outgoingAlpha = -1;
	visualCache.incomingAlpha = -1;
	visualCache.slideOffset = Number.NaN;
	visualCache.mainSpriteX = Number.NaN;
}

function resetTransitionSprites(
	mainSprite: Sprite,
	secondarySprite: Sprite | null,
	dipOverlay: Graphics | null,
	baseOffset: { x: number; y: number },
): void {
	mainSprite.alpha = 1;
	mainSprite.x = baseOffset.x;
	if (secondarySprite) {
		secondarySprite.alpha = 0;
	}
	if (dipOverlay) {
		dipOverlay.alpha = 0;
	}
	visualCache.outgoingAlpha = 1;
	visualCache.incomingAlpha = 0;
	visualCache.slideOffset = 0;
	visualCache.mainSpriteX = baseOffset.x;
	visualCache.overlayAlpha = 0;
}

export function applyClipTransitionVisuals(params: {
	blend: ClipTransitionBlendState | null;
	mainVideo: HTMLVideoElement | null;
	secondaryVideo: HTMLVideoElement | null;
	mainSprite: Sprite | null;
	secondarySprite: Sprite | null;
	dipOverlay: Graphics | null;
	stageWidth: number;
	baseOffset: { x: number; y: number };
	videoDrawWidth: number;
	isPlaying?: boolean;
}): ClipTransitionVisualResult {
	const {
		blend,
		mainVideo,
		secondaryVideo,
		mainSprite,
		secondarySprite,
		dipOverlay,
		stageWidth,
		baseOffset,
		videoDrawWidth,
		isPlaying = false,
	} = params;

	if (!mainVideo || !mainSprite) {
		return { needsSecondaryDecode: false };
	}

	if (!blend) {
		if (visualCache.inBlend) {
			resetTransitionSprites(mainSprite, secondarySprite, dipOverlay, baseOffset);
			secondaryVideo?.pause();
			visualCache.inBlend = false;
			visualCache.outgoingSeekMs = -1;
			visualCache.incomingSeekMs = -1;
		}
		return { needsSecondaryDecode: false };
	}

	visualCache.inBlend = true;

	const outgoingMs = Math.round(blend.outgoingSourceMs);
	const incomingMs = Math.round(blend.incomingSourceMs);

	const outgoingTargetMoved = outgoingMs !== visualCache.outgoingSeekMs;
	const incomingTargetMoved = incomingMs !== visualCache.incomingSeekMs;

	// Paused: scrub exact outgoing/incoming sample times for preview.
	// Playing: never seek main every frame (playhead sync owns it); only bump secondary on large jumps.
	const shouldSeekMain =
		!isPlaying &&
		outgoingTargetMoved &&
		Math.abs(mainVideo.currentTime * 1000 - outgoingMs) > 20;
	const shouldSeekSecondary =
		Boolean(secondaryVideo) &&
		(!isPlaying
			? incomingTargetMoved
			: visualCache.incomingSeekMs < 0 || Math.abs(incomingMs - visualCache.incomingSeekMs) > 120);

	if (shouldSeekMain) {
		try {
			mainVideo.currentTime = outgoingMs / 1000;
		} catch {
			// Source may reject seeks while loading.
		}
	}
	if (outgoingTargetMoved) {
		visualCache.outgoingSeekMs = outgoingMs;
	}

	if (secondaryVideo) {
		// 转场副轨只负责画面叠化；若未静音会与主轨同时出声，听起来像「声音重复」。
		secondaryVideo.muted = true;
		if (shouldSeekSecondary) {
			try {
				secondaryVideo.currentTime = incomingMs / 1000;
			} catch {
				// no-op
			}
			visualCache.incomingSeekMs = incomingMs;
		}
		if (isPlaying && blend.incomingAlpha > 0.01) {
			secondaryVideo.play().catch(() => undefined);
		} else {
			secondaryVideo.pause();
		}
	}

	const shouldRefreshSecondaryTexture =
		shouldSeekMain ||
		shouldSeekSecondary ||
		(!isPlaying && (outgoingTargetMoved || incomingTargetMoved));

	if (Math.abs(visualCache.outgoingAlpha - blend.outgoingAlpha) > 0.001) {
		mainSprite.alpha = blend.outgoingAlpha;
		visualCache.outgoingAlpha = blend.outgoingAlpha;
	}

	const incomingSpriteX =
		baseOffset.x +
		(blend.transition.type === "slideLeft" ? blend.slideOffset * videoDrawWidth : 0);

	if (secondarySprite) {
		if (Math.abs(visualCache.incomingAlpha - blend.incomingAlpha) > 0.001) {
			secondarySprite.alpha = blend.incomingAlpha;
			visualCache.incomingAlpha = blend.incomingAlpha;
		}
		if (
			blend.transition.type === "slideLeft" &&
			Math.abs(visualCache.slideOffset - blend.slideOffset) > 0.001
		) {
			secondarySprite.x = incomingSpriteX;
			secondarySprite.y = mainSprite.y;
			visualCache.slideOffset = blend.slideOffset;
		} else if (blend.transition.type !== "slideLeft" && visualCache.slideOffset !== 0) {
			secondarySprite.x = baseOffset.x;
			secondarySprite.y = mainSprite.y;
			visualCache.slideOffset = 0;
		}
	}

	if (dipOverlay) {
		const nextOverlayAlpha = blend.overlayAlpha;
		const previousOverlayAlpha = visualCache.overlayAlpha;
		const overlayChanged = Math.abs(previousOverlayAlpha - nextOverlayAlpha) > 0.01;
		if (overlayChanged) {
			dipOverlay.alpha = nextOverlayAlpha;
			visualCache.overlayAlpha = nextOverlayAlpha;
		}
		if (nextOverlayAlpha > 0.01 && (overlayChanged || previousOverlayAlpha <= 0.01)) {
			dipOverlay.clear();
			dipOverlay.rect(0, 0, stageWidth, 9999).fill({ color: 0x000000 });
		} else if (nextOverlayAlpha <= 0.01 && previousOverlayAlpha > 0.01) {
			dipOverlay.clear();
		}
	}

	const needsSecondaryDecode =
		Boolean(secondaryVideo && secondarySprite) &&
		blend.incomingAlpha > 0.01 &&
		(isPlaying || shouldRefreshSecondaryTexture);

	return { needsSecondaryDecode };
}