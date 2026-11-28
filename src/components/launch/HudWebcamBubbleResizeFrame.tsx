import {
	HUD_WEBCAM_BUBBLE_RESIZE_HIT_PX,
	type HudWebcamBubbleBounds,
	type HudWebcamBubbleResizeEdge,
	resizeHudWebcamBubbleBounds,
} from "@/lib/hudWebcamBubbleLayout";
import {
	type PointerEvent as ReactPointerEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
} from "react";
import styles from "./HudWebcamBubbleResizeFrame.module.css";

const RESIZE_EDGES: HudWebcamBubbleResizeEdge[] = [
	"n",
	"s",
	"e",
	"w",
	"ne",
	"nw",
	"se",
	"sw",
];

type ResizeGesture = {
	edge: HudWebcamBubbleResizeEdge;
	pointerId: number;
	startX: number;
	startY: number;
	startBounds: HudWebcamBubbleBounds;
};

export function HudWebcamBubbleResizeFrame({ children }: { children: ReactNode }) {
	const gestureRef = useRef<ResizeGesture | null>(null);
	const boundsCacheRef = useRef<HudWebcamBubbleBounds | null>(null);

	useEffect(() => {
		void window.electronAPI?.hudWebcamBubbleGetBounds?.().then((bounds) => {
			if (bounds) {
				boundsCacheRef.current = bounds;
			}
		});
	}, []);

	const applyResize = useCallback((pointerId: number, screenX: number, screenY: number) => {
		const gesture = gestureRef.current;
		if (!gesture || gesture.pointerId !== pointerId) {
			return;
		}
		const deltaX = screenX - gesture.startX;
		const deltaY = screenY - gesture.startY;
		const next = resizeHudWebcamBubbleBounds(
			gesture.startBounds,
			gesture.edge,
			deltaX,
			deltaY,
		);
		boundsCacheRef.current = next;
		window.electronAPI?.hudWebcamBubbleSetBounds?.(next);
	}, []);

	const endGesture = useCallback((pointerId: number) => {
		const gesture = gestureRef.current;
		if (!gesture || gesture.pointerId !== pointerId) {
			return;
		}
		gestureRef.current = null;
		window.electronAPI?.hudWebcamBubbleSetIgnoreMouse?.(true);
	}, []);

	const onEdgePointerDown = useCallback(
		(edge: HudWebcamBubbleResizeEdge, event: ReactPointerEvent<HTMLDivElement>) => {
			if (event.button !== 0) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			window.electronAPI?.hudWebcamBubbleSetIgnoreMouse?.(false);

			const fallbackBounds = boundsCacheRef.current ?? {
				x: 0,
				y: 0,
				width: 400,
				height: 400,
			};

			gestureRef.current = {
				edge,
				pointerId: event.pointerId,
				startX: event.screenX,
				startY: event.screenY,
				startBounds: fallbackBounds,
			};
			event.currentTarget.setPointerCapture(event.pointerId);

			void window.electronAPI?.hudWebcamBubbleGetBounds?.().then((bounds) => {
				const gesture = gestureRef.current;
				if (!gesture || gesture.pointerId !== event.pointerId || !bounds) {
					return;
				}
				gesture.startBounds = bounds;
				boundsCacheRef.current = bounds;
			});
		},
		[],
	);

	const onEdgePointerMove = useCallback(
		(event: ReactPointerEvent<HTMLDivElement>) => {
			const gesture = gestureRef.current;
			if (!gesture || gesture.pointerId !== event.pointerId) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			applyResize(event.pointerId, event.screenX, event.screenY);
		},
		[applyResize],
	);

	const onEdgePointerUp = useCallback(
		(event: ReactPointerEvent<HTMLDivElement>) => {
			endGesture(event.pointerId);
			if (event.currentTarget.hasPointerCapture(event.pointerId)) {
				event.currentTarget.releasePointerCapture(event.pointerId);
			}
		},
		[endGesture],
	);

	return (
		<div
			className={styles.root}
			style={
				{
					"--bubble-resize-hit": `${HUD_WEBCAM_BUBBLE_RESIZE_HIT_PX}px`,
				} as React.CSSProperties
			}
		>
			{children}
			{RESIZE_EDGES.map((edge) => (
				<div
					key={edge}
					className={`${styles.edge} ${styles[`edge_${edge}`]}`}
					data-bubble-resize-edge={edge}
					aria-hidden
					onPointerDown={(event) => onEdgePointerDown(edge, event)}
					onPointerMove={onEdgePointerMove}
					onPointerUp={onEdgePointerUp}
					onPointerCancel={onEdgePointerUp}
				/>
			))}
		</div>
	);
}