import { MinusIcon } from "@phosphor-icons/react";
import { useScopedT } from "@/contexts/I18nContext";
import { Button } from "../ui/button";
import { Separator } from "../ui/separator";
import styles from "./LaunchWindow.module.css";

type ObsRecordingControlsProps = {
	elapsed: number;
	formatTime: (seconds: number) => string;
	stopping?: boolean;
	onStopObsRecording: () => void;
	onHideHud: () => void;
};

export function ObsRecordingControls({
	elapsed,
	formatTime,
	stopping = false,
	onStopObsRecording,
	onHideHud,
}: ObsRecordingControlsProps) {
	const t = useScopedT("launch");

	const requestStop = () => {
		if (stopping) {
			return;
		}
		window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
		onStopObsRecording();
	};

	return (
		<>
			<div className="flex items-center gap-[5px]">
				<div className={`w-[7px] h-[7px] rounded-full bg-[#a855f7] ${styles.recDotBlink}`} />
				<span className="text-[10px] font-bold tracking-[0.06em] text-[#c084fc]">
					{t("recording.obsRec")}
				</span>
			</div>

			<span className="font-mono text-xs font-semibold min-w-[52px] text-center tracking-[0.02em] text-[var(--launch-text)]">
				{formatTime(elapsed)}
			</span>

			<Separator orientation="vertical" className="mx-[5px] h-6" />

			<button
				type="button"
				data-hud-stop-recording
				data-hud-interactive
				disabled={stopping}
				onPointerDown={(event) => {
					if (event.button !== 0) {
						return;
					}
					event.preventDefault();
					event.stopPropagation();
					requestStop();
				}}
				onClick={(event) => {
					event.preventDefault();
					event.stopPropagation();
					requestStop();
				}}
				title={t("recording.stopObs")}
				aria-label={t("recording.stopObs")}
				className={`pointer-events-auto ${styles.recBtn} ${styles.recBtnObs} ${styles.electronNoDrag}`}
			>
				<span className={styles.stopSquare} />
			</button>

			<Button
				variant="ghost"
				size="icon"
				iconSize="lg"
				onClick={onHideHud}
				title={t("recording.hideHud")}
				aria-label={t("recording.hideHud")}
			>
				<MinusIcon size={16} />
			</Button>
		</>
	);
}
