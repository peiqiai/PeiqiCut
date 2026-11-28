import {
	MicrophoneSlashIcon,
	SpeakerHighIcon,
	SpeakerXIcon,
	WaveformIcon,
} from "@phosphor-icons/react";
import { useScopedT } from "@/contexts/I18nContext";
import { DropdownItem, HudPopover, MicDeviceRow } from "./PopoverScaffold";
import { useLaunchPopoverCoordinator } from "./LaunchPopoverCoordinator";
import type { DeviceOption } from "./launchPopoverTypes";
import type { ReactElement } from "react";
import styles from "../LaunchWindow.module.css";

const POPOVER_ID = "mic";

export function MicPopover({
	trigger,
	disabled,
	audioManagedByObs = false,
	systemAudioEnabled,
	onToggleSystemAudio,
	microphoneEnabled,
	onDisableMicrophone,
	microphoneNoiseReductionEnabled,
	microphoneNoiseReductionEnvLocked = false,
	onToggleMicrophoneNoiseReduction,
	devices,
	microphoneDeviceId,
	selectedDeviceId,
	onSelectDevice,
}: {
	trigger: ReactElement;
	disabled?: boolean;
	/** When OBS mode is selected, Recordly does not capture desktop/mic audio. */
	audioManagedByObs?: boolean;
	systemAudioEnabled: boolean;
	onToggleSystemAudio: () => void;
	microphoneEnabled: boolean;
	onDisableMicrophone: () => void;
	microphoneNoiseReductionEnabled: boolean;
	microphoneNoiseReductionEnvLocked?: boolean;
	onToggleMicrophoneNoiseReduction: () => void;
	devices: DeviceOption[];
	microphoneDeviceId?: string;
	selectedDeviceId?: string;
	onSelectDevice: (deviceId: string) => void;
}) {
	const t = useScopedT("launch");
	const { isOpen, requestOpen, requestClose } = useLaunchPopoverCoordinator();
	const open = isOpen(POPOVER_ID);

	return (
		<HudPopover
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen) {
					requestClose(POPOVER_ID);
					return;
				}
				if (disabled) {
					return;
				}
				requestOpen(POPOVER_ID);
			}}
			trigger={trigger}
			align="start"
		>
			<div className={styles.ddLabel}>{t("recording.microphone")}</div>
			{audioManagedByObs ? (
				<div className="px-3 py-2 text-xs leading-relaxed text-[var(--launch-text-muted)]">
					<p className="font-semibold text-[var(--launch-text)] mb-1">
						{t("recording.obsAudioReadOnly")}
					</p>
					<p>{t("recording.obsCursorHint")}</p>
				</div>
			) : (
				<>
					<DropdownItem
						icon={
							systemAudioEnabled ? (
								<SpeakerHighIcon size={16} />
							) : (
								<SpeakerXIcon size={16} />
							)
						}
						selected={systemAudioEnabled}
						onClick={onToggleSystemAudio}
					>
						{systemAudioEnabled
							? t("recording.disableSystemAudio")
							: t("recording.enableSystemAudio")}
					</DropdownItem>
					{microphoneEnabled && (
						<>
							<DropdownItem
								icon={<WaveformIcon size={16} />}
								selected={microphoneNoiseReductionEnabled}
								disabled={microphoneNoiseReductionEnvLocked}
								onClick={() => {
									if (microphoneNoiseReductionEnvLocked) {
										return;
									}
									onToggleMicrophoneNoiseReduction();
								}}
							>
								{microphoneNoiseReductionEnabled
									? t("recording.disableMicNoiseReduction")
									: t("recording.enableMicNoiseReduction")}
							</DropdownItem>
							{microphoneNoiseReductionEnvLocked ? (
								<div className="px-3 pb-2 text-[11px] leading-relaxed text-[var(--launch-text-muted)]">
									{t("recording.micNoiseReductionEnvLocked")}
								</div>
							) : (
								<div className="px-3 pb-2 text-[11px] leading-relaxed text-[var(--launch-text-muted)]">
									{t("recording.micNoiseReductionHint")}
								</div>
							)}
							<DropdownItem
								icon={<MicrophoneSlashIcon size={16} />}
								onClick={() => {
									onDisableMicrophone();
									requestClose(POPOVER_ID);
								}}
							>
								{t("recording.turnOffMicrophone")}
							</DropdownItem>
						</>
					)}
					{!microphoneEnabled && (
						<div className="px-3 py-2 text-xs text-[var(--launch-text-muted)]">
							{t("recording.selectMicToEnable")}
						</div>
					)}
					{devices.map((device) => (
						<MicDeviceRow
							key={device.deviceId}
							device={device}
							selected={
								microphoneEnabled &&
								(microphoneDeviceId === device.deviceId ||
									selectedDeviceId === device.deviceId)
							}
							onSelect={() => onSelectDevice(device.deviceId)}
						/>
					))}
					{devices.length === 0 && (
						<div className="text-center text-xs text-[var(--launch-text-muted)] py-4">
							{t("recording.noMicrophonesFound")}
						</div>
					)}
				</>
			)}
		</HudPopover>
	);
}
