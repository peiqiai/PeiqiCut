import { type MutableRefObject, type RefObject, useCallback, useEffect } from "react";
import { clampHudBubblePreviewZoom } from "@/lib/bubbleCamera/v2/hudBubblePreviewZoom";
import type { PipelineSettings } from "@/lib/bubbleCamera/v2/native/pipeline";

const HUD_WEBCAM_BUBBLE_NATIVE_RESIZE_GUTTER_PX = 14;

function isHudWebcamBubbleNativeResizeGutter(event: {
	clientX: number;
	clientY: number;
}): boolean {
	const gutter = HUD_WEBCAM_BUBBLE_NATIVE_RESIZE_GUTTER_PX;
	return (
		event.clientX < gutter ||
		event.clientY < gutter ||
		event.clientX > window.innerWidth - gutter ||
		event.clientY > window.innerHeight - gutter
	);
}

function isInteractiveBubbleControl(target: EventTarget | null): boolean {
	if (!(target instanceof Element)) {
		return false;
	}
	return Boolean(
		target.closest(
			"button, input, select, textarea, label, [data-hud-bubble-v2-panel], [data-hud-bubble-v2-toggle]",
		),
	);
}

/** Wheel + Ctrl/Meta+click preview zoom on the bubble root (capture), including during composited recording. */
export function useBubblePreviewZoomInput(
	rootRef: RefObject<HTMLDivElement | null>,
	hudBubbleV2SettingsRef: MutableRefObject<PipelineSettings>,
	bumpHudBubbleV2Settings: () => void,
	enabled: boolean,
) {
	const applyPreviewZoomDelta = useCallback(
		(delta: number) => {
			const settings = hudBubbleV2SettingsRef.current;
			settings.previewZoom = clampHudBubblePreviewZoom((settings.previewZoom ?? 1) + delta);
			bumpHudBubbleV2Settings();
			void window.electronAPI?.hudWebcamBubblePipelineSettingsPush?.(
				structuredClone(settings),
			);
		},
		[bumpHudBubbleV2Settings, hudBubbleV2SettingsRef],
	);

	useEffect(() => {
		if (!enabled) {
			return;
		}
		const root = rootRef.current;
		if (!root) {
			return;
		}

		const onWheel = (event: WheelEvent) => {
			if (isInteractiveBubbleControl(event.target)) {
				return;
			}
			if (isHudWebcamBubbleNativeResizeGutter(event)) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			const direction = event.deltaY < 0 ? 1 : event.deltaY > 0 ? -1 : 0;
			if (direction === 0) {
				return;
			}
			const step = event.ctrlKey || event.metaKey ? 0.06 : 0.04;
			applyPreviewZoomDelta(direction * step);
		};

		const onPointerDown = (event: PointerEvent) => {
			if (event.button !== 0) {
				return;
			}
			if (!(event.ctrlKey || event.metaKey)) {
				return;
			}
			if (isInteractiveBubbleControl(event.target)) {
				return;
			}
			if (isHudWebcamBubbleNativeResizeGutter(event)) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			applyPreviewZoomDelta(event.shiftKey ? -0.08 : 0.08);
		};

		root.addEventListener("wheel", onWheel, { passive: false, capture: true });
		root.addEventListener("pointerdown", onPointerDown, { capture: true });
		return () => {
			root.removeEventListener("wheel", onWheel, { capture: true });
			root.removeEventListener("pointerdown", onPointerDown, { capture: true });
		};
	}, [applyPreviewZoomDelta, enabled, rootRef]);
}
