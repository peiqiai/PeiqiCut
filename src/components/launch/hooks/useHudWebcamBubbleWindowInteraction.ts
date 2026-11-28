import type { MutableRefObject, PointerEvent } from "react";
import { useCallback, useEffect, useRef } from "react";

const EDGE_HIT_PX = 12;
const MOVE_THRESHOLD_PX = 6;
/** 1px floor — invalid HWND only; no user-facing min/max. */
const MIN_VALID_PX = 1;

type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

type WindowBounds = { x: number; y: number; width: number; height: number };

type InteractionGesture =
	| {
			mode: "resize";
			pointerId: number;
			edge: ResizeEdge;
			lastScreenX: number;
			lastScreenY: number;
			origin: WindowBounds;
			boundsReady: boolean;
			aspectRatio: number;
	  }
	| {
			mode: "move";
			pointerId: number;
			startScreenX: number;
			startScreenY: number;
			origin: WindowBounds;
			dragging: boolean;
	  };

function isInteractivePanelControl(target: EventTarget | null): boolean {
	if (!(target instanceof Element)) {
		return false;
	}
	return Boolean(
		target.closest(
			"button, input, label, select, textarea, a, [data-hud-bubble-v2-toggle]",
		),
	);
}

function isInCenterMoveRegion(clientX: number, clientY: number): boolean {
	return (
		clientX >= EDGE_HIT_PX &&
		clientY >= EDGE_HIT_PX &&
		clientX <= window.innerWidth - EDGE_HIT_PX &&
		clientY <= window.innerHeight - EDGE_HIT_PX
	);
}

function hitResizeEdge(clientX: number, clientY: number): ResizeEdge | null {
	const width = window.innerWidth;
	const height = window.innerHeight;
	const left = clientX < EDGE_HIT_PX;
	const right = clientX > width - EDGE_HIT_PX;
	const top = clientY < EDGE_HIT_PX;
	const bottom = clientY > height - EDGE_HIT_PX;
	if (top && left) return "nw";
	if (top && right) return "ne";
	if (bottom && left) return "sw";
	if (bottom && right) return "se";
	if (top) return "n";
	if (bottom) return "s";
	if (left) return "w";
	if (right) return "e";
	return null;
}

function normalizeSize(value: number): number {
	return Math.max(MIN_VALID_PX, Math.round(value));
}

/** Per-edge resize: each dragged axis changes independently. */
function resizeIndependentByDelta(
	edge: ResizeEdge,
	origin: WindowBounds,
	dx: number,
	dy: number,
): WindowBounds {
	let { x, y, width, height } = origin;

	if (edge.includes("e")) {
		width = normalizeSize(width + dx);
	}
	if (edge.includes("w")) {
		const nextWidth = normalizeSize(width - dx);
		x += width - nextWidth;
		width = nextWidth;
	}
	if (edge.includes("s")) {
		height = normalizeSize(height + dy);
	}
	if (edge.includes("n")) {
		const nextHeight = normalizeSize(height - dy);
		y += height - nextHeight;
		height = nextHeight;
	}

	return { x: Math.round(x), y: Math.round(y), width, height };
}

/** Shift+drag: keep aspect ratio from gesture start, anchor opposite edges. */
function resizeProportionalByDelta(
	edge: ResizeEdge,
	origin: WindowBounds,
	dx: number,
	dy: number,
	aspectRatio: number,
): WindowBounds {
	const movesEast = edge.includes("e");
	const movesWest = edge.includes("w");
	const movesSouth = edge.includes("s");
	const movesNorth = edge.includes("n");
	const isCorner =
		(movesEast || movesWest) && (movesSouth || movesNorth);

	let candW = origin.width;
	let candH = origin.height;
	if (movesEast) candW = origin.width + dx;
	if (movesWest) candW = origin.width - dx;
	if (movesSouth) candH = origin.height + dy;
	if (movesNorth) candH = origin.height - dy;

	let width: number;
	let height: number;

	if (isCorner) {
		const scale = Math.max(candW / origin.width, candH / origin.height);
		width = normalizeSize(origin.width * scale);
		height = normalizeSize(origin.height * scale);
	} else if (movesEast || movesWest) {
		width = normalizeSize(candW);
		height = normalizeSize(width / aspectRatio);
	} else {
		height = normalizeSize(candH);
		width = normalizeSize(height * aspectRatio);
	}

	let x = origin.x;
	let y = origin.y;

	if (isCorner) {
		if (movesWest) x = origin.x + origin.width - width;
		if (movesNorth) y = origin.y + origin.height - height;
	} else {
		if (movesWest) {
			x = origin.x + origin.width - width;
			y = origin.y + Math.round((origin.height - height) / 2);
		} else if (movesEast) {
			y = origin.y + Math.round((origin.height - height) / 2);
		} else if (movesNorth) {
			y = origin.y + origin.height - height;
			x = origin.x + Math.round((origin.width - width) / 2);
		} else if (movesSouth) {
			x = origin.x + Math.round((origin.width - width) / 2);
		}
	}

	return { x: Math.round(x), y: Math.round(y), width, height };
}

function resizeByPointerDelta(
	edge: ResizeEdge,
	origin: WindowBounds,
	dx: number,
	dy: number,
	proportional: boolean,
	aspectRatio: number,
): WindowBounds {
	if (proportional) {
		return resizeProportionalByDelta(edge, origin, dx, dy, aspectRatio);
	}
	return resizeIndependentByDelta(edge, origin, dx, dy);
}

function syncWindowBoundsFallback(): WindowBounds {
	return {
		x: 0,
		y: 0,
		width: window.innerWidth,
		height: window.innerHeight,
	};
}

function isShiftResizeModifier(
	event: Pick<PointerEvent, "shiftKey" | "getModifierState">,
	shiftHeldRef: MutableRefObject<boolean>,
): boolean {
	return (
		event.getModifierState("Shift") ||
		event.shiftKey ||
		shiftHeldRef.current
	);
}

export function useHudWebcamBubbleWindowInteraction() {
	const gestureRef = useRef<InteractionGesture | null>(null);
	const rootRef = useRef<HTMLDivElement | null>(null);
	const shiftHeldRef = useRef(false);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Shift") {
				shiftHeldRef.current = true;
			}
		};
		const onKeyUp = (event: KeyboardEvent) => {
			if (event.key === "Shift") {
				shiftHeldRef.current = false;
			}
		};
		const onBlur = () => {
			shiftHeldRef.current = false;
		};
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", onBlur);
		};
	}, []);

	const finishGesture = useCallback((event: PointerEvent<HTMLDivElement>) => {
		const gesture = gestureRef.current;
		if (!gesture || gesture.pointerId !== event.pointerId) {
			return;
		}
		if (gesture.mode === "move" && gesture.dragging) {
			window.electronAPI?.hudWebcamBubbleMoveEnd?.();
		} else if (gesture.mode === "resize") {
			window.electronAPI?.hudWebcamBubbleResizeEnd?.(gesture.origin);
		}
		const root = rootRef.current ?? event.currentTarget;
		if (root.hasPointerCapture(event.pointerId)) {
			root.releasePointerCapture(event.pointerId);
		}
		gestureRef.current = null;
	}, []);

	const applyResizeStep = useCallback(
		(
			gesture: Extract<InteractionGesture, { mode: "resize" }>,
			screenX: number,
			screenY: number,
			proportional: boolean,
		) => {
			const dx = screenX - gesture.lastScreenX;
			const dy = screenY - gesture.lastScreenY;
			if (dx === 0 && dy === 0) {
				return;
			}
			const next = resizeByPointerDelta(
				gesture.edge,
				gesture.origin,
				dx,
				dy,
				proportional,
				gesture.aspectRatio,
			);
			gesture.origin = next;
			gesture.lastScreenX = screenX;
			gesture.lastScreenY = screenY;
			window.electronAPI?.hudWebcamBubbleSetBounds?.(next);
		},
		[],
	);

	const handleRootPointerDown = useCallback(
		(event: PointerEvent<HTMLDivElement>) => {
			if (event.button !== 0) {
				return;
			}

			const edge = hitResizeEdge(event.clientX, event.clientY);
			if (edge) {
				event.preventDefault();
				event.stopPropagation();
				shiftHeldRef.current = event.getModifierState("Shift") || event.shiftKey;
				const root = rootRef.current ?? event.currentTarget;
				root.setPointerCapture(event.pointerId);

				const gesture: InteractionGesture = {
					mode: "resize",
					pointerId: event.pointerId,
					edge,
					lastScreenX: event.screenX,
					lastScreenY: event.screenY,
					origin: syncWindowBoundsFallback(),
					boundsReady: false,
					aspectRatio: 1,
				};
				gestureRef.current = gesture;
				void window.electronAPI?.hudWebcamBubbleGetBounds?.().then((bounds) => {
					const active = gestureRef.current;
					if (
						!active ||
						active.mode !== "resize" ||
						active.pointerId !== event.pointerId ||
						!bounds
					) {
						return;
					}
					active.origin = bounds;
					active.aspectRatio =
						bounds.height > 0 ? bounds.width / bounds.height : 1;
					active.boundsReady = true;
				});
				return;
			}

			if (isInteractivePanelControl(event.target) || !isInCenterMoveRegion(event.clientX, event.clientY)) {
				return;
			}

			const gesture: InteractionGesture = {
				mode: "move",
				pointerId: event.pointerId,
				startScreenX: event.screenX,
				startScreenY: event.screenY,
				origin: syncWindowBoundsFallback(),
				dragging: false,
			};
			gestureRef.current = gesture;
			void window.electronAPI?.hudWebcamBubbleGetBounds?.().then((bounds) => {
				const active = gestureRef.current;
				if (!active || active.mode !== "move" || active.pointerId !== event.pointerId || !bounds) {
					return;
				}
				active.origin = bounds;
			});
		},
		[],
	);

	const handleRootPointerMove = useCallback(
		(event: PointerEvent<HTMLDivElement>) => {
			const gesture = gestureRef.current;
			if (!gesture || gesture.pointerId !== event.pointerId) {
				return;
			}

			if (gesture.mode === "resize") {
				if (!gesture.boundsReady) {
					return;
				}
				event.preventDefault();
				applyResizeStep(
					gesture,
					event.screenX,
					event.screenY,
					isShiftResizeModifier(event, shiftHeldRef),
				);
				return;
			}

			const dx = event.screenX - gesture.startScreenX;
			const dy = event.screenY - gesture.startScreenY;
			if (!gesture.dragging && Math.hypot(dx, dy) < MOVE_THRESHOLD_PX) {
				return;
			}
			const root = rootRef.current ?? event.currentTarget;
			if (!gesture.dragging) {
				gesture.dragging = true;
				event.preventDefault();
				root.setPointerCapture(event.pointerId);
				window.electronAPI?.hudWebcamBubbleMoveBegin?.();
			}
			window.electronAPI?.hudWebcamBubbleSetBounds?.({
				x: gesture.origin.x + dx,
				y: gesture.origin.y + dy,
			});
		},
		[applyResizeStep],
	);

	const handleRootPointerUp = useCallback(
		(event: PointerEvent<HTMLDivElement>) => {
			finishGesture(event);
		},
		[finishGesture],
	);

	return {
		rootRef,
		handleRootPointerDown,
		handleRootPointerMove,
		handleRootPointerUp,
	};
}