import { type RefObject, useEffect } from "react";
import { matchesShortcut } from "@/lib/shortcuts";
import type { TimelineShortcutBindings, TimelineTool } from "../core/timelineTypes";
import { resolveDeleteSelectionTarget } from "./utils/timelineSelectionUtils";

function isUnmodifiedLetterKey(e: KeyboardEvent): boolean {
	if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) {
		return false;
	}
	return e.key.length === 1;
}

interface UseTimelineKeyboardShortcutsParams {
	isMac: boolean;
	keyShortcuts: TimelineShortcutBindings;
	isTimelineFocusedRef: RefObject<boolean>;
	activeTimelineToolRef: RefObject<TimelineTool>;
	setActiveTimelineTool: (tool: TimelineTool) => void;
	hasAnyZoomBlocks: boolean;
	activateSelectAllZooms: () => void;
	annotationCount: number;
	selectedKeyframeId: string | null;
	selectedZoomId: string | null;
	selectedWebcamLayoutId?: string | null;
	selectedClipId?: string | null;
	selectedAnnotationId?: string | null;
	selectedAudioId?: string | null;
	selectedCaptionId?: string | null;
	selectAllBlocksActive: boolean;
	addKeyframe: () => void;
	handleAddZoom: () => void;
	handleSplitClip: () => void;
	handleAddAnnotation: () => void;
	deleteSelectedKeyframe: () => void;
	deleteSelectedZoom: () => void;
	deleteSelectedWebcamLayout: () => void;
	deleteSelectedClip: () => void;
	deleteSelectedAnnotation: () => void;
	deleteSelectedAudio: () => void;
	deleteSelectedCaption: () => void;
	cycleAnnotationsAtCurrentTime: (backward?: boolean) => boolean;
}

export function useTimelineKeyboardShortcuts({
	isMac,
	keyShortcuts,
	isTimelineFocusedRef,
	activeTimelineToolRef,
	setActiveTimelineTool,
	hasAnyZoomBlocks,
	activateSelectAllZooms,
	annotationCount,
	selectedKeyframeId,
	selectedZoomId,
	selectedWebcamLayoutId = null,
	selectedClipId,
	selectedAnnotationId,
	selectedAudioId,
	selectedCaptionId,
	selectAllBlocksActive,
	addKeyframe,
	handleAddZoom,
	handleSplitClip,
	handleAddAnnotation,
	deleteSelectedKeyframe,
	deleteSelectedZoom,
	deleteSelectedWebcamLayout,
	deleteSelectedClip,
	deleteSelectedAnnotation,
	deleteSelectedAudio,
	deleteSelectedCaption,
	cycleAnnotationsAtCurrentTime,
}: UseTimelineKeyboardShortcutsParams) {
	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			const eventTarget = e.target;
			if (
				eventTarget instanceof HTMLInputElement ||
				eventTarget instanceof HTMLTextAreaElement ||
				eventTarget instanceof HTMLSelectElement ||
				(eventTarget instanceof HTMLElement && eventTarget.isContentEditable)
			) {
				return;
			}

			const timelineFocused = isTimelineFocusedRef.current;

			if (timelineFocused) {
				if (matchesShortcut(e, { key: "a", ctrl: true }, isMac)) {
					if (!hasAnyZoomBlocks) {
						return;
					}
					e.preventDefault();
					activateSelectAllZooms();
					return;
				}

				if (isUnmodifiedLetterKey(e) && e.key.toLowerCase() === "a") {
					e.preventDefault();
					setActiveTimelineTool("select");
					return;
				}

				if (isUnmodifiedLetterKey(e) && e.key.toLowerCase() === "b") {
					e.preventDefault();
					if (activeTimelineToolRef.current === "blade") {
						handleSplitClip();
					} else {
						setActiveTimelineTool("blade");
					}
					return;
				}

				if (matchesShortcut(e, keyShortcuts.addKeyframe, isMac)) addKeyframe();
				if (matchesShortcut(e, keyShortcuts.addZoom, isMac)) handleAddZoom();
				const splitBinding = keyShortcuts.splitClip;
				if (
					matchesShortcut(e, splitBinding, isMac) &&
					splitBinding.key.toLowerCase() !== "b"
				) {
					handleSplitClip();
				}
				if (matchesShortcut(e, keyShortcuts.addAnnotation, isMac)) {
					handleAddAnnotation();
				}

				if (e.key === "Tab" && annotationCount > 0) {
					if (cycleAnnotationsAtCurrentTime(e.shiftKey)) {
						e.preventDefault();
					}
				}
			}

			// Deleting a selected item does not require timeline focus: clicking the
			// preview or the settings panel used to swallow Delete silently. Text
			// fields are already excluded above.
			if (
				e.key === "Delete" ||
				e.key === "Backspace" ||
				matchesShortcut(e, keyShortcuts.deleteSelected, isMac)
			) {
				const target = resolveDeleteSelectionTarget({
					selectAllBlocksActive,
					selectedKeyframeId,
					selectedZoomId,
					selectedWebcamLayoutId,
					selectedClipId,
					selectedAnnotationId,
					selectedAudioId,
					selectedCaptionId,
				});
				if (target !== "none") {
					e.preventDefault();
				}
				if (target === "keyframe") {
					deleteSelectedKeyframe();
				} else if (target === "zoom") {
					deleteSelectedZoom();
				} else if (target === "webcamLayout") {
					deleteSelectedWebcamLayout();
				} else if (target === "clip") {
					deleteSelectedClip();
				} else if (target === "annotation") {
					deleteSelectedAnnotation();
				} else if (target === "audio") {
					deleteSelectedAudio();
				} else if (target === "caption") {
					deleteSelectedCaption();
				}
			}
		};

		// Capture phase: Radix panels and the timeline's own handlers call
		// stopPropagation() on keydown, which used to swallow Delete before this
		// window listener ever saw it. Inputs are excluded inside the handler.
		window.addEventListener("keydown", handleKeyDown, true);
		return () => window.removeEventListener("keydown", handleKeyDown, true);
	}, [
		activeTimelineToolRef,
		activateSelectAllZooms,
		addKeyframe,
		annotationCount,
		cycleAnnotationsAtCurrentTime,
		deleteSelectedAnnotation,
		deleteSelectedAudio,
		deleteSelectedCaption,
		deleteSelectedClip,
		deleteSelectedKeyframe,
		deleteSelectedZoom,
		handleAddAnnotation,
		handleAddZoom,
		handleSplitClip,
		hasAnyZoomBlocks,
		isMac,
		isTimelineFocusedRef,
		keyShortcuts,
		selectAllBlocksActive,
		selectedAnnotationId,
		selectedAudioId,
		selectedCaptionId,
		selectedClipId,
		selectedKeyframeId,
		selectedZoomId,
		setActiveTimelineTool,
	]);
}