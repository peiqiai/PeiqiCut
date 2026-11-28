import { GaugeIcon, MonitorIcon } from "@phosphor-icons/react";
import type { ReactElement } from "react";
import { useScopedT } from "@/contexts/I18nContext";
import {
	CAPTURE_FPS_OPTIONS,
	CAPTURE_RESOLUTION_PRESETS,
	fpsToCapturePreferences,
	type CaptureFpsOption,
	type CaptureResolutionPreset,
} from "@/lib/recording/captureSettings";
import styles from "./LaunchWindow.module.css";
import { DropdownItem, HudPopover } from "./popovers/PopoverScaffold";
import { useLaunchPopoverCoordinator } from "./popovers/LaunchPopoverCoordinator";

const RESOLUTION_POPOVER = "capture-resolution";
const FPS_POPOVER = "capture-fps";

type CaptureSettingsControlsProps = {
	disabled?: boolean;
	resolutionPreset: CaptureResolutionPreset;
	captureFps: CaptureFpsOption;
	onChange: (next: {
		captureResolutionPreset: CaptureResolutionPreset;
		captureQualityPreset: "quality" | "performance";
		captureMaxFps: number;
	}) => void;
};

export function CaptureSettingsControls({
	disabled = false,
	resolutionPreset,
	captureFps,
	onChange,
}: CaptureSettingsControlsProps) {
	const t = useScopedT("launch");
	const { isOpen, requestOpen, requestClose } = useLaunchPopoverCoordinator();

	const resolutionLabel = t(`recording.captureResolution_${resolutionPreset}`);
	const fpsLabel = t("recording.captureFpsValue", undefined, { fps: captureFps });

	const applyResolution = (preset: CaptureResolutionPreset) => {
		const fpsPrefs = fpsToCapturePreferences(captureFps);
		onChange({
			captureResolutionPreset: preset,
			...fpsPrefs,
		});
		requestClose(RESOLUTION_POPOVER);
	};

	const applyFps = (fps: CaptureFpsOption) => {
		onChange({
			captureResolutionPreset: resolutionPreset,
			...fpsToCapturePreferences(fps),
		});
		requestClose(FPS_POPOVER);
	};

	const resolutionTrigger = (
		<button
			type="button"
			disabled={disabled}
			className={`${styles.captureSettingChip} ${disabled ? "opacity-40" : ""}`}
			title={t("recording.captureResolution")}
		>
			<MonitorIcon size={14} />
			<span>{resolutionLabel}</span>
		</button>
	);

	const fpsTrigger = (
		<button
			type="button"
			disabled={disabled}
			className={`${styles.captureSettingChip} ${disabled ? "opacity-40" : ""}`}
			title={t("recording.captureFps")}
		>
			<GaugeIcon size={14} />
			<span>{fpsLabel}</span>
		</button>
	);

	return (
		<div className={`${styles.captureSettingsGroup} ${styles.electronNoDrag}`}>
			<HudPopover
				open={isOpen(RESOLUTION_POPOVER)}
				onOpenChange={(next) => {
					if (disabled) return;
					if (!next) {
						requestClose(RESOLUTION_POPOVER);
						return;
					}
					requestOpen(RESOLUTION_POPOVER);
				}}
				trigger={resolutionTrigger as ReactElement}
				align="center"
			>
				<div className={styles.ddLabel}>{t("recording.captureResolution")}</div>
				{CAPTURE_RESOLUTION_PRESETS.map((preset) => (
					<DropdownItem
						key={preset}
						icon={<MonitorIcon size={16} />}
						selected={resolutionPreset === preset}
						onClick={() => applyResolution(preset)}
					>
						{t(`recording.captureResolution_${preset}`)}
					</DropdownItem>
				))}
			</HudPopover>

			<HudPopover
				open={isOpen(FPS_POPOVER)}
				onOpenChange={(next) => {
					if (disabled) return;
					if (!next) {
						requestClose(FPS_POPOVER);
						return;
					}
					requestOpen(FPS_POPOVER);
				}}
				trigger={fpsTrigger as ReactElement}
				align="center"
			>
				<div className={styles.ddLabel}>{t("recording.captureFps")}</div>
				{CAPTURE_FPS_OPTIONS.map((fps) => (
					<DropdownItem
						key={fps}
						icon={<GaugeIcon size={16} />}
						selected={captureFps === fps}
						onClick={() => applyFps(fps)}
					>
						{t("recording.captureFpsValue", undefined, { fps })}
					</DropdownItem>
				))}
			</HudPopover>
		</div>
	);
}