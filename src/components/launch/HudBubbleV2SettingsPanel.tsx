import {
	applyHudBubblePipelineBackground,
	type HudBubbleCameraSession,
} from "@/lib/bubbleCamera/v2/hudBubbleCameraSession";
import {
	hudBubbleZoomFactorToSlider,
	hudBubbleZoomSliderToFactor,
} from "@/lib/bubbleCamera/v2/hudBubblePreviewZoom";
import type { BackgroundMode, KeyerMode, PipelineSettings } from "@/lib/bubbleCamera/v2/native/pipeline";
import type { CSSProperties, PointerEvent, RefObject } from "react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./HudBubbleV2SettingsPanel.module.css";

type TabId = "beauty" | "shape" | "makeup" | "background";

const FILTER_LABELS = ["原图", "冷白", "奶油", "复古", "胶片", "黑白"] as const;

const SHAPE_SLIDERS = [
	{ key: "slim", label: "窄脸" },
	{ key: "bigEye", label: "大眼" },
	{ key: "pupil", label: "瞳孔" },
	{ key: "noseSlim", label: "瘦鼻" },
	{ key: "noseWing", label: "鼻翼" },
	{ key: "mouthWidth", label: "嘴宽" },
	{ key: "mouthShape", label: "嘴型" },
	{ key: "smile", label: "微笑" },
	{ key: "chin", label: "下巴" },
	{ key: "smallFace", label: "小脸" },
	{ key: "smallHead", label: "小头" },
	{ key: "forehead", label: "额头" },
	{ key: "eyeSpacing", label: "眼距" },
	{ key: "lipUpper", label: "上唇" },
	{ key: "lipLower", label: "下唇" },
	{ key: "philtrum", label: "人中" },
	{ key: "brow", label: "眉高" },
] as const;

const MAKEUP_SLIDERS = [
	{ key: "lipstick", label: "口红" },
	{ key: "blush", label: "腮红" },
	{ key: "teeth", label: "白牙" },
	{ key: "darkCircle", label: "黑眼圈" },
	{ key: "nasolabial", label: "法令纹" },
	{ key: "contour", label: "立体" },
	{ key: "eyeBright", label: "亮眼" },
	{ key: "matte", label: "去油光" },
	{ key: "browTint", label: "画眉" },
	{ key: "lens", label: "美瞳" },
] as const;

const BG_MODES: { value: BackgroundMode; label: string }[] = [
	{ value: "none", label: "原背景" },
	{ value: "blur", label: "虚化" },
	{ value: "color", label: "纯色" },
	{ value: "image", label: "图片" },
	{ value: "video", label: "视频" },
	{ value: "transparent", label: "透明" },
];

function stopBubbleDrag(event: PointerEvent) {
	event.stopPropagation();
}

export type HudBubbleV2SettingsPanelHost = "inline-hud" | "bubble-toggle" | "hud-detached-overlay";

function SliderRow({
	label,
	value,
	onChange,
}: {
	label: string;
	value: number;
	onChange: (value: number) => void;
}) {
	return (
		<label className={styles.row}>
			<span className={styles.rowLabel}>{label}</span>
			<input
				type="range"
				min={0}
				max={100}
				value={value}
				className={styles.range}
				onChange={(event) => onChange(Number(event.target.value))}
			/>
			<span className={styles.rowValue}>{value}</span>
		</label>
	);
}

export function HudBubbleV2SettingsPanel({
	host = "inline-hud",
	anchorRef,
	settingsRef,
	revision,
	bumpSettings,
	sessionRef,
	detachedPlacement,
}: {
	host?: HudBubbleV2SettingsPanelHost;
	anchorRef: RefObject<HTMLDivElement | null>;
	settingsRef: RefObject<PipelineSettings>;
	revision: number;
	bumpSettings: () => void;
	sessionRef: RefObject<HudBubbleCameraSession | null>;
	detachedPlacement?: CSSProperties | null;
}) {
	const [open, setOpen] = useState(host === "inline-hud");
	const [tab, setTab] = useState<TabId>("beauty");
	const [panelPlacement, setPanelPlacement] = useState<CSSProperties | null>(null);
	const toggleRef = useRef<HTMLButtonElement | null>(null);
	const bgVideoRef = useRef<HTMLVideoElement | null>(null);

	const settings = settingsRef.current;
	void revision;

	useLayoutEffect(() => {
		if (host !== "bubble-toggle") {
			return;
		}
		window.electronAPI?.hudWebcamBubbleEffectsPanelOpen?.(open);
		return () => {
			window.electronAPI?.hudWebcamBubbleEffectsPanelOpen?.(false);
		};
	}, [host, open]);

	useLayoutEffect(() => {
		if (host !== "inline-hud" || !open) {
			setPanelPlacement(null);
			return;
		}

		let rafId = 0;
		let lastPlacementKey = "";

		const updatePlacement = () => {
			if (!anchorRef.current) {
				lastPlacementKey = "";
				setPanelPlacement(null);
				return;
			}
			const rect = anchorRef.current.getBoundingClientRect();
			const placementKey = `${rect.left.toFixed(2)}:${rect.top.toFixed(2)}:${rect.right.toFixed(2)}:${rect.bottom.toFixed(2)}:${window.innerWidth}:${window.innerHeight}`;
			if (placementKey === lastPlacementKey) {
				return;
			}
			lastPlacementKey = placementKey;
			setPanelPlacement({
				position: "fixed",
				left: rect.left,
				width: rect.width,
				bottom: window.innerHeight - rect.top + 8,
				maxHeight: "min(320px, 56vh)",
				zIndex: 12000,
			});
		};

		const schedulePlacement = () => {
			rafId = window.requestAnimationFrame(() => {
				updatePlacement();
				schedulePlacement();
			});
		};
		updatePlacement();
		schedulePlacement();
		window.addEventListener("resize", updatePlacement);
		return () => {
			window.cancelAnimationFrame(rafId);
			window.removeEventListener("resize", updatePlacement);
		};
	}, [anchorRef, host, open]);

	const patchBeauty = useCallback(
		(key: keyof PipelineSettings["beauty"], value: number | boolean | string) => {
			if (!settingsRef.current) {
				return;
			}
			// @ts-expect-error indexed beauty fields
			settingsRef.current.beauty[key] = value;
			bumpSettings();
		},
		[bumpSettings, settingsRef],
	);

	const patchBackground = useCallback(
		(key: keyof PipelineSettings["background"], value: string | number | boolean) => {
			if (!settingsRef.current) {
				return;
			}
			// @ts-expect-error indexed background fields
			settingsRef.current.background[key] = value;
			bumpSettings();
		},
		[bumpSettings, settingsRef],
	);

	const syncBackgroundImage = useCallback(
		(dataUrl: string) => {
			patchBackground("image", dataUrl);
			if (sessionRef.current) {
				applyHudBubblePipelineBackground(sessionRef.current, dataUrl);
			}
		},
		[patchBackground, sessionRef],
	);

	const onPickBackgroundImage = useCallback(
		(file: File | undefined) => {
			if (!file) {
				return;
			}
			const reader = new FileReader();
			reader.onload = () => {
				if (typeof reader.result === "string") {
					patchBackground("mode", "image");
					syncBackgroundImage(reader.result);
				}
			};
			reader.readAsDataURL(file);
		},
		[patchBackground, syncBackgroundImage],
	);

	const onPickBackgroundVideo = useCallback(
		(file: File | undefined) => {
			if (!file) {
				return;
			}
			const url = URL.createObjectURL(file);
			if (sessionRef.current) {
				let video = bgVideoRef.current;
				if (!video) {
					video = document.createElement("video");
					video.muted = true;
					video.playsInline = true;
					bgVideoRef.current = video;
				}
				video.src = url;
				void video.play().catch(() => undefined);
				if (!settingsRef.current) {
					return;
				}
				settingsRef.current.background.video = url;
				patchBackground("mode", "video");
				sessionRef.current.pipeline.setBackgroundVideo(video);
				bumpSettings();
				return;
			}
			const reader = new FileReader();
			reader.onload = () => {
				if (typeof reader.result !== "string" || !settingsRef.current) {
					return;
				}
				settingsRef.current.background.video = reader.result;
				patchBackground("mode", "video");
				bumpSettings();
			};
			reader.readAsDataURL(file);
		},
		[bumpSettings, patchBackground, sessionRef, settingsRef],
	);

	const tabs = useMemo(
		() =>
			[
				{ id: "beauty" as const, label: "美颜" },
				{ id: "shape" as const, label: "塑形" },
				{ id: "makeup" as const, label: "妆容" },
				{ id: "background" as const, label: "背景" },
			] as const,
		[],
	);

	if (!settings) {
		return null;
	}

	const showPreviewZoom = host !== "bubble-toggle";

	const panelBody = (
		<>
			<div className={styles.tabs}>
						{tabs.map((item) => (
							<button
								key={item.id}
								type="button"
								className={tab === item.id ? styles.tabActive : styles.tab}
								onClick={() => setTab(item.id)}
							>
								{item.label}
							</button>
						))}
					</div>
					<div className={styles.body}>
						{showPreviewZoom ? (
							<>
								<SliderRow
									label="画面缩放"
									value={hudBubbleZoomFactorToSlider(settings.previewZoom ?? 1)}
									onChange={(value) => {
										if (!settingsRef.current) {
											return;
										}
										settingsRef.current.previewZoom = hudBubbleZoomSliderToFactor(value);
										bumpSettings();
									}}
								/>
								<span className={styles.rowHint}>
									{(settings.previewZoom ?? 1).toFixed(2)}× · 滚轮 / Ctrl+滚轮 / 双指捏合
								</span>
							</>
						) : null}
						{tab === "beauty" ? (
							<>
								<label className={styles.checkRow}>
									<input
										type="checkbox"
										checked={settings.beauty.enabled}
										onChange={(event) => patchBeauty("enabled", event.target.checked)}
									/>
									启用美颜
								</label>
								<SliderRow
									label="磨皮"
									value={settings.beauty.smooth}
									onChange={(value) => patchBeauty("smooth", value)}
								/>
								<SliderRow
									label="美白"
									value={settings.beauty.whiten}
									onChange={(value) => patchBeauty("whiten", value)}
								/>
								<SliderRow
									label="红润"
									value={settings.beauty.rosy}
									onChange={(value) => patchBeauty("rosy", value)}
								/>
								<label className={styles.row}>
									<span className={styles.rowLabel}>全局滤镜</span>
									<select
										className={styles.select}
										value={settings.filter}
										onChange={(event) => {
											if (!settingsRef.current) {
												return;
											}
											settingsRef.current.filter = Number(event.target.value);
											bumpSettings();
										}}
									>
										{FILTER_LABELS.map((label, index) => (
											<option key={label} value={index}>
												{label}
											</option>
										))}
									</select>
								</label>
								<SliderRow
									label="滤镜强度"
									value={settings.filterStrength}
									onChange={(value) => {
										if (!settingsRef.current) {
											return;
										}
										settingsRef.current.filterStrength = value;
										bumpSettings();
									}}
								/>
							</>
						) : null}
						{tab === "shape"
							? SHAPE_SLIDERS.map((item) => (
									<SliderRow
										key={item.key}
										label={item.label}
										value={settings.beauty[item.key]}
										onChange={(value) => patchBeauty(item.key, value)}
									/>
								))
							: null}
						{tab === "makeup"
							? MAKEUP_SLIDERS.map((item) => (
									<SliderRow
										key={item.key}
										label={item.label}
										value={settings.beauty[item.key]}
										onChange={(value) => patchBeauty(item.key, value)}
									/>
								))
							: null}
						{tab === "background" ? (
							<>
								<label className={styles.row}>
									<span className={styles.rowLabel}>抠像</span>
									<select
										className={styles.select}
										value={settings.background.keyer}
										onChange={(event) =>
											patchBackground("keyer", event.target.value as KeyerMode)
										}
									>
										<option value="ai">AI 分割</option>
										<option value="chroma">绿幕色键</option>
									</select>
								</label>
								<label className={styles.row}>
									<span className={styles.rowLabel}>背景模式</span>
									<select
										className={styles.select}
										value={settings.background.mode}
										onChange={(event) =>
											patchBackground("mode", event.target.value as BackgroundMode)
										}
									>
										{BG_MODES.map((mode) => (
											<option key={mode.value} value={mode.value}>
												{mode.label}
											</option>
										))}
									</select>
								</label>
								<SliderRow
									label="背景虚化"
									value={settings.background.blur}
									onChange={(value) => patchBackground("blur", value)}
								/>
								<SliderRow
									label="边缘羽化"
									value={settings.background.feather}
									onChange={(value) => patchBackground("feather", value)}
								/>
								{settings.background.keyer === "chroma" ? (
									<>
										<SliderRow
											label="绿幕容差"
											value={settings.background.tolerance}
											onChange={(value) => patchBackground("tolerance", value)}
										/>
										<label className={styles.row}>
											<span className={styles.rowLabel}>键色</span>
											<input
												type="color"
												value={settings.background.keyColor}
												className={styles.color}
												onChange={(event) => patchBackground("keyColor", event.target.value)}
											/>
										</label>
										<label className={styles.checkRow}>
											<input
												type="checkbox"
												checked={settings.background.despill}
												onChange={(event) => patchBackground("despill", event.target.checked)}
											/>
											去溢色
										</label>
									</>
								) : (
									<label className={styles.checkRow}>
										<input
											type="checkbox"
											checked={settings.background.refineEdges}
											onChange={(event) =>
												patchBackground("refineEdges", event.target.checked)
											}
										/>
										AI 边缘细化
									</label>
								)}
								<label className={styles.row}>
									<span className={styles.rowLabel}>底色</span>
									<input
										type="color"
										value={settings.background.color}
										className={styles.color}
										onChange={(event) => patchBackground("color", event.target.value)}
									/>
								</label>
								<label className={styles.fileRow}>
									<span>背景图片</span>
									<input
										type="file"
										accept="image/*"
										onChange={(event) => onPickBackgroundImage(event.target.files?.[0])}
									/>
								</label>
								<label className={styles.fileRow}>
									<span>背景视频</span>
									<input
										type="file"
										accept="video/*"
										onChange={(event) => onPickBackgroundVideo(event.target.files?.[0])}
									/>
								</label>
							</>
						) : null}
					</div>
		</>
	);

	if (host === "bubble-toggle") {
		return (
			<div
				className={`${styles.root} pointer-events-auto`}
				data-hud-interactive
				onPointerDown={stopBubbleDrag}
			>
				<button
					ref={toggleRef}
					type="button"
					className={styles.toggle}
					data-hud-bubble-v2-toggle
					title="美颜 / 抠像 / 背景 / 缩放"
					onClick={() =>
						setOpen((value) => {
							const next = !value;
							window.electronAPI?.hudWebcamBubbleEffectsPanelOpen?.(next);
							return next;
						})
					}
				>
					{open ? "收起" : "特效"}
				</button>
			</div>
		);
	}

	if (host === "hud-detached-overlay" && detachedPlacement) {
		return (
			<div
				className={styles.panelPortaled}
				data-hud-interactive
				data-hud-bubble-v2-panel
				style={detachedPlacement}
				onPointerDown={stopBubbleDrag}
			>
				{panelBody}
			</div>
		);
	}

	return (
		<div className={styles.root} data-hud-interactive onPointerDown={stopBubbleDrag}>
			<button
				ref={toggleRef}
				type="button"
				className={styles.toggle}
				data-hud-bubble-v2-toggle
				title="美颜 / 抠像 / 背景 / 缩放"
				onClick={() => setOpen((value) => !value)}
			>
				{open ? "收起" : "特效"}
			</button>
			{open && panelPlacement
				? createPortal(
						<div
							className={styles.panelPortaled}
							data-hud-interactive
							data-hud-bubble-v2-panel
							style={panelPlacement}
							onPointerDown={stopBubbleDrag}
						>
							{panelBody}
						</div>,
						document.body,
					)
				: null}
		</div>
	);
}