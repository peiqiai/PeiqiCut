import type { Span } from "dnd-timeline";
import { type Dispatch, type MutableRefObject, type SetStateAction, useCallback } from "react";
import {
	DEFAULT_WEBCAM_LAYOUT_MODE,
	type EditorEffectSection,
	type WebcamLayoutMode,
	type WebcamLayoutRegion,
	type WebcamLayoutRegionLayoutOverride,
	type WebcamPositionPreset,
} from "../types";

interface UseWebcamLayoutRegionCommandsParams {
	setWebcamLayoutRegions: Dispatch<SetStateAction<WebcamLayoutRegion[]>>;
	selectedWebcamLayoutId: string | null;
	setSelectedWebcamLayoutId: Dispatch<SetStateAction<string | null>>;
	setSelectedZoomId: Dispatch<SetStateAction<string | null>>;
	setSelectedAnnotationId: Dispatch<SetStateAction<string | null>>;
	setSelectedAudioId: Dispatch<SetStateAction<string | null>>;
	setSelectedCaptionId: Dispatch<SetStateAction<string | null>>;
	setSelectedClipId: Dispatch<SetStateAction<string | null>>;
	setActiveEffectSection: Dispatch<SetStateAction<EditorEffectSection>>;
	nextWebcamLayoutIdRef: MutableRefObject<number>;
}

export function useWebcamLayoutRegionCommands({
	setWebcamLayoutRegions,
	selectedWebcamLayoutId,
	setSelectedWebcamLayoutId,
	setSelectedZoomId,
	setSelectedAnnotationId,
	setSelectedAudioId,
	setSelectedCaptionId,
	setSelectedClipId,
	setActiveEffectSection,
	nextWebcamLayoutIdRef,
}: UseWebcamLayoutRegionCommandsParams) {
	const handleSelectWebcamLayout = useCallback(
		(id: string | null) => {
			setSelectedWebcamLayoutId(id);
			if (id) {
				setActiveEffectSection("webcamLayout");
				setSelectedZoomId(null);
				setSelectedAnnotationId(null);
				setSelectedAudioId(null);
				setSelectedCaptionId(null);
				setSelectedClipId(null);
			} else {
				setActiveEffectSection((section) =>
					section === "webcamLayout" ? "webcam" : section,
				);
			}
		},
		[
			setActiveEffectSection,
			setSelectedAnnotationId,
			setSelectedAudioId,
			setSelectedCaptionId,
			setSelectedClipId,
			setSelectedWebcamLayoutId,
			setSelectedZoomId,
		],
	);

	const handleWebcamLayoutAdded = useCallback(
		(span: Span) => {
			const id = `webcam-layout-${nextWebcamLayoutIdRef.current++}`;
			const newRegion: WebcamLayoutRegion = {
				id,
				startMs: Math.round(span.start),
				endMs: Math.round(span.end),
				mode: DEFAULT_WEBCAM_LAYOUT_MODE,
			};
			setWebcamLayoutRegions((current) => [...current, newRegion]);
			handleSelectWebcamLayout(id);
		},
		[handleSelectWebcamLayout, nextWebcamLayoutIdRef, setWebcamLayoutRegions],
	);

	const handleWebcamLayoutSpanChange = useCallback(
		(id: string, span: Span) => {
			setWebcamLayoutRegions((current) =>
				current.map((region) =>
					region.id === id
						? {
								...region,
								startMs: Math.round(span.start),
								endMs: Math.round(span.end),
							}
						: region,
				),
			);
		},
		[setWebcamLayoutRegions],
	);

	const handleWebcamLayoutDelete = useCallback(
		(id: string) => {
			setWebcamLayoutRegions((current) => current.filter((region) => region.id !== id));
			if (selectedWebcamLayoutId === id) {
				handleSelectWebcamLayout(null);
			}
		},
		[handleSelectWebcamLayout, selectedWebcamLayoutId, setWebcamLayoutRegions],
	);

	const handleWebcamLayoutModeChange = useCallback(
		(mode: WebcamLayoutMode) => {
			if (!selectedWebcamLayoutId) return;
			setWebcamLayoutRegions((current) =>
				current.map((region) =>
					region.id === selectedWebcamLayoutId ? { ...region, mode } : region,
				),
			);
		},
		[selectedWebcamLayoutId, setWebcamLayoutRegions],
	);

	const patchSelectedLayout = useCallback(
		(patch: WebcamLayoutRegionLayoutOverride) => {
			if (!selectedWebcamLayoutId) return;
			setWebcamLayoutRegions((current) =>
				current.map((region) => {
					if (region.id !== selectedWebcamLayoutId) {
						return region;
					}
					const nextLayout = { ...(region.layout ?? {}), ...patch };
					return { ...region, layout: nextLayout };
				}),
			);
		},
		[selectedWebcamLayoutId, setWebcamLayoutRegions],
	);

	const handleWebcamLayoutPositionPresetChange = useCallback(
		(preset: WebcamPositionPreset) => {
			patchSelectedLayout({ positionPreset: preset });
		},
		[patchSelectedLayout],
	);

	const handleWebcamLayoutPositionChange = useCallback(
		(positionX: number, positionY: number) => {
			patchSelectedLayout({
				positionPreset: "custom",
				positionX,
				positionY,
			});
		},
		[patchSelectedLayout],
	);

	const handleWebcamLayoutSizeChange = useCallback(
		(size: number) => {
			patchSelectedLayout({ size, width: size, height: size });
		},
		[patchSelectedLayout],
	);

	const handleWebcamLayoutWidthChange = useCallback(
		(width: number) => {
			patchSelectedLayout({ width });
		},
		[patchSelectedLayout],
	);

	const handleWebcamLayoutHeightChange = useCallback(
		(height: number) => {
			patchSelectedLayout({ height });
		},
		[patchSelectedLayout],
	);

	return {
		handleSelectWebcamLayout,
		handleWebcamLayoutAdded,
		handleWebcamLayoutSpanChange,
		handleWebcamLayoutDelete,
		handleWebcamLayoutModeChange,
		handleWebcamLayoutPositionPresetChange,
		handleWebcamLayoutPositionChange,
		handleWebcamLayoutSizeChange,
		handleWebcamLayoutWidthChange,
		handleWebcamLayoutHeightChange,
	};
}