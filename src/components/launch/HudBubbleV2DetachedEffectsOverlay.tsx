import type { CSSProperties } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HudBubbleV2SettingsPanel } from "@/components/launch/HudBubbleV2SettingsPanel";
import { createDefaultHudPipelineSettings } from "@/lib/bubbleCamera/v2/defaultPipelineSettings";
import type { PipelineSettings } from "@/lib/bubbleCamera/v2/native/pipeline";

type EffectsPanelPayload = {
	open: boolean;
	bubbleBounds: { x: number; y: number; width: number; height: number } | null;
	hudBounds: { x: number; y: number; width: number; height: number };
};

/** Gap between bubble window top (screen) and panel bottom edge — dropdown above bubble. */
const PANEL_GAP_ABOVE_BUBBLE_PX = 8;

function placementFromPayload(payload: EffectsPanelPayload): CSSProperties | null {
	if (!payload.open || !payload.bubbleBounds) {
		return null;
	}
	const bubble = payload.bubbleBounds;
	const hud = payload.hudBounds;
	const panelWidth = Math.min(320, Math.max(220, bubble.width));
	const panelScreenLeft = bubble.x + (bubble.width - panelWidth) / 2;
	const panelScreenBottom = bubble.y - PANEL_GAP_ABOVE_BUBBLE_PX;
	const left = panelScreenLeft - hud.x;
	const bottom = hud.y + hud.height - panelScreenBottom;
	return {
		position: "fixed",
		left: Math.round(left),
		width: panelWidth,
		bottom: Math.round(bottom),
		maxHeight: "min(320px, 56vh)",
		zIndex: 12000,
	};
}

export function HudBubbleV2DetachedEffectsOverlay() {
	const [payload, setPayload] = useState<EffectsPanelPayload | null>(null);
	const settingsRef = useRef<PipelineSettings>(createDefaultHudPipelineSettings());
	const [revision, setRevision] = useState(0);
	const bumpSettings = useCallback(() => {
		setRevision((value) => value + 1);
		void window.electronAPI.hudWebcamBubblePipelineSettingsPush?.(
			structuredClone(settingsRef.current),
		);
	}, []);

	useEffect(() => {
		return window.electronAPI.onHudWebcamBubbleEffectsPanel?.((next) => {
			setPayload(next);
		});
	}, []);

	useEffect(() => {
		if (!payload?.open) {
			return;
		}
		void window.electronAPI.hudWebcamBubblePipelineSettingsPull?.().then((remote) => {
			if (remote && typeof remote === "object") {
				settingsRef.current = remote as PipelineSettings;
				setRevision((value) => value + 1);
			}
		});
	}, [payload?.open]);

	useEffect(() => {
		if (!payload?.open) {
			return;
		}
		const syncLayout = () => {
			void window.electronAPI.hudWebcamBubbleEffectsPanelLayoutSync?.();
		};
		syncLayout();
		const id = window.setInterval(syncLayout, 200);
		return () => window.clearInterval(id);
	}, [payload?.open]);

	const placement = payload ? placementFromPayload(payload) : null;
	const open = Boolean(payload?.open && placement);

	if (!open || !placement) {
		return null;
	}

	return createPortal(
		<div data-hud-interactive onPointerDown={(e) => e.stopPropagation()}>
			<HudBubbleV2SettingsPanel
				host="hud-detached-overlay"
				anchorRef={{ current: null }}
				settingsRef={settingsRef}
				revision={revision}
				bumpSettings={bumpSettings}
				sessionRef={{ current: null }}
				detachedPlacement={placement}
			/>
		</div>,
		document.body,
	);
}