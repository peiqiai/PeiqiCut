import { useCallback, useEffect, useRef, useState } from "react";
import { HudBubbleV2SettingsPanel } from "@/components/launch/HudBubbleV2SettingsPanel";
import { createDefaultHudPipelineSettings } from "@/lib/bubbleCamera/v2/defaultPipelineSettings";
import type { PipelineSettings } from "@/lib/bubbleCamera/v2/native/pipeline";

export default function HudWebcamBubbleEffectsPanelWindow() {
	const [open, setOpen] = useState(false);
	const settingsRef = useRef<PipelineSettings>(createDefaultHudPipelineSettings());
	const [revision, setRevision] = useState(0);

	const bumpSettings = useCallback(() => {
		setRevision((value) => value + 1);
		void window.electronAPI.hudWebcamBubblePipelineSettingsPush?.(
			structuredClone(settingsRef.current),
		);
	}, []);

	useEffect(() => {
		return window.electronAPI.onHudWebcamBubbleEffectsPanel?.((payload) => {
			setOpen(Boolean(payload.open));
		});
	}, []);

	useEffect(() => {
		if (!open) {
			return;
		}
		void window.electronAPI.hudWebcamBubblePipelineSettingsPull?.().then((remote) => {
			if (remote && typeof remote === "object") {
				settingsRef.current = remote as PipelineSettings;
				setRevision((value) => value + 1);
			}
		});
	}, [open]);

	useEffect(() => {
		if (!open) {
			return;
		}
		const syncLayout = () => {
			void window.electronAPI.hudWebcamBubbleEffectsPanelLayoutSync?.();
		};
		syncLayout();
		const id = window.setInterval(syncLayout, 200);
		return () => window.clearInterval(id);
	}, [open]);

	if (!open) {
		return null;
	}

	return (
		<div
			className="box-border flex h-full w-full flex-col pointer-events-auto"
			data-hud-interactive
			onPointerDown={(event) => event.stopPropagation()}
		>
			<HudBubbleV2SettingsPanel
				host="hud-detached-overlay"
				anchorRef={{ current: null }}
				settingsRef={settingsRef}
				revision={revision}
				bumpSettings={bumpSettings}
				sessionRef={{ current: null }}
				detachedPlacement={{
					position: "relative",
					inset: 0,
					width: "100%",
					maxHeight: "100%",
					zIndex: 1,
				}}
			/>
		</div>
	);
}