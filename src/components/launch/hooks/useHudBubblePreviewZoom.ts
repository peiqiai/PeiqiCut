import {
	clampHudBubblePreviewZoom,
	HUD_BUBBLE_PREVIEW_ZOOM_MIN,
} from "@/lib/bubbleCamera/v2/hudBubblePreviewZoom";
import type { PipelineSettings } from "@/lib/bubbleCamera/v2/native/pipeline";
import { type RefObject, useLayoutEffect, useRef } from "react";

const WHEEL_SENSITIVITY = 0.0022;

/** Wheel + pinch on the preview container (same binding as pre-composited-recording fresh15). */
export function useHudBubblePreviewZoom({
	containerRef,
	settingsRef,
	bumpSettings,
	enabled,
}: {
	containerRef: RefObject<HTMLElement | null>;
	settingsRef: RefObject<PipelineSettings | null>;
	bumpSettings: () => void;
	enabled: boolean;
}) {
	const pointersRef = useRef(new Map<number, { x: number; y: number }>());
	const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);

	useLayoutEffect(() => {
		if (!enabled) {
			return;
		}
		const element = containerRef.current;
		if (!element) {
			return;
		}

		const applyZoom = (nextZoom: number) => {
			const settings = settingsRef.current;
			if (!settings) {
				return;
			}
			settings.previewZoom = clampHudBubblePreviewZoom(nextZoom);
			bumpSettings();
		};

		const pointerDistance = () => {
			const points = [...pointersRef.current.values()];
			if (points.length < 2) {
				return 0;
			}
			return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
		};

		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			event.stopPropagation();
			const settings = settingsRef.current;
			if (!settings) {
				return;
			}
			const pinchBoost = event.ctrlKey || event.metaKey ? 2.5 : 1;
			const delta = -event.deltaY * WHEEL_SENSITIVITY * pinchBoost;
			applyZoom(settings.previewZoom + delta);
		};

		const onPointerDown = (event: PointerEvent) => {
			pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
			if (pointersRef.current.size === 2) {
				const settings = settingsRef.current;
				pinchRef.current = {
					distance: pointerDistance(),
					zoom: settings?.previewZoom ?? HUD_BUBBLE_PREVIEW_ZOOM_MIN,
				};
			}
		};

		const onPointerMove = (event: PointerEvent) => {
			if (!pointersRef.current.has(event.pointerId)) {
				return;
			}
			pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
			const pinch = pinchRef.current;
			if (!pinch || pointersRef.current.size < 2 || pinch.distance < 8) {
				return;
			}
			const nextDistance = pointerDistance();
			if (nextDistance < 8) {
				return;
			}
			event.preventDefault();
			applyZoom(pinch.zoom * (nextDistance / pinch.distance));
		};

		const clearPointer = (event: PointerEvent) => {
			pointersRef.current.delete(event.pointerId);
			if (pointersRef.current.size < 2) {
				pinchRef.current = null;
			}
		};

		element.addEventListener("wheel", onWheel, { passive: false, capture: true });
		element.addEventListener("pointerdown", onPointerDown, { capture: true });
		element.addEventListener("pointermove", onPointerMove, { capture: true });
		element.addEventListener("pointerup", clearPointer, { capture: true });
		element.addEventListener("pointercancel", clearPointer, { capture: true });

		return () => {
			element.removeEventListener("wheel", onWheel, { capture: true });
			element.removeEventListener("pointerdown", onPointerDown, { capture: true });
			element.removeEventListener("pointermove", onPointerMove, { capture: true });
			element.removeEventListener("pointerup", clearPointer, { capture: true });
			element.removeEventListener("pointercancel", clearPointer, { capture: true });
			pointersRef.current.clear();
			pinchRef.current = null;
		};
	}, [bumpSettings, containerRef, enabled, settingsRef]);
}