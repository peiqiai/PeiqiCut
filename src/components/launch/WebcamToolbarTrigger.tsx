import {
	Children,
	cloneElement,
	forwardRef,
	isValidElement,
	type ButtonHTMLAttributes,
	type ReactElement,
	type ReactNode,
} from "react";
import styles from "./LaunchWindow.module.css";

export const WebcamToolbarTrigger = forwardRef<
	HTMLButtonElement,
	{
		webcamEnabled: boolean;
		showToolbarPip?: boolean;
		setToolbarWebcamPreviewNode: (node: HTMLVideoElement | null) => void;
		children: ReactNode;
	} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">
>(function WebcamToolbarTrigger(
	{
		webcamEnabled,
		showToolbarPip = true,
		setToolbarWebcamPreviewNode,
		children,
		className,
		...triggerProps
	},
	ref,
) {
	const child = Children.only(children);
	const trigger =
		isValidElement(child) && typeof child.type !== "string"
			? (cloneElement(child as ReactElement<{ className?: string; ref?: unknown }>, {
					...triggerProps,
					ref,
					className: [child.props.className, styles.electronNoDrag, className]
						.filter(Boolean)
						.join(" "),
				}) as ReactElement)
			: child;

	return (
		<div className={`${styles.webcamToolbarTriggerWrap} ${styles.electronNoDrag}`}>
			{webcamEnabled && showToolbarPip ? (
				<span className={styles.webcamToolbarPip} aria-hidden>
					<video
						ref={setToolbarWebcamPreviewNode}
						muted
						playsInline
						className={styles.webcamToolbarPipVideo}
						style={{ transform: "scaleX(-1)" }}
					/>
				</span>
			) : null}
			{trigger}
		</div>
	);
});