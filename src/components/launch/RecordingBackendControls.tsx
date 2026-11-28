import { RecordIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useScopedT } from "@/contexts/I18nContext";
import styles from "./LaunchWindow.module.css";

export type RecordingBackend = "recordly" | "obs";

type RecordingBackendControlsProps = {
	backend: RecordingBackend;
	onBackendChange: (backend: RecordingBackend) => void;
	captureSettings: ReactNode;
	countdownActive: boolean;
	canStartRecordly: boolean;
	onStartRecordly: () => void;
	onStartObs: () => void;
	onNeedSource: () => void;
	/** Same toolbar record button becomes stop while OBS is recording. */
	obsRecording?: boolean;
	obsStopping?: boolean;
	obsElapsed?: number;
	formatObsTime?: (seconds: number) => string;
	onStopObs?: () => void;
	/** Recordly native capture: stay on this toolbar while recording. */
	recordlyRecording?: boolean;
	recordlyElapsed?: number;
	formatRecordlyTime?: (seconds: number) => string;
	onStopRecordly?: () => void;
};

export function RecordingBackendControls({
	backend,
	onBackendChange,
	captureSettings,
	countdownActive,
	canStartRecordly,
	onStartRecordly,
	onStartObs,
	onNeedSource,
	obsRecording = false,
	obsStopping = false,
	obsElapsed = 0,
	formatObsTime,
	onStopObs,
	recordlyRecording = false,
	recordlyElapsed = 0,
	formatRecordlyTime,
	onStopRecordly,
}: RecordingBackendControlsProps) {
	const t = useScopedT("launch");

	const sessionActive = obsRecording || obsStopping || recordlyRecording;

	const audioHint =
		backend === "obs" ? t("recording.obsAudioHint") : t("recording.recordlyAudioHint");

	const startRecording = () => {
		if (backend === "obs") {
			onStartObs();
			return;
		}
		if (canStartRecordly) {
			onStartRecordly();
			return;
		}
		onNeedSource();
	};

	const recordTitle =
		backend === "obs" ? t("recording.recordObs") : t("recording.recordRecordly");

	const stopObsTitle = t("recording.stopObs");
	const stopRecordlyTitle = t("recording.stop");

	return (
		<div className={`${styles.recordingBackendGroup} ${styles.electronNoDrag}`}>
			<div className={styles.recordingBackendRow}>
				{captureSettings}

				{sessionActive ? (
					<span
						className={`font-mono text-xs font-semibold min-w-[52px] text-center tracking-[0.02em] ${
							recordlyRecording ? "text-[var(--launch-text)]" : "text-[#c084fc]"
						}`}
					>
						{recordlyRecording
							? formatRecordlyTime
								? formatRecordlyTime(recordlyElapsed)
								: "00:00"
							: formatObsTime
								? formatObsTime(obsElapsed)
								: "00:00"}
					</span>
				) : (
					<div
						className={styles.recordingBackendSegment}
						role="group"
						aria-label={t("recording.recordingBackend")}
					>
						<button
							type="button"
							className={`${styles.recordingBackendOption} ${
								backend === "recordly" ? styles.recordingBackendOptionSelected : ""
							}`}
							onClick={() => onBackendChange("recordly")}
							title={t("recording.recordlyAudioHint")}
						>
							{t("recording.backendRecordly")}
						</button>
						<button
							type="button"
							className={`${styles.recordingBackendOption} ${
								backend === "obs" ? styles.recordingBackendOptionSelected : ""
							}`}
							onClick={() => onBackendChange("obs")}
							title={`${t("recording.obsAudioHint")} ${t("recording.obsCursorHint")}`}
						>
							{t("recording.backendObs")}
						</button>
					</div>
				)}

				{recordlyRecording ? (
					<button
						type="button"
						data-hud-stop-recording
						data-hud-interactive
						className={`pointer-events-auto ${styles.recBtn} ${styles.electronNoDrag}`}
						onPointerDown={(event) => {
							if (event.button !== 0) {
								return;
							}
							event.preventDefault();
							event.stopPropagation();
							window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
							onStopRecordly?.();
						}}
						onClick={(event) => {
							event.preventDefault();
							event.stopPropagation();
							window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
							onStopRecordly?.();
						}}
						title={stopRecordlyTitle}
						aria-label={stopRecordlyTitle}
					>
						<span className={styles.stopSquare} />
					</button>
				) : obsRecording || obsStopping ? (
					<button
						type="button"
						data-hud-stop-recording
						data-hud-interactive
						disabled={obsStopping}
						className={`pointer-events-auto ${styles.recBtn} ${styles.recBtnObs} ${styles.electronNoDrag}`}
						onPointerDown={(event) => {
							if (event.button !== 0 || obsStopping) {
								return;
							}
							event.preventDefault();
							event.stopPropagation();
							window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
							onStopObs?.();
						}}
						onClick={(event) => {
							event.preventDefault();
							event.stopPropagation();
							if (obsStopping) {
								return;
							}
							window.electronAPI?.hudOverlaySetIgnoreMouse?.(false);
							onStopObs?.();
						}}
						title={stopObsTitle}
						aria-label={stopObsTitle}
					>
						<span className={styles.stopSquare} />
					</button>
				) : backend === "recordly" ? (
					<button
						type="button"
						className={styles.recBtn}
						onClick={startRecording}
						disabled={countdownActive}
						title={recordTitle}
						aria-label={recordTitle}
					>
						<div className={styles.recDot} />
					</button>
				) : (
					<button
						type="button"
						className={`${styles.recBtn} ${styles.recBtnObs}`}
						onClick={startRecording}
						disabled={countdownActive}
						title={`${recordTitle}. ${t("recording.obsCursorHint")}`}
						aria-label={recordTitle}
					>
						<RecordIcon size={20} weight="fill" className="text-white" />
					</button>
				)}
			</div>
			{!obsStopping ? (
				<p
					className={styles.recordingBackendAudioHint}
					title={backend === "obs" ? t("recording.obsCursorHint") : undefined}
				>
					{recordlyRecording
						? t("recording.rec")
						: obsRecording
							? t("recording.obsRec")
							: audioHint}
				</p>
			) : null}
		</div>
	);
}
