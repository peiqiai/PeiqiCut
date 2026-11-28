import { forwardRef, type ReactNode, useEffect, useState } from "react";
import { useAudioLevelMeter } from "@/hooks/useAudioLevelMeter";
import styles from "./LaunchWindow.module.css";

const RING_RADIUS = 16;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const HudLevelIconButton = forwardRef<
	HTMLButtonElement,
	{
		children: ReactNode;
		levelEnabled: boolean;
		deviceId?: string;
		microphoneNoiseReductionEnabled?: boolean;
		active?: boolean;
		/** When recording, animate the ring even if mic metering is unavailable. */
		captureActive?: boolean;
		/** Pulse the ring when live levels are unavailable (e.g. system audio). */
		syntheticPulse?: boolean;
		title?: string;
		onClick?: () => void;
		disabled?: boolean;
		className?: string;
	}
>(function HudLevelIconButton(
	{
		children,
		levelEnabled,
		deviceId,
		microphoneNoiseReductionEnabled,
		active,
		captureActive = false,
		syntheticPulse = false,
		title,
		onClick,
		disabled,
		className = "",
	},
	ref,
) {
	const { level } = useAudioLevelMeter({
		enabled: levelEnabled,
		deviceId,
		microphoneNoiseReductionEnabled,
	});
	const [pulseLevel, setPulseLevel] = useState(12);

	useEffect(() => {
		if (!syntheticPulse) {
			setPulseLevel(0);
			return;
		}
		let frame = 0;
		let raf = 0;
		const tick = () => {
			frame += 1;
			const wave = (Math.sin(frame / 7) + 1) / 2;
			setPulseLevel(18 + wave * 42);
			raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	}, [syntheticPulse]);

	const meterLevel = levelEnabled ? level : syntheticPulse ? pulseLevel : captureActive ? 28 : 0;
	const displayLevel = Math.max(0, Math.min(100, meterLevel));
	const strokeOffset = RING_CIRCUMFERENCE * (1 - displayLevel / 100);
	const ringVisible = displayLevel > 3 || active;

	return (
		<button
			ref={ref}
			type="button"
			title={title}
			disabled={disabled}
			onClick={onClick}
			className={`${styles.hudLevelIconBtn} ${styles.electronNoDrag} ${active ? styles.ibActive : ""} ${disabled ? "opacity-40" : ""} ${className}`}
		>
			<svg
				className={styles.hudLevelRingSvg}
				viewBox="0 0 40 40"
				aria-hidden
				style={{ opacity: ringVisible ? 0.55 + displayLevel / 220 : 0.2 }}
			>
				<circle
					className={styles.hudLevelRingTrack}
					cx="20"
					cy="20"
					r={RING_RADIUS}
					fill="none"
				/>
				<circle
					className={styles.hudLevelRingMeter}
					cx="20"
					cy="20"
					r={RING_RADIUS}
					fill="none"
					strokeDasharray={RING_CIRCUMFERENCE}
					strokeDashoffset={strokeOffset}
					transform="rotate(-90 20 20)"
				/>
			</svg>
			<span className={styles.hudLevelIconContent}>{children}</span>
		</button>
	);
});