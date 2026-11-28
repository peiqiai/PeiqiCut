import { useEffect, useState } from "react";
import { HudBubbleV2SettingsPanel } from "@/components/launch/HudBubbleV2SettingsPanel";
import { HudInteractionContext } from "@/components/launch/contexts/HudInteractionContext";
import { useHudWebcamBubbleInteractionState } from "@/components/launch/hooks/useHudWebcamBubbleInteractionState";
import { useHudWebcamBubbleCompositedRecording } from "@/components/launch/hooks/useHudWebcamBubbleCompositedRecording";
import { useHudWebcamBubbleWindowInteraction } from "@/components/launch/hooks/useHudWebcamBubbleWindowInteraction";
import { useWebcamPreviewOverlay } from "@/components/launch/hooks/useWebcamPreviewOverlay";
import styles from "./LaunchWindow.module.css";

type HudWebcamBubbleSyncPayload = {
	active: boolean;
	webcamDeviceId?: string;
	recordingSessionActive: boolean;
};

export default function HudWebcamBubbleWindow() {
	const [synced, setSynced] = useState<HudWebcamBubbleSyncPayload | null>(null);

	useEffect(() => {
		return window.electronAPI.onHudWebcamBubbleState?.((payload) => {
			setSynced(payload);
		});
	}, []);

	useEffect(() => {
		window.electronAPI?.hudWebcamBubbleRendererReady?.();
	}, []);

	const active = Boolean(synced?.active);
	const recordingSessionActive = synced?.recordingSessionActive ?? false;

	const {
		recordingWebcamPreviewContainerRef,
		hudBubbleV2Enabled,
		hudBubbleV2SettingsRef,
		hudBubbleV2SettingsRevision,
		bumpHudBubbleV2Settings,
		recordingHudBubbleSessionRef,
	} = useWebcamPreviewOverlay({
		webcamEnabled: active,
		webcamDeviceId: synced?.webcamDeviceId,
		showWebcamControls: false,
		webcamPopoverOpen: false,
		hudOverlayMousePassthroughSupported: true,
		recordingSessionActive,
		hostFloatingBubbleInHud: false,
	});

	const { handleHudMouseEnter, handleHudMouseLeave } = useHudWebcamBubbleInteractionState();
	const { rootRef, handleRootPointerDown, handleRootPointerMove, handleRootPointerUp } =
		useHudWebcamBubbleWindowInteraction();

	useHudWebcamBubbleCompositedRecording({ recordingHudBubbleSessionRef });

	useEffect(() => {
		(
			window as Window & {
				__hudWebcamBubbleGetPipelineSettings?: () => unknown;
			}
		).__hudWebcamBubbleGetPipelineSettings = () => {
			const current = hudBubbleV2SettingsRef.current;
			return current ? structuredClone(current) : null;
		};
		return () => {
			delete (
				window as Window & {
					__hudWebcamBubbleGetPipelineSettings?: () => unknown;
				}
			).__hudWebcamBubbleGetPipelineSettings;
		};
	}, [hudBubbleV2SettingsRef]);

	useEffect(() => {
		return window.electronAPI.onHudWebcamBubblePipelineSettings?.((incoming) => {
			if (!hudBubbleV2SettingsRef.current) {
				return;
			}
			Object.assign(hudBubbleV2SettingsRef.current, incoming);
			bumpHudBubbleV2Settings();
		});
	}, [bumpHudBubbleV2Settings, hudBubbleV2SettingsRef]);

	if (!active) {
		return null;
	}

	return (
		<HudInteractionContext.Provider
			value={{ onMouseEnter: handleHudMouseEnter, onMouseLeave: handleHudMouseLeave }}
		>
			<div className="flex h-full w-full flex-col bg-transparent overflow-visible">
				<div
					ref={rootRef}
					className="relative min-h-0 flex-1 w-full bg-transparent overflow-hidden"
					onPointerDown={handleRootPointerDown}
					onPointerMove={handleRootPointerMove}
					onPointerUp={handleRootPointerUp}
					onPointerCancel={handleRootPointerUp}
				>
				<div
					ref={recordingWebcamPreviewContainerRef}
					className={`${styles.recordingWebcamPreview} ${styles.recordingWebcamPreviewDetachedWindow} ${styles.electronNoDrag} pointer-events-auto`}
				>
					<div className={styles.recordingWebcamPreviewMediaHost} data-bubble-media-host />
					{hudBubbleV2Enabled ? (
						<HudBubbleV2SettingsPanel
							host="bubble-toggle"
							anchorRef={recordingWebcamPreviewContainerRef}
							settingsRef={hudBubbleV2SettingsRef}
							revision={hudBubbleV2SettingsRevision}
							bumpSettings={bumpHudBubbleV2Settings}
							sessionRef={recordingHudBubbleSessionRef}
						/>
					) : null}
				</div>
				</div>
			</div>
		</HudInteractionContext.Provider>
	);
}