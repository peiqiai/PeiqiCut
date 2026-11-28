import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, globalShortcut, ipcMain } from "electron";
import {
	shouldHideHudFromDisplayCapture,
	supportsHudCaptureProtection,
} from "../src/lib/hudCaptureProtection";
import { reassertPeiqiCameraCaptureProtection } from "./peiqiCamera/peiqiCameraWindow";
import { USER_DATA_PATH } from "./appPaths";
import {
	getHudOverlayWindowBounds,
	resizeHudOverlayFallbackBounds,
	shouldExpandHudOverlayFallback,
	applyHudUserPositionToBounds,
	clampHudWindowPositionToWorkArea,
	isHudOverlayCompactWindow,
} from "./hudOverlayBounds";
import { getHudOverlayTaskbarOptions } from "./hudOverlayWindowOptions";
import {
	clampHudWebcamBubbleBounds,
	defaultHudWebcamBubbleBounds,
	type HudWebcamBubbleRectangle,
} from "./hudWebcamBubbleLayout";
import { getPackagedRendererBaseUrl } from "./rendererServer";

const electronWindowsDir = path.dirname(fileURLToPath(import.meta.url));
const nodeRequire = createRequire(import.meta.url);

const APP_ROOT = path.join(electronWindowsDir, "..");
const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
const RENDERER_DIST = path.join(APP_ROOT, "dist");
const WINDOW_ICON_FILENAME =
	process.platform === "darwin" ? "recordlymac-512.png" : "recordly-512.png";
const WINDOW_ICON_PATH = path.join(
	process.env.VITE_PUBLIC || RENDERER_DIST,
	"app-icons",
	WINDOW_ICON_FILENAME,
);

let hudOverlayWindow: BrowserWindow | null = null;
let hudOverlayHiddenFromCapture = true;
let hudOverlayCaptureProtectionLoaded = false;
let hudOverlayFallbackExpanded = false;
let hudOverlayIgnoringMouse = true;
let hudOverlaySourceSelectionActive = false;
let hudOverlayMouseReassertTimer: NodeJS.Timeout | null = null;
let hudOverlayRecordingActive = false;
let hudOverlayWebcamPreviewVisible = false;
/** Compact HUD is 160px tall; toolbar popovers open upward and need extra height. */
let hudOverlayToolbarMenuLifted = false;


function hudOverlayBoundsEqual(
	a: Electron.Rectangle,
	b: Electron.Rectangle,
): boolean {
	return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

let hudUserPosition: { x: number; y: number } | null = null;
let hudDragOffset: { x: number; y: number } | null = null;
let hudDragLastCursor: { x: number; y: number } | null = null;
let hudDragFixedSize: { width: number; height: number } | null = null;
let countdownWindow: BrowserWindow | null = null;
let updateToastWindow: BrowserWindow | null = null;
let hudWasVisibleBeforeUpdateToast = false;

const HUD_OVERLAY_SETTINGS_FILE = path.join(USER_DATA_PATH, "hud-overlay-settings.json");
const HUD_EDGE_MARGIN_DIP = 16;
const UPDATE_TOAST_WIDTH = 420;
const UPDATE_TOAST_HEIGHT = 172;

function getEditorWindowQuery(): Record<string, string> {
	const query: Record<string, string> = {
		windowType: "editor",
	};

	if (process.env.RECORDLY_DEV_OPEN_RECORDING_INPUT) {
		query.devOpenInput = process.env.RECORDLY_DEV_OPEN_RECORDING_INPUT;
	}
	if (process.env.RECORDLY_DEV_OPEN_RECORDING_WEBCAM) {
		query.devOpenWebcam = process.env.RECORDLY_DEV_OPEN_RECORDING_WEBCAM;
	}

	if (process.env.RECORDLY_SMOKE_EXPORT === "1") {
		query.smokeExport = "1";
		if (process.env.RECORDLY_SMOKE_EXPORT_INPUT) {
			query.smokeInput = process.env.RECORDLY_SMOKE_EXPORT_INPUT;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_OUTPUT) {
			query.smokeOutput = process.env.RECORDLY_SMOKE_EXPORT_OUTPUT;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_USE_NATIVE === "1") {
			query.smokeUseNativeExport = "1";
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_ENCODING_MODE) {
			query.smokeEncodingMode = process.env.RECORDLY_SMOKE_EXPORT_ENCODING_MODE;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_SHADOW_INTENSITY) {
			query.smokeShadowIntensity = process.env.RECORDLY_SMOKE_EXPORT_SHADOW_INTENSITY;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_WEBCAM_INPUT) {
			query.smokeWebcamInput = process.env.RECORDLY_SMOKE_EXPORT_WEBCAM_INPUT;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_WEBCAM_SHADOW) {
			query.smokeWebcamShadow = process.env.RECORDLY_SMOKE_EXPORT_WEBCAM_SHADOW;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_WEBCAM_SIZE) {
			query.smokeWebcamSize = process.env.RECORDLY_SMOKE_EXPORT_WEBCAM_SIZE;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_PIPELINE) {
			query.smokePipelineModel = process.env.RECORDLY_SMOKE_EXPORT_PIPELINE;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_BACKEND) {
			query.smokeBackendPreference = process.env.RECORDLY_SMOKE_EXPORT_BACKEND;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_RENDER_BACKEND) {
			query.smokeRenderBackend = process.env.RECORDLY_SMOKE_EXPORT_RENDER_BACKEND;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_MAX_ENCODE_QUEUE) {
			query.smokeMaxEncodeQueue = process.env.RECORDLY_SMOKE_EXPORT_MAX_ENCODE_QUEUE;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_MAX_DECODE_QUEUE) {
			query.smokeMaxDecodeQueue = process.env.RECORDLY_SMOKE_EXPORT_MAX_DECODE_QUEUE;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_MAX_PENDING_FRAMES) {
			query.smokeMaxPendingFrames = process.env.RECORDLY_SMOKE_EXPORT_MAX_PENDING_FRAMES;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_PROJECT) {
			query.smokeProject = process.env.RECORDLY_SMOKE_EXPORT_PROJECT;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_QUALITY) {
			query.smokeQuality = process.env.RECORDLY_SMOKE_EXPORT_QUALITY;
		}
		if (process.env.RECORDLY_SMOKE_EXPORT_FPS) {
			query.smokeFps = process.env.RECORDLY_SMOKE_EXPORT_FPS;
		}
	}

	return query;
}

export function isHudOverlayMousePassthroughSupported(): boolean {
	return process.platform !== "linux";
}

function loadHudOverlayCaptureProtectionSetting(): boolean {
	if (hudOverlayCaptureProtectionLoaded) {
		return hudOverlayHiddenFromCapture;
	}

	hudOverlayCaptureProtectionLoaded = true;

	try {
		if (!fs.existsSync(HUD_OVERLAY_SETTINGS_FILE)) {
			return hudOverlayHiddenFromCapture;
		}

		const raw = fs.readFileSync(HUD_OVERLAY_SETTINGS_FILE, "utf-8");
		const parsed = JSON.parse(raw) as { hiddenFromCapture?: unknown };
		if (typeof parsed.hiddenFromCapture === "boolean") {
			hudOverlayHiddenFromCapture = parsed.hiddenFromCapture;
		}
	} catch {
		// Ignore settings read failures and fall back to defaults.
	}

	return hudOverlayHiddenFromCapture;
}

export function getHudOverlayCaptureProtectionEnabled(): boolean {
	return shouldHideHudFromDisplayCapture(
		loadHudOverlayCaptureProtectionSetting(),
		hudOverlayRecordingActive,
	);
}

function applyHudOverlayCaptureProtectionToWindow(
	hud: BrowserWindow,
	hiddenFromCapture: boolean,
): void {
	if (!supportsHudCaptureProtection(process.platform)) {
		return;
	}

	const enabled = shouldHideHudFromDisplayCapture(hiddenFromCapture, hudOverlayRecordingActive);

	try {
		hud.setContentProtection(enabled);
	} catch (error) {
		console.warn("Failed to apply HUD capture protection:", error);
	}
}

export function reassertHudOverlayCaptureProtection(): boolean {
	const enabled = loadHudOverlayCaptureProtectionSetting();
	const hud = getHudOverlayWindow();
	if (!hud) {
		reassertPeiqiCameraCaptureProtection();
		return enabled;
	}

	applyHudOverlayCaptureProtectionToWindow(hud, enabled);
	const bubble = getHudWebcamBubbleWindow();
	if (bubble) {
		applyHudOverlayCaptureProtectionToWindow(bubble, enabled);
	}
	reassertPeiqiCameraCaptureProtection();

	return enabled;
}

function persistHudOverlayCaptureProtectionSetting(enabled: boolean): void {
	try {
		fs.writeFileSync(
			HUD_OVERLAY_SETTINGS_FILE,
			JSON.stringify({ hiddenFromCapture: enabled }, null, 2),
			"utf-8",
		);
	} catch {
		// Ignore settings write failures and keep runtime state working.
	}
}

function getScreen() {
	if (!app.isReady()) {
		throw new Error(
			"getScreen() called before app is ready. Ensure all screen access happens after app.whenReady().",
		);
	}
	return nodeRequire("electron").screen as typeof import("electron").screen;
}

function getHudOverlayDisplay() {
	const hudWindow = getHudOverlayWindow();
	if (hudWindow) {
		return getScreen().getDisplayMatching(hudWindow.getBounds());
	}
	return getScreen().getPrimaryDisplay();
}

function isHudOverlayFallbackExpanded(): boolean {
	if (isHudOverlayCompactWindow()) {
		return false;
	}
	return (
		hudOverlayToolbarMenuLifted ||
		shouldExpandHudOverlayFallback({
			fallbackExpanded: hudOverlayFallbackExpanded,
			recordingActive: hudOverlayRecordingActive,
			webcamPreviewVisible: hudOverlayWebcamPreviewVisible,
		})
	);
}

function isHudOverlayToolbarMenuFloating(): boolean {
	return isHudOverlayCompactWindow() && hudOverlayToolbarMenuLifted;
}

function applyHudOverlayToolbarMenuLift(visible: boolean) {
	hudOverlayToolbarMenuLifted = Boolean(visible);
	if (
		!hudOverlayWindow ||
		hudOverlayWindow.isDestroyed() ||
		!isHudOverlayCompactWindow()
	) {
		return;
	}
	const { workArea } = getHudOverlayDisplay();
	const currentBounds = hudOverlayWindow.getBounds();
	const nextBounds = resizeHudOverlayFallbackBounds(
		workArea,
		currentBounds,
		isHudOverlayFallbackExpanded(),
		isHudOverlayToolbarMenuFloating(),
	);
	const boundsChanged = !hudOverlayBoundsEqual(currentBounds, nextBounds);
	if (boundsChanged) {
		hudOverlayWindow.setBounds(nextBounds, false);
		positionUpdateToastWindow();
	}
	const bubble = getHudWebcamBubbleWindow();
	if (bubble && !bubble.isDestroyed() && bubble.isVisible()) {
		if (hudOverlayToolbarMenuLifted) {
			bubble.setAlwaysOnTop(false);
		} else {
			bubble.setAlwaysOnTop(true, "floating");
			if (hudOverlayWindow.isVisible()) {
				hudOverlayWindow.moveTop();
			}
		}
	}
}

function getHudOverlayBounds() {
	const { workArea } = getHudOverlayDisplay();
	const fallbackExpanded = isHudOverlayFallbackExpanded();
	const menuFloating = isHudOverlayToolbarMenuFloating();
	const base = getHudOverlayWindowBounds(
		workArea,
		isHudOverlayMousePassthroughSupported() && !isHudOverlayCompactWindow(),
		fallbackExpanded,
		menuFloating,
	);
	return applyHudUserPositionToBounds(base, workArea, hudUserPosition);
}

function applyHudOverlayBounds() {
	if (!hudOverlayWindow || hudOverlayWindow.isDestroyed()) {
		return;
	}
	hudOverlayWindow.setBounds(getHudOverlayBounds(), false);

	positionUpdateToastWindow();
	if (!hudOverlayWindow.isVisible()) {
		return;
	}
	hudOverlayWindow.moveTop();
}

function getUpdateToastBounds() {
	const hudWindow = getHudOverlayWindow();
	if (hudWindow) {
		const hudBounds = hudWindow.getBounds();
		const display = getScreen().getDisplayMatching(hudBounds);
		const { workArea } = display;
		const x = Math.round(workArea.x + (workArea.width - UPDATE_TOAST_WIDTH) / 2);
		const y = Math.round(
			workArea.y + workArea.height - UPDATE_TOAST_HEIGHT - HUD_EDGE_MARGIN_DIP,
		);

		return {
			x,
			y,
			width: UPDATE_TOAST_WIDTH,
			height: UPDATE_TOAST_HEIGHT,
		};
	}

	const primaryDisplay = getScreen().getPrimaryDisplay();
	const { workArea } = primaryDisplay;
	return {
		x: Math.round(workArea.x + (workArea.width - UPDATE_TOAST_WIDTH) / 2),
		y: Math.round(workArea.y + workArea.height - UPDATE_TOAST_HEIGHT - HUD_EDGE_MARGIN_DIP),
		width: UPDATE_TOAST_WIDTH,
		height: UPDATE_TOAST_HEIGHT,
	};
}

function positionUpdateToastWindow() {
	if (!updateToastWindow || updateToastWindow.isDestroyed()) {
		return;
	}

	updateToastWindow.setBounds(getUpdateToastBounds(), false);
	updateToastWindow.moveTop();
}

function setHudOverlayFallbackExpanded(expanded: boolean) {
	if (hudOverlayRecordingActive) {
		hudOverlayFallbackExpanded = false;
		return;
	}

	hudOverlayFallbackExpanded = expanded;
	if (
		!hudOverlayWindow ||
		hudOverlayWindow.isDestroyed() ||
		(isHudOverlayMousePassthroughSupported() && !isHudOverlayCompactWindow())
	) {
		return;
	}

	const { workArea } = getHudOverlayDisplay();
	const nextBounds = resizeHudOverlayFallbackBounds(
		workArea,
		hudOverlayWindow.getBounds(),
		isHudOverlayFallbackExpanded(),
	);
	hudOverlayWindow.setBounds(nextBounds, false);
	positionUpdateToastWindow();
	if (hudOverlayWindow.isVisible()) {
		hudOverlayWindow.moveTop();
	}
}

function shouldLockHudOverlayPassthrough(): boolean {
	return hudOverlayRecordingActive || hudOverlayWebcamPreviewVisible;
}

function setHudOverlayMousePassthrough(ignore: boolean) {
	hudOverlayIgnoringMouse = hudOverlaySourceSelectionActive ? true : ignore;

	if (hudOverlayMouseReassertTimer) {
		clearTimeout(hudOverlayMouseReassertTimer);
		hudOverlayMouseReassertTimer = null;
	}

	if (!hudOverlayWindow || hudOverlayWindow.isDestroyed()) {
		return;
	}

	if (!isHudOverlayMousePassthroughSupported() || isHudOverlayCompactWindow()) {
		if (process.platform !== "linux" && !isHudOverlayCompactWindow()) {
			setHudOverlayFallbackExpanded(!ignore);
		}
		if (isHudOverlayCompactWindow()) {
			if (ignore) {
				hudOverlayWindow.setIgnoreMouseEvents(true, { forward: true });
			} else {
				hudOverlayWindow.setIgnoreMouseEvents(false);
			}
			return;
		}
		hudOverlayWindow.setIgnoreMouseEvents(false);
		return;
	}

	// While locked, stay in forward passthrough when click-through; still allow
	// ignore=false so stop/toolbar buttons can receive real clicks on Win32.
	if (ignore || !shouldLockHudOverlayPassthrough()) {
		if (ignore) {
			hudOverlayWindow.setIgnoreMouseEvents(true, { forward: true });
			return;
		}
	}

	hudOverlayWindow.setIgnoreMouseEvents(false);
}

ipcMain.on("hud-overlay-set-ignore-mouse", (_event, ignore: boolean) => {
	setHudOverlayMousePassthrough(Boolean(ignore));
});

ipcMain.on("hud-overlay-set-source-selection-active", (_event, active: boolean) => {
	hudOverlaySourceSelectionActive = Boolean(active);
	if (hudOverlaySourceSelectionActive) {
		hudOverlayFallbackExpanded = false;
		applyHudOverlayBounds();
		return;
	}

	setHudOverlayMousePassthrough(hudOverlayIgnoringMouse);
});

ipcMain.on("hud-overlay-drag", (_event, phase: string, screenX: number, screenY: number) => {
	if (!hudOverlayWindow || hudOverlayWindow.isDestroyed()) return;

	// On Linux the compositor (especially Wayland) refuses programmatic window
	// placement, so BrowserWindow.setBounds() with x/y is silently ignored and
	// the HUD appears "stuck".  The renderer marks the drag handle as
	// -webkit-app-region: drag on Linux, letting the OS move the window for us.
	// The resulting position is captured by the win.on("moved", ...) listener
	// below so `hudUserPosition` stays in sync.
	if (process.platform === "linux") {
		return;
	}

	if (phase === "start") {
		const bounds = hudOverlayWindow.getBounds();
		hudDragOffset = { x: screenX - bounds.x, y: screenY - bounds.y };
		hudDragLastCursor = { x: screenX, y: screenY };
		hudDragFixedSize = { width: bounds.width, height: bounds.height };
	} else if (phase === "move" && hudDragOffset) {
		if (
			hudDragLastCursor &&
			hudDragLastCursor.x === screenX &&
			hudDragLastCursor.y === screenY
		) {
			return;
		}

		hudDragLastCursor = { x: screenX, y: screenY };
		const targetX = Math.round(screenX - hudDragOffset.x);
		const targetY = Math.round(screenY - hudDragOffset.y);
		const fixedWidth = hudDragFixedSize?.width ?? hudOverlayWindow.getBounds().width;
		const fixedHeight = hudDragFixedSize?.height ?? hudOverlayWindow.getBounds().height;
		const { workArea } = getHudOverlayDisplay();
		const clamped = clampHudWindowPositionToWorkArea(
			workArea,
			{ x: targetX, y: targetY },
			{ width: fixedWidth, height: fixedHeight },
		);
		hudOverlayWindow.setBounds(
			{
				x: clamped.x,
				y: clamped.y,
				width: fixedWidth,
				height: fixedHeight,
			},
			false,
		);
	} else if (phase === "end") {
		const finalBounds = hudOverlayWindow.getBounds();
		hudUserPosition = { x: finalBounds.x, y: finalBounds.y };

		hudDragOffset = null;
		hudDragLastCursor = null;
		hudDragFixedSize = null;
	}
});

ipcMain.on("hud-overlay-hide", () => {
	if (hudOverlayWindow && !hudOverlayWindow.isDestroyed()) {
		hudOverlayWindow.minimize();
	}
});

ipcMain.handle("get-hud-overlay-capture-protection", () => {
	const enabled = loadHudOverlayCaptureProtectionSetting();

	return {
		success: true,
		enabled,
	};
});

ipcMain.handle("get-hud-overlay-mouse-passthrough-supported", () => {
	return {
		success: true,
		supported: isHudOverlayMousePassthroughSupported(),
		compactWindow: isHudOverlayCompactWindow(),
	};
});

ipcMain.on("hud-toolbar-menu-visibility", (_event, visible: boolean) => {
	applyHudOverlayToolbarMenuLift(Boolean(visible));
});

ipcMain.on("hud-overlay-set-webcam-preview-visible", (_event, visible: boolean) => {
	const nextVisible = Boolean(visible);
	if (hudOverlayWebcamPreviewVisible === nextVisible) {
		return;
	}

	hudOverlayWebcamPreviewVisible = nextVisible;
	setHudOverlayMousePassthrough(hudOverlayIgnoringMouse);
	applyHudOverlayBounds();
});

ipcMain.handle("set-hud-overlay-capture-protection", (_event, enabled: boolean) => {
	loadHudOverlayCaptureProtectionSetting();
	hudOverlayHiddenFromCapture = Boolean(enabled);
	persistHudOverlayCaptureProtectionSetting(hudOverlayHiddenFromCapture);

	reassertHudOverlayCaptureProtection();

	return {
		success: true,
		enabled: hudOverlayHiddenFromCapture,
	};
});

export function createHudOverlayWindow(): BrowserWindow {
	const perfStart = Date.now();
	loadHudOverlayCaptureProtectionSetting();
	hudOverlayFallbackExpanded = false;
	hudOverlayWebcamPreviewVisible = false;
	const initialBounds = getHudOverlayBounds();
	let hasShownHudWindow = false;

	const win = new BrowserWindow({
		width: initialBounds.width,
		height: initialBounds.height,
		x: initialBounds.x,
		y: initialBounds.y,
		frame: false,
		transparent: true,
		backgroundColor: "#00000000",
		resizable: false,
		alwaysOnTop: true,
		// The HUD is Recordly's persistent top-level window, so it owns the
		// Windows taskbar entry while auxiliary overlays stay hidden there.
		...getHudOverlayTaskbarOptions(process.platform),
		hasShadow: false,
		show: false,
		webPreferences: {
			preload: path.join(electronWindowsDir, "preload.mjs"),
			nodeIntegration: false,
			contextIsolation: true,
			webSecurity: false,
			backgroundThrottling: false,
		},
	});
	// Keep the recording controls and webcam above normal and full-screen apps.
	win.setAlwaysOnTop(true, "screen-saver");
	if (process.platform === "darwin") {
		win.setVisibleOnAllWorkspaces(true, {
			visibleOnFullScreen: true,
			skipTransformProcessType: true,
		});
	}

	const showHudWindow = () => {
		if (hasShownHudWindow || win.isDestroyed()) {
			return;
		}
		if (
			updateToastWindow &&
			!updateToastWindow.isDestroyed() &&
			updateToastWindow.isVisible()
		) {
			hudWasVisibleBeforeUpdateToast = true;
			return;
		}
		hasShownHudWindow = true;
		// Showing or changing native window state can recreate platform window
		// flags. Reassert capture protection on both sides of the transition.
		applyHudOverlayCaptureProtectionToWindow(win, hudOverlayHiddenFromCapture);
		if (process.platform === "win32") {
			// A focusable window is required for a Windows taskbar entry, but the
			// always-on-top HUD must not steal focus when Recordly starts.
			win.showInactive();
		} else {
			win.show();
		}
		win.moveTop();
		applyHudOverlayCaptureProtectionToWindow(win, hudOverlayHiddenFromCapture);
		if (
			process.platform === "win32" &&
			isHudOverlayMousePassthroughSupported() &&
			!isHudOverlayCompactWindow()
		) {
			win.setIgnoreMouseEvents(false);
			setTimeout(() => {
				if (!win.isDestroyed()) {
					setHudOverlayMousePassthrough(hudOverlayIgnoringMouse);
				}
			}, 50);
		}
	};

	applyHudOverlayCaptureProtectionToWindow(win, hudOverlayHiddenFromCapture);
	win.on("show", () => {
		if (!win.isDestroyed()) {
			applyHudOverlayCaptureProtectionToWindow(win, hudOverlayHiddenFromCapture);
		}
	});

	if (isHudOverlayMousePassthroughSupported() && !isHudOverlayCompactWindow()) {
		hudOverlayIgnoringMouse = true;
		win.setIgnoreMouseEvents(true, { forward: true });
	} else if (isHudOverlayCompactWindow()) {
		hudOverlayIgnoringMouse = true;
		win.setIgnoreMouseEvents(true, { forward: true });
	}

	// On Windows 11+, focus changes (e.g. showing a native notification) can break
	// setIgnoreMouseEvents forwarding on a transparent always-on-top window, making
	// it permanently click-through without hover detection.  Re-initialise the
	// pass-through-with-forwarding state whenever the window gains focus by toggling
	// the flag off then back on so the native WS_EX_TRANSPARENT flag is fully reset.
	if (
		process.platform === "win32" &&
		isHudOverlayMousePassthroughSupported() &&
		!isHudOverlayCompactWindow()
	) {
		win.on("focus", () => {
			if (!win.isDestroyed()) {
				// Re-toggling passthrough stalls MediaStream video on the transparent HUD.
				if (shouldLockHudOverlayPassthrough()) {
					return;
				}
				win.setIgnoreMouseEvents(false);
				setTimeout(() => {
					if (!win.isDestroyed()) {
						setHudOverlayMousePassthrough(hudOverlayIgnoringMouse);
					}
				}, 50);
			}
		});
	}

	win.webContents.on("did-finish-load", () => {
		console.log(`[PERF:MAIN] HUD Window: did-finish-load in ${Date.now() - perfStart}ms`);
		win?.webContents.send("main-process-message", new Date().toLocaleString());
		// Safety fallback if renderer-ready signal never arrives.
		setTimeout(() => {
			showHudWindow();
		}, 1800);
	});

	// Safety net: on Linux the renderer may fail to fire did-finish-load
	// (for example due to GPU/VAAPI startup issues). Show the window after
	// ready-to-show as a fallback so the HUD still appears.
	win.once("ready-to-show", () => {
		setTimeout(() => {
			if (!win.isDestroyed() && !win.isVisible()) {
				showHudWindow();
			}
		}, 500);
	});

	const handleHudRendererReady = () => {
		if (!win.isDestroyed()) {
			console.log(`[PERF:MAIN] HUD Window: renderer-ready in ${Date.now() - perfStart}ms`);
			showHudWindow();
		}
	};
	ipcMain.on("hud-overlay-renderer-ready", handleHudRendererReady);

	hudOverlayWindow = win;

	// On Linux the HUD is dragged by the OS via -webkit-app-region (Wayland
	// forbids client-side positioning). Mirror moved bounds into drag state.
	if (process.platform === "linux") {
		win.on("moved", () => {
			if (win.isDestroyed()) return;
			const { x, y } = win.getBounds();
			hudUserPosition = { x, y };
		});
	}

	// Reset the user's saved HUD position when displays change so the bar
	// doesn't end up stranded off-screen after a monitor is disconnected.
	const screen = getScreen();
	const handleDisplayRemoved = () => {
		hudUserPosition = null;
	};
	const handleDisplayMetricsChanged = () => {
		if (hudUserPosition) {
			const displays = screen.getAllDisplays();
			const onScreen = displays.some(
				(d) =>
					hudUserPosition!.x >= d.workArea.x &&
					hudUserPosition!.x < d.workArea.x + d.workArea.width &&
					hudUserPosition!.y >= d.workArea.y &&
					hudUserPosition!.y < d.workArea.y + d.workArea.height,
			);
			if (!onScreen) {
				hudUserPosition = null;
			}
		}
		applyHudOverlayBounds();
	};
	screen.on("display-removed", handleDisplayRemoved);
	screen.on("display-metrics-changed", handleDisplayMetricsChanged);

	win.on("closed", () => {
		ipcMain.removeListener("hud-overlay-renderer-ready", handleHudRendererReady);
		screen.removeListener("display-removed", handleDisplayRemoved);
		screen.removeListener("display-metrics-changed", handleDisplayMetricsChanged);
		if (hudOverlayWindow === win) {
			hudOverlayWindow = null;
			hudOverlayToolbarMenuLifted = false;
		}
	});

	if (VITE_DEV_SERVER_URL) {
		win.loadURL(VITE_DEV_SERVER_URL + "?windowType=hud-overlay");
	} else {
		loadPackagedRendererWindow(win, { windowType: "hud-overlay" }, "hud-overlay");
	}

	registerRecordingStopShortcut();

	return win;
}

export function getHudOverlayWindow(): BrowserWindow | null {
	return hudOverlayWindow && !hudOverlayWindow.isDestroyed() ? hudOverlayWindow : null;
}

/**
 * Re-initialise the HUD overlay's mouse passthrough state.
 *
 * On Windows 11+, any new BrowserWindow appearing (even focusable:false ones
 * like the source highlight overlay) can silently corrupt the
 * WS_EX_TRANSPARENT flag that backs setIgnoreMouseEvents forwarding.  Call
 * this after any operation that creates or destroys a sibling window so that
 * hover detection on the HUD is immediately restored without requiring the
 * user to move their mouse over the bar.
 */
export function reassertHudOverlayMousePassthrough(): void {
	if (
		process.platform !== "win32" ||
		!isHudOverlayMousePassthroughSupported() ||
		isHudOverlayCompactWindow()
	) {
		return;
	}

	const hud = getHudOverlayWindow();
	if (!hud) {
		return;
	}

	if (shouldLockHudOverlayPassthrough()) {
		setHudOverlayMousePassthrough(hudOverlayIgnoringMouse);
		return;
	}

	// Toggle off then back on so the native WS_EX_TRANSPARENT flag is fully
	// re-initialised rather than merely re-asserted in a potentially broken state.
	hud.setIgnoreMouseEvents(false);
	if (hudOverlayMouseReassertTimer) {
		clearTimeout(hudOverlayMouseReassertTimer);
	}
	hudOverlayMouseReassertTimer = setTimeout(() => {
		hudOverlayMouseReassertTimer = null;
		if (!hud.isDestroyed()) {
			setHudOverlayMousePassthrough(hudOverlayIgnoringMouse);
		}
	}, 50);
}

const RECORDING_STOP_ACCELERATOR = "Control+Shift+E";

function registerRecordingStopShortcut() {
	if (globalShortcut.isRegistered(RECORDING_STOP_ACCELERATOR)) {
		return;
	}
	globalShortcut.register(RECORDING_STOP_ACCELERATOR, () => {
		void (async () => {
			const hud = getHudOverlayWindow();
			const { stopObsRecordingFromMain } = await import("./ipc/register/obs.js");
			const result = await stopObsRecordingFromMain();
			if (hud && !hud.isDestroyed()) {
				hud.webContents.send("obs-stop-completed", result);
			} else if (!result.success) {
				setHudOverlayRecordingActive(false);
			}
		})();
	});
}

export function setHudOverlayRecordingActive(recording: boolean): void {
	hudOverlayRecordingActive = Boolean(recording);
	hudOverlayFallbackExpanded = false;
	applyHudOverlayBounds();
	reassertHudOverlayCaptureProtection();
	// Keep the original fullscreen click-through HUD; the same toolbar stays interactive
	// via renderer hover (setIgnoreMouseEvents). Do not swap in a compact recording window.
	registerRecordingStopShortcut();
	setHudOverlayMousePassthrough(hudOverlayIgnoringMouse);
	syncHudWebcamBubbleInteractiveStack();
}

export function createUpdateToastWindow(): BrowserWindow {
	const initialBounds = getUpdateToastBounds();

	const win = new BrowserWindow({
		width: initialBounds.width,
		height: initialBounds.height,
		x: initialBounds.x,
		y: initialBounds.y,
		frame: false,
		transparent: true,
		resizable: false,
		alwaysOnTop: true,
		skipTaskbar: true,
		hasShadow: false,
		show: false,
		focusable: true,
		backgroundColor: "#00000000",
		webPreferences: {
			preload: path.join(electronWindowsDir, "preload.mjs"),
			nodeIntegration: false,
			contextIsolation: true,
			backgroundThrottling: false,
		},
	});

	if (process.platform === "darwin") {
		win.setAlwaysOnTop(true, "status");
	}

	win.setVisibleOnAllWorkspaces(true, {
		visibleOnFullScreen: true,
		// Keep Recordly a foreground application so macOS does not temporarily
		// remove its Dock icon while showing an overlay window.
		skipTransformProcessType: process.platform === "darwin",
	});
	updateToastWindow = win;

	win.on("closed", () => {
		if (updateToastWindow === win) {
			updateToastWindow = null;
		}
		restoreHudAfterUpdateToast();
	});

	if (VITE_DEV_SERVER_URL) {
		win.loadURL(VITE_DEV_SERVER_URL + "?windowType=update-toast");
	} else {
		loadPackagedRendererWindow(win, { windowType: "update-toast" }, "update-toast");
	}

	return win;
}

export function getUpdateToastWindow(): BrowserWindow | null {
	return updateToastWindow && !updateToastWindow.isDestroyed() ? updateToastWindow : null;
}

export function showUpdateToastWindow(): BrowserWindow {
	const win = getUpdateToastWindow() ?? createUpdateToastWindow();
	const hud = getHudOverlayWindow();
	if (!win.isVisible()) {
		hudWasVisibleBeforeUpdateToast = Boolean(hud?.isVisible());
	}
	if (hud?.isVisible()) {
		hud.hide();
	}
	positionUpdateToastWindow();
	if (!win.isVisible()) {
		if (process.platform === "win32") {
			win.show();
		} else {
			win.showInactive();
		}
	}
	win.moveTop();

	return win;
}

function restoreHudAfterUpdateToast(): void {
	if (!hudWasVisibleBeforeUpdateToast) {
		return;
	}

	hudWasVisibleBeforeUpdateToast = false;
	const hud = getHudOverlayWindow();
	if (!hud) {
		return;
	}

	if (process.platform === "win32") {
		hud.showInactive();
	} else {
		hud.show();
	}
	hud.moveTop();
	setHudOverlayMousePassthrough(hudOverlayIgnoringMouse);
}

export function hideUpdateToastWindow(): void {
	if (updateToastWindow && !updateToastWindow.isDestroyed()) {
		updateToastWindow.hide();
	}
	restoreHudAfterUpdateToast();
}

function isPackagedRendererNavigationUrl(
	url: string,
	packagedRendererBaseUrl: string,
	queryString: string,
): boolean {
	const targetUrl = `${packagedRendererBaseUrl}/?${queryString}`;
	if (url === targetUrl) {
		return true;
	}

	try {
		const current = new URL(url);
		const base = new URL(packagedRendererBaseUrl);
		if (current.origin !== base.origin) {
			return false;
		}

		const actualQuery = current.search.startsWith("?") ? current.search.slice(1) : current.search;
		return actualQuery === queryString;
	} catch {
		return false;
	}
}

/** Packaged builds serve dist over loopback HTTP so ES module chunks load reliably from asar. */
function loadPackagedRendererWindow(
	win: BrowserWindow,
	query: Record<string, string>,
	logLabel: string,
) {
	const queryString = new URLSearchParams(query).toString();
	const indexHtmlPath = path.join(RENDERER_DIST, "index.html");
	const packagedRendererBaseUrl = getPackagedRendererBaseUrl();
	const webContents = win.webContents;

	const loadFromFile = () => {
		if (win.isDestroyed()) {
			return;
		}

		console.log(`[${logLabel}] load-file`, indexHtmlPath);
		void win.loadFile(indexHtmlPath, { query });
	};

	if (!packagedRendererBaseUrl) {
		loadFromFile();
		return;
	}

	const targetUrl = `${packagedRendererBaseUrl}/?${queryString}`;
	let settled = false;
	let timeoutId: NodeJS.Timeout | null = setTimeout(() => {
		if (settled || win.isDestroyed() || webContents.isDestroyed()) {
			return;
		}

		const currentUrl = webContents.getURL();
		if (isPackagedRendererNavigationUrl(currentUrl, packagedRendererBaseUrl, queryString)) {
			settled = true;
			detachLoadListeners();
			console.log(`[${logLabel}] packaged renderer loaded (timeout cleared)`, {
				currentUrl,
			});
			return;
		}

		fallbackToFile("load-timeout", { currentUrl });
	}, 5000);

	const clearTimeoutIfNeeded = () => {
		if (timeoutId) {
			clearTimeout(timeoutId);
			timeoutId = null;
		}
	};

	const detachLoadListeners = () => {
		clearTimeoutIfNeeded();
		if (webContents.isDestroyed()) {
			return;
		}

		webContents.removeListener("did-fail-load", handleDidFailLoad);
		webContents.removeListener("did-finish-load", handleDidFinishLoad);
	};

	const fallbackToFile = (reason: string, details?: Record<string, unknown>) => {
		if (settled || win.isDestroyed()) {
			return;
		}

		settled = true;
		detachLoadListeners();
		console.warn(`[${logLabel}] packaged renderer URL failed, falling back to file`, {
			reason,
			targetUrl,
			...details,
		});
		loadFromFile();
	};

	const handleDidFailLoad = (
		_event: Electron.Event,
		errorCode: number,
		errorDescription: string,
		validatedURL: string,
		isMainFrame: boolean,
	) => {
		if (
			!isMainFrame ||
			!isPackagedRendererNavigationUrl(validatedURL, packagedRendererBaseUrl, queryString)
		) {
			return;
		}

		fallbackToFile("did-fail-load", {
			errorCode,
			errorDescription,
			validatedURL,
		});
	};

	const handleDidFinishLoad = () => {
		const currentUrl = webContents.getURL();
		if (!isPackagedRendererNavigationUrl(currentUrl, packagedRendererBaseUrl, queryString)) {
			return;
		}

		settled = true;
		detachLoadListeners();
	};

	webContents.on("did-fail-load", handleDidFailLoad);
	webContents.on("did-finish-load", handleDidFinishLoad);
	win.once("closed", clearTimeoutIfNeeded);

	console.log(`[${logLabel}] load-url`, targetUrl);
	void win.loadURL(targetUrl).catch((error) => {
		fallbackToFile("load-url-rejected", {
			error: error instanceof Error ? error.message : String(error),
		});
	});
}

function loadPackagedEditorWindow(win: BrowserWindow) {
	loadPackagedRendererWindow(win, getEditorWindowQuery(), "editor-window");
}

export function createEditorWindow(): BrowserWindow {
	const perfStart = Date.now();
	console.log("[PERF:MAIN] createEditorWindow: STARTED");
	const isMac = process.platform === "darwin";
	const { workArea, workAreaSize } = getScreen().getPrimaryDisplay();
	const initialWidth = isMac ? Math.round(workAreaSize.width * 0.85) : workArea.width;
	const initialHeight = isMac ? Math.round(workAreaSize.height * 0.85) : workArea.height;

	const win = new BrowserWindow({
		width: initialWidth,
		height: initialHeight,
		...(!isMac && {
			x: workArea.x,
			y: workArea.y,
		}),
		minWidth: 800,
		minHeight: 600,
		...(process.platform !== "darwin" && {
			icon: WINDOW_ICON_PATH,
		}),
		...(isMac && {
			titleBarStyle: "hiddenInset",
			trafficLightPosition: { x: 12, y: 12 },
		}),
		autoHideMenuBar: !isMac,
		transparent: false,
		resizable: true,
		alwaysOnTop: false,
		skipTaskbar: false,
		title: "Recordly",
		show: false,
		backgroundColor: "#000000",
		webPreferences: {
			preload: path.join(electronWindowsDir, "preload.mjs"),
			nodeIntegration: false,
			contextIsolation: true,
			webSecurity: false,
			backgroundThrottling: false,
		},
	});

	win.once("ready-to-show", () => {
		console.log(`[PERF:MAIN] Editor Window: ready-to-show in ${Date.now() - perfStart}ms`);
		win.show();
	});

	win.webContents.on("did-finish-load", () => {
		console.log(`[PERF:MAIN] Editor Window: did-finish-load in ${Date.now() - perfStart}ms`);
		win?.webContents.send("main-process-message", new Date().toLocaleString());
		// Fallback for Linux/Wayland where `ready-to-show` may not fire reliably.
		if (!win.isDestroyed() && !win.isVisible()) {
			console.log("[editor-window] forcing show after did-finish-load");
			win.show();
		}
	});

	win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
		console.error("[editor-window] did-fail-load", {
			errorCode,
			errorDescription,
			validatedURL,
		});
	});

	win.webContents.on("render-process-gone", (_event, details) => {
		console.error("[editor-window] render-process-gone", details);
	});

	win.on("show", () => {
		console.log("[editor-window] show");
	});

	win.on("focus", () => {
		console.log("[editor-window] focus");
	});

	if (VITE_DEV_SERVER_URL) {
		const query = new URLSearchParams(getEditorWindowQuery());
		win.loadURL(`${VITE_DEV_SERVER_URL}?${query.toString()}`);
	} else {
		loadPackagedEditorWindow(win);
	}

	return win;
}

export function createSourceSelectorWindow(): BrowserWindow {
	const { width, height } = getScreen().getPrimaryDisplay().workAreaSize;

	const win = new BrowserWindow({
		width: 620,
		height: 420,
		minHeight: 350,
		maxHeight: 500,
		x: Math.round((width - 620) / 2),
		y: Math.round((height - 420) / 2),
		frame: false,
		resizable: false,
		alwaysOnTop: true,
		transparent: true,
		show: false,
		...(process.platform !== "darwin" && {
			icon: WINDOW_ICON_PATH,
		}),
		backgroundColor: "#00000000",
		webPreferences: {
			preload: path.join(electronWindowsDir, "preload.mjs"),
			nodeIntegration: false,
			contextIsolation: true,
		},
	});

	win.webContents.on("did-finish-load", () => {
		setTimeout(() => {
			if (!win.isDestroyed()) {
				win.show();
			}
		}, 100);
	});

	if (VITE_DEV_SERVER_URL) {
		win.loadURL(VITE_DEV_SERVER_URL + "?windowType=source-selector");
	} else {
		loadPackagedRendererWindow(win, { windowType: "source-selector" }, "source-selector");
	}

	return win;
}

export function createCountdownWindow(): BrowserWindow {
	const primaryDisplay = getScreen().getPrimaryDisplay();
	const { width, height } = primaryDisplay.workAreaSize;

	const windowSize = 200;
	const x = Math.floor((width - windowSize) / 2);
	const y = Math.floor((height - windowSize) / 2);

	const win = new BrowserWindow({
		width: windowSize,
		height: windowSize,
		x: x,
		y: y,
		frame: false,
		transparent: true,
		resizable: false,
		alwaysOnTop: true,
		skipTaskbar: true,
		hasShadow: false,
		focusable: true,
		show: false,
		webPreferences: {
			preload: path.join(electronWindowsDir, "preload.mjs"),
			nodeIntegration: false,
			contextIsolation: true,
		},
	});

	countdownWindow = win;

	win.setVisibleOnAllWorkspaces(true, {
		visibleOnFullScreen: true,
		// Keep Recordly a foreground application so macOS does not temporarily
		// remove its Dock icon while showing the countdown.
		skipTransformProcessType: process.platform === "darwin",
	});

	win.webContents.on("did-finish-load", () => {
		if (!win.isDestroyed()) {
			if (process.platform === "win32") {
				win.showInactive();
				win.moveTop();
			} else {
				win.show();
			}
		}
	});

	win.on("closed", () => {
		if (countdownWindow === win) {
			countdownWindow = null;
		}
	});

	if (VITE_DEV_SERVER_URL) {
		win.loadURL(VITE_DEV_SERVER_URL + "?windowType=countdown");
	} else {
		loadPackagedRendererWindow(win, { windowType: "countdown" }, "countdown");
	}

	return win;
}

export function getCountdownWindow(): BrowserWindow | null {
	return countdownWindow;
}

export function closeCountdownWindow(): void {
	if (countdownWindow && !countdownWindow.isDestroyed()) {
		countdownWindow.close();
		countdownWindow = null;
	}
}

export type HudWebcamBubbleSyncPayload = {
	active: boolean;
	webcamDeviceId?: string;
	recordingSessionActive: boolean;
};

/** Bump when BrowserWindow chrome options change so stale hwnds are recreated. */
const HUD_WEBCAM_BUBBLE_CHROME_GENERATION = 5;
let hudWebcamBubbleChromeGeneration = 0;
let hudWebcamBubbleWindow: BrowserWindow | null = null;
let hudWebcamBubbleEffectsPanelWindow: BrowserWindow | null = null;
const HUD_WEBCAM_BUBBLE_EFFECTS_PANEL_HEIGHT_DIP = 320;
const HUD_WEBCAM_BUBBLE_EFFECTS_PANEL_GAP_DIP = 8;
let hudWebcamBubbleIgnoringMouse = true;
let hudWebcamBubbleUserBounds: HudWebcamBubbleRectangle | null = null;
/** Pinned w/h for center-drag; thickFrame / getBounds() must not widen this. */
let hudWebcamBubbleMoveSizeLock: { width: number; height: number } | null = null;
/** True while gutter resize IPC is driving explicit setBounds(w,h). */
let hudWebcamBubbleJsResizeInProgress = false;
let hudWebcamBubbleEffectsPadTop = 0;
/** Effects panel is a separate always-on-top window; bubble only toggles this flag. */
let hudWebcamBubbleEffectsPanelOpen = false;
/** Reconcile HUD chrome only when leaving effects edit, not on every bubble move while closed. */
let hudWebcamBubbleEffectsPanelWasOpen = false;
let hudWebcamBubbleLayoutBase: HudWebcamBubbleRectangle | null = null;
let hudWebcamBubbleSyncPayload: HudWebcamBubbleSyncPayload = {
	active: false,
	recordingSessionActive: false,
};

function getHudWebcamBubbleDisplay() {
	const hudWindow = getHudOverlayWindow();
	if (hudWindow) {
		return getScreen().getDisplayMatching(hudWindow.getBounds());
	}
	return getScreen().getPrimaryDisplay();
}

function getHudWebcamBubbleWorkArea(): HudWebcamBubbleRectangle {
	const { workArea } = getHudWebcamBubbleDisplay();
	return {
		x: workArea.x,
		y: workArea.y,
		width: workArea.width,
		height: workArea.height,
	};
}

function getHudWebcamBubbleBounds(): HudWebcamBubbleRectangle {
	const workArea = getHudWebcamBubbleWorkArea();
	if (hudWebcamBubbleUserBounds) {
		return clampHudWebcamBubbleBounds(hudWebcamBubbleUserBounds, workArea);
	}
	return defaultHudWebcamBubbleBounds(workArea);
}

function rememberHudWebcamBubbleBounds(bounds: HudWebcamBubbleRectangle): void {
	const workArea = getHudWebcamBubbleWorkArea();
	hudWebcamBubbleUserBounds = clampHudWebcamBubbleBounds(bounds, workArea);
}

function getHudWebcamBubbleEffectsPanelBounds(
	bubbleBounds: HudWebcamBubbleRectangle,
): HudWebcamBubbleRectangle {
	const panelWidth = Math.min(320, Math.max(220, bubbleBounds.width));
	const panelHeight = HUD_WEBCAM_BUBBLE_EFFECTS_PANEL_HEIGHT_DIP;
	const x = Math.round(bubbleBounds.x + (bubbleBounds.width - panelWidth) / 2);
	const y = Math.round(
		bubbleBounds.y - HUD_WEBCAM_BUBBLE_EFFECTS_PANEL_GAP_DIP - panelHeight,
	);
	return { x, y, width: panelWidth, height: panelHeight };
}

function ensureHudWebcamBubbleEffectsPanelWindow(): BrowserWindow {
	if (
		hudWebcamBubbleEffectsPanelWindow &&
		!hudWebcamBubbleEffectsPanelWindow.isDestroyed()
	) {
		return hudWebcamBubbleEffectsPanelWindow;
	}
	const win = new BrowserWindow({
		frame: false,
		transparent: true,
		backgroundColor: "#00000000",
		resizable: false,
		autoHideMenuBar: true,
		alwaysOnTop: true,
		skipTaskbar: true,
		hasShadow: false,
		show: false,
		focusable: true,
		webPreferences: {
			preload: path.join(electronWindowsDir, "preload.mjs"),
			nodeIntegration: false,
			contextIsolation: true,
			webSecurity: false,
			backgroundThrottling: false,
		},
	});
	win.setAlwaysOnTop(true, "floating");
	win.setMenu(null);
	win.setMenuBarVisibility(false);
	win.removeMenu();

	hudWebcamBubbleEffectsPanelWindow = win;
	win.on("closed", () => {
		if (hudWebcamBubbleEffectsPanelWindow === win) {
			hudWebcamBubbleEffectsPanelWindow = null;
		}
	});

	if (VITE_DEV_SERVER_URL) {
		win.loadURL(
			`${VITE_DEV_SERVER_URL}?windowType=hud-webcam-bubble-effects-panel`,
		);
	} else {
		loadPackagedRendererWindow(
			win,
			{ windowType: "hud-webcam-bubble-effects-panel" },
			"hud-webcam-bubble-effects-panel",
		);
	}

	return win;
}

function reconcileHudOverlayAfterBubbleEffectsEdit(): void {
	hudWebcamBubbleJsResizeInProgress = false;
	hudWebcamBubbleMoveSizeLock = null;
	syncHudWebcamBubbleAlwaysOnTopWithToolbarMenu();
	if (
		!hudOverlayWindow ||
		hudOverlayWindow.isDestroyed() ||
		!isHudOverlayCompactWindow()
	) {
		return;
	}
	hudDragOffset = null;
	hudDragLastCursor = null;
	hudDragFixedSize = null;
	applyHudOverlayBounds();
}

function syncHudWebcamBubbleEffectsPanelWindow(layoutOnly = false): void {
	if (!hudWebcamBubbleEffectsPanelOpen) {
		const panelWin = hudWebcamBubbleEffectsPanelWindow;
		if (panelWin && !panelWin.isDestroyed()) {
			panelWin.hide();
			panelWin.webContents.send("hud-webcam-bubble-effects-panel", { open: false });
		}
		if (hudWebcamBubbleEffectsPanelWasOpen) {
			reconcileHudOverlayAfterBubbleEffectsEdit();
		}
		hudWebcamBubbleEffectsPanelWasOpen = false;
		return;
	}
	hudWebcamBubbleEffectsPanelWasOpen = true;
	const bubble = getHudWebcamBubbleWindow();
	if (!bubble || bubble.isDestroyed()) {
		return;
	}
	const bounds = getHudWebcamBubbleEffectsPanelBounds(bubble.getBounds());
	const panelWin = ensureHudWebcamBubbleEffectsPanelWindow();
	panelWin.setBounds(bounds, false);
	if (!layoutOnly) {
		if (!panelWin.isVisible()) {
			panelWin.showInactive();
		}
		panelWin.moveTop();
		elevateHudWebcamBubbleForEdgeResize(bubble);
		panelWin.webContents.send("hud-webcam-bubble-effects-panel", { open: true });
	}
}

function hudWebcamBubbleAuthoritativeSize(): { width: number; height: number } {
	const stored = hudWebcamBubbleUserBounds ?? getHudWebcamBubbleBounds();
	return { width: stored.width, height: stored.height };
}

/** Match toolbar menu stacking without calling hudOverlayWindow.moveTop() (toolbar flicker). */
function syncHudWebcamBubbleAlwaysOnTopWithToolbarMenu(): void {
	const bubble = getHudWebcamBubbleWindow();
	if (!bubble || bubble.isDestroyed() || !bubble.isVisible()) {
		return;
	}
	if (hudOverlayToolbarMenuLifted) {
		bubble.setAlwaysOnTop(false);
		return;
	}
	bubble.setAlwaysOnTop(true, "floating");
}

function bubbleNeedsPriorityOverHudForInteraction(): boolean {
	return (
		hudWebcamBubbleEffectsPanelOpen ||
		hudWebcamBubbleJsResizeInProgress ||
		hudWebcamBubbleSyncPayload.recordingSessionActive
	);
}

function syncHudWebcamBubbleInteractiveStack(): void {
	const bubble = getHudWebcamBubbleWindow();
	if (!bubble || bubble.isDestroyed() || !bubble.isVisible() || !hudWebcamBubbleSyncPayload.active) {
		return;
	}
	if (bubbleNeedsPriorityOverHudForInteraction()) {
		elevateHudWebcamBubbleForEdgeResize(bubble);
		return;
	}
	syncHudWebcamBubbleAlwaysOnTopWithToolbarMenu();
}

function elevateHudWebcamBubbleForEdgeResize(win: BrowserWindow): void {
	win.setAlwaysOnTop(true, "screen-saver");
	win.moveTop();
}

function restoreHudWebcamBubbleStackAfterEdgeResize(win: BrowserWindow): void {
	if (hudWebcamBubbleEffectsPanelOpen) {
		elevateHudWebcamBubbleForEdgeResize(win);
		return;
	}
	syncHudWebcamBubbleAlwaysOnTopWithToolbarMenu();
}

function applyHudWebcamBubbleMovePosition(
	win: BrowserWindow,
	next: HudWebcamBubbleRectangle,
): void {
	win.setPosition(next.x, next.y);
	const hwnd = win.getBounds();
	if (hwnd.width === next.width && hwnd.height === next.height) {
		return;
	}
	win.setBounds(
		{ x: next.x, y: next.y, width: next.width, height: next.height },
		false,
	);
}

function correctHudWebcamBubbleSizeDrift(win: BrowserWindow): void {
	if (win.isDestroyed() || hudWebcamBubbleJsResizeInProgress || !hudWebcamBubbleMoveSizeLock) {
		return;
	}
	const workArea = getHudWebcamBubbleWorkArea();
	const lock = hudWebcamBubbleMoveSizeLock;
	const { x, y, width, height } = win.getBounds();
	if (width === lock.width && height === lock.height) {
		return;
	}
	const restored = clampHudWebcamBubbleBounds(
		{ x, y, width: lock.width, height: lock.height },
		workArea,
	);
	hudWebcamBubbleUserBounds = restored;
	win.setBounds(restored, false);
}

function setHudWebcamBubbleMousePassthrough(_ignore: boolean) {
	// Bubble is its own top-level window: always receive hits for JS gutter resize.
	hudWebcamBubbleIgnoringMouse = false;
	const win = hudWebcamBubbleWindow;
	if (!win || win.isDestroyed()) {
		return;
	}
	win.setIgnoreMouseEvents(false);
}

function applyHudWebcamBubbleBoundsIfVisible() {
	if (
		!hudWebcamBubbleWindow ||
		hudWebcamBubbleWindow.isDestroyed() ||
		!hudWebcamBubbleSyncPayload.active
	) {
		return;
	}
	const nextBounds = getHudWebcamBubbleBounds();
	hudWebcamBubbleWindow.setBounds(nextBounds, false);
	hudWebcamBubbleUserBounds = nextBounds;
	const hud = getHudOverlayWindow();
	if (hud?.isVisible() && !bubbleNeedsPriorityOverHudForInteraction()) {
		hud.moveTop();
	}
	syncHudWebcamBubbleInteractiveStack();
}

function pushHudWebcamBubbleStateToRenderer() {
	if (!hudWebcamBubbleWindow || hudWebcamBubbleWindow.isDestroyed()) {
		return;
	}
	hudWebcamBubbleWindow.webContents.send("hud-webcam-bubble-state", hudWebcamBubbleSyncPayload);
}

function applyHudWebcamBubbleWindowChrome(win: BrowserWindow): void {
	win.setResizable(true);
	// Bubble must not show app menu/title chrome; edge resize is renderer gutter + IPC only.
	win.setMenu(null);
	win.setMenuBarVisibility(false);
	win.removeMenu();
}

function ensureHudWebcamBubbleWindow(): BrowserWindow {
	if (
		hudWebcamBubbleWindow &&
		!hudWebcamBubbleWindow.isDestroyed() &&
		hudWebcamBubbleChromeGeneration === HUD_WEBCAM_BUBBLE_CHROME_GENERATION
	) {
		applyHudWebcamBubbleWindowChrome(hudWebcamBubbleWindow);
		return hudWebcamBubbleWindow;
	}
	if (hudWebcamBubbleWindow && !hudWebcamBubbleWindow.isDestroyed()) {
		rememberHudWebcamBubbleBounds(hudWebcamBubbleWindow.getBounds());
		hudWebcamBubbleWindow.destroy();
		hudWebcamBubbleWindow = null;
	}

	const initialBounds = getHudWebcamBubbleBounds();
	hudWebcamBubbleUserBounds = initialBounds;
	const win = new BrowserWindow({
		width: initialBounds.width,
		height: initialBounds.height,
		x: initialBounds.x,
		y: initialBounds.y,
		frame: false,
		transparent: true,
		backgroundColor: "#00000000",
		resizable: true,
		autoHideMenuBar: true,
		alwaysOnTop: true,
		skipTaskbar: true,
		hasShadow: false,
		show: false,
		focusable: true,
		webPreferences: {
			preload: path.join(electronWindowsDir, "preload.mjs"),
			nodeIntegration: false,
			contextIsolation: true,
			webSecurity: false,
			backgroundThrottling: false,
		},
	});
	win.setAlwaysOnTop(true, "floating");

	if (supportsHudCaptureProtection(process.platform)) {
		try {
			win.setContentProtection(getHudOverlayCaptureProtectionEnabled());
		} catch {
			// ignore
		}
	}

	hudWebcamBubbleWindow = win;
	hudWebcamBubbleChromeGeneration = HUD_WEBCAM_BUBBLE_CHROME_GENERATION;
	applyHudWebcamBubbleWindowChrome(win);
	setHudWebcamBubbleMousePassthrough(false);

	win.webContents.on("did-finish-load", () => {
		pushHudWebcamBubbleStateToRenderer();
	});

	win.on("closed", () => {
		if (hudWebcamBubbleWindow === win) {
			hudWebcamBubbleWindow = null;
		}
	});

	win.on("moved", () => {
		if (
			win.isDestroyed() ||
			!hudWebcamBubbleUserBounds ||
			hudWebcamBubbleJsResizeInProgress
		) {
			return;
		}
		const workArea = getHudWebcamBubbleWorkArea();
		const { x, y } = win.getBounds();
		if (hudWebcamBubbleMoveSizeLock) {
			hudWebcamBubbleUserBounds = clampHudWebcamBubbleBounds(
				{
					x,
					y,
					width: hudWebcamBubbleMoveSizeLock.width,
					height: hudWebcamBubbleMoveSizeLock.height,
				},
				workArea,
			);
			correctHudWebcamBubbleSizeDrift(win);
			return;
		}
		const { width, height } = win.getBounds();
		rememberHudWebcamBubbleBounds({ x, y, width, height });
		syncHudWebcamBubbleEffectsPanelWindow();
	});
	win.on("resized", () => {
		if (win.isDestroyed() || hudWebcamBubbleJsResizeInProgress) {
			return;
		}
		if (hudWebcamBubbleMoveSizeLock) {
			correctHudWebcamBubbleSizeDrift(win);
			syncHudWebcamBubbleEffectsPanelWindow();
			return;
		}
		rememberHudWebcamBubbleBounds(win.getBounds());
		syncHudWebcamBubbleEffectsPanelWindow();
	});
	if (VITE_DEV_SERVER_URL) {
		win.loadURL(`${VITE_DEV_SERVER_URL}?windowType=hud-webcam-bubble`);
	} else {
		loadPackagedRendererWindow(win, { windowType: "hud-webcam-bubble" }, "hud-webcam-bubble");
	}

	return win;
}

export function getHudWebcamBubbleWindow(): BrowserWindow | null {
	return hudWebcamBubbleWindow && !hudWebcamBubbleWindow.isDestroyed()
		? hudWebcamBubbleWindow
		: null;
}

export function syncHudWebcamBubble(payload: HudWebcamBubbleSyncPayload) {
	hudWebcamBubbleSyncPayload = {
		active: Boolean(payload.active),
		webcamDeviceId: payload.webcamDeviceId,
		recordingSessionActive: Boolean(payload.recordingSessionActive),
	};

	if (!isHudOverlayCompactWindow() || !hudWebcamBubbleSyncPayload.active) {
		if (hudWebcamBubbleWindow && !hudWebcamBubbleWindow.isDestroyed()) {
			hudWebcamBubbleWindow.hide();
			hudWebcamBubbleSyncPayload = {
				active: false,
				recordingSessionActive: false,
			};
			pushHudWebcamBubbleStateToRenderer();
		}
		return;
	}

	const win = ensureHudWebcamBubbleWindow();
	applyHudWebcamBubbleBoundsIfVisible();
	if (process.platform === "win32") {
		win.showInactive();
	} else {
		win.show();
	}
	pushHudWebcamBubbleStateToRenderer();
	setHudWebcamBubbleMousePassthrough(hudWebcamBubbleIgnoringMouse);
	const hud = getHudOverlayWindow();
	if (
		hud &&
		!hud.isDestroyed() &&
		hud.isVisible() &&
		!bubbleNeedsPriorityOverHudForInteraction()
	) {
		hud.moveTop();
	}
	syncHudWebcamBubbleInteractiveStack();
}

export function registerHudWebcamBubbleIpc() {
	ipcMain.on("hud-webcam-bubble-sync", (_event, payload: HudWebcamBubbleSyncPayload) => {
		syncHudWebcamBubble(payload);
	});

	ipcMain.on("hud-webcam-bubble-set-ignore-mouse", (_event, ignore: boolean) => {
		setHudWebcamBubbleMousePassthrough(Boolean(ignore));
	});

	ipcMain.on("hud-webcam-bubble-renderer-ready", () => {
		pushHudWebcamBubbleStateToRenderer();
	});

	ipcMain.handle("hud-webcam-bubble-get-bounds", () => {
		const win = getHudWebcamBubbleWindow();
		if (!win) {
			return getHudWebcamBubbleBounds();
		}
		if (hudWebcamBubbleJsResizeInProgress && hudWebcamBubbleUserBounds) {
			return hudWebcamBubbleUserBounds;
		}
		const workArea = getHudWebcamBubbleWorkArea();
		if (hudWebcamBubbleMoveSizeLock) {
			const { x, y } = win.getBounds();
			correctHudWebcamBubbleSizeDrift(win);
			const merged = clampHudWebcamBubbleBounds(
				{
					x,
					y,
					width: hudWebcamBubbleMoveSizeLock.width,
					height: hudWebcamBubbleMoveSizeLock.height,
				},
				workArea,
			);
			hudWebcamBubbleUserBounds = merged;
			return merged;
		}
		const merged = clampHudWebcamBubbleBounds(win.getBounds(), workArea);
		hudWebcamBubbleUserBounds = merged;
		return merged;
	});

	ipcMain.on(
		"hud-webcam-bubble-effects-chrome",
		(_event, payload: { open: boolean; padTop?: number }) => {
			const win = getHudWebcamBubbleWindow();
			if (!win || win.isDestroyed()) {
				return;
			}
			const workArea = getHudWebcamBubbleWorkArea();
			const pad = payload.open ? Math.max(0, Math.round(payload.padTop ?? 0)) : 0;
			if (pad === 0) {
				hudWebcamBubbleEffectsPadTop = 0;
				if (hudWebcamBubbleLayoutBase) {
					const restored = clampHudWebcamBubbleBounds(
						hudWebcamBubbleLayoutBase,
						workArea,
					);
					hudWebcamBubbleUserBounds = restored;
					win.setBounds(restored, false);
				}
				return;
			}
			const current =
				hudWebcamBubbleLayoutBase ??
				hudWebcamBubbleUserBounds ??
				clampHudWebcamBubbleBounds(win.getBounds(), workArea);
			hudWebcamBubbleLayoutBase = current;
			hudWebcamBubbleEffectsPadTop = pad;
			const next = clampHudWebcamBubbleBounds(
				{
					x: current.x,
					y: current.y - pad,
					width: current.width,
					height: current.height + pad,
				},
				workArea,
			);
			hudWebcamBubbleUserBounds = next;
			win.setBounds(next, false);
			if (hudWebcamBubbleEffectsPadTop > 0) {
				hudWebcamBubbleLayoutBase = {
					x: next.x,
					y: next.y + hudWebcamBubbleEffectsPadTop,
					width: next.width,
					height: next.height - hudWebcamBubbleEffectsPadTop,
				};
			}
		},
	);

	ipcMain.on("hud-webcam-bubble-effects-panel-open", (event, open: boolean) => {
		let fromBubbleRenderer = false;
		try {
			const url = event.sender.getURL();
			fromBubbleRenderer =
				url.includes("windowType=hud-webcam-bubble") ||
				url.includes("windowType%3Dhud-webcam-bubble");
		} catch {
			fromBubbleRenderer = false;
		}
		const bubbleWindow = getHudWebcamBubbleWindow();
		const fromBubbleWebContents = Boolean(
			bubbleWindow &&
				!bubbleWindow.isDestroyed() &&
				event.sender.id === bubbleWindow.webContents.id,
		);
		if (!fromBubbleRenderer && !fromBubbleWebContents) {
			return;
		}
		hudWebcamBubbleEffectsPanelOpen = Boolean(open);
		syncHudWebcamBubbleEffectsPanelWindow();
	});

	ipcMain.handle("hud-webcam-bubble-effects-panel-layout-sync", () => {
		syncHudWebcamBubbleEffectsPanelWindow(true);
	});

	ipcMain.handle("hud-webcam-bubble-pipeline-settings-pull", async () => {
		const bubble = getHudWebcamBubbleWindow();
		if (!bubble || bubble.isDestroyed()) {
			return null;
		}
		try {
			return await bubble.webContents.executeJavaScript(
				"window.__hudWebcamBubbleGetPipelineSettings?.() ?? null",
				true,
			);
		} catch {
			return null;
		}
	});

	ipcMain.on("hud-webcam-bubble-pipeline-settings-push", (event, settings: unknown) => {
		const bubble = getHudWebcamBubbleWindow();
		if (!bubble || bubble.isDestroyed()) {
			return;
		}
		// Avoid echoing the bubble's own push back onto it (race can reset previewZoom).
		if (event.sender === bubble.webContents) {
			return;
		}
		bubble.webContents.send("hud-webcam-bubble-pipeline-settings", settings);
	});

	ipcMain.on("hud-webcam-bubble-move-begin", () => {
		const win = getHudWebcamBubbleWindow();
		if (!win || win.isDestroyed()) {
			return;
		}
		hudWebcamBubbleJsResizeInProgress = false;
		const size = hudWebcamBubbleAuthoritativeSize();
		hudWebcamBubbleMoveSizeLock = { ...size };
		correctHudWebcamBubbleSizeDrift(win);
	});

	ipcMain.on("hud-webcam-bubble-move-end", () => {
		const win = getHudWebcamBubbleWindow();
		hudWebcamBubbleMoveSizeLock = null;
		if (!win || win.isDestroyed()) {
			return;
		}
		correctHudWebcamBubbleSizeDrift(win);
	});

	ipcMain.on(
		"hud-webcam-bubble-resize-end",
		(_event, committed?: HudWebcamBubbleRectangle) => {
			const win = getHudWebcamBubbleWindow();
			hudWebcamBubbleJsResizeInProgress = false;
			if (!win || win.isDestroyed()) {
				return;
			}
			const workArea = getHudWebcamBubbleWorkArea();
			const next = clampHudWebcamBubbleBounds(
				committed ?? hudWebcamBubbleUserBounds ?? win.getBounds(),
				workArea,
			);
			hudWebcamBubbleUserBounds = next;
			elevateHudWebcamBubbleForEdgeResize(win);
			win.setBounds(next, false);
			restoreHudWebcamBubbleStackAfterEdgeResize(win);
			if (hudWebcamBubbleEffectsPadTop > 0) {
				hudWebcamBubbleLayoutBase = {
					x: next.x,
					y: next.y + hudWebcamBubbleEffectsPadTop,
					width: next.width,
					height: next.height - hudWebcamBubbleEffectsPadTop,
				};
			} else {
				hudWebcamBubbleLayoutBase = next;
			}
		},
	);

	ipcMain.on(
		"hud-webcam-bubble-set-bounds",
		(_event, bounds: Partial<HudWebcamBubbleRectangle>) => {
			const win = getHudWebcamBubbleWindow();
			if (!win || win.isDestroyed()) {
				return;
			}
			const workArea = getHudWebcamBubbleWorkArea();
			const current = win.getBounds();
			const locked =
				hudWebcamBubbleUserBounds ??
				({
					x: current.x,
					y: current.y,
					width: current.width,
					height: current.height,
				} satisfies HudWebcamBubbleRectangle);
			const isMoveOnly =
				bounds.width === undefined &&
				bounds.height === undefined &&
				(bounds.x !== undefined || bounds.y !== undefined);

			if (isMoveOnly) {
				const size =
					hudWebcamBubbleMoveSizeLock ??
					{ width: locked.width, height: locked.height };
				const next = clampHudWebcamBubbleBounds(
					{
						x: bounds.x ?? locked.x,
						y: bounds.y ?? locked.y,
						width: size.width,
						height: size.height,
					},
					workArea,
				);
				hudWebcamBubbleUserBounds = next;
				applyHudWebcamBubbleMovePosition(win, next);
				correctHudWebcamBubbleSizeDrift(win);
				return;
			}

			hudWebcamBubbleJsResizeInProgress = true;
			const next = clampHudWebcamBubbleBounds(
				{
					x: bounds.x ?? current.x,
					y: bounds.y ?? current.y,
					width: bounds.width ?? locked.width,
					height: bounds.height ?? locked.height,
				},
				workArea,
			);
			hudWebcamBubbleUserBounds = next;
			hudWebcamBubbleMoveSizeLock = null;
			elevateHudWebcamBubbleForEdgeResize(win);
			win.setBounds(next, false);
		},
	);

	getScreen().on("display-metrics-changed", () => {
		applyHudWebcamBubbleBoundsIfVisible();
	});

	let compositedWebcamRecordingStopResolve: ((path: string | null) => void) | null = null;
	let compositedWebcamRecordingPhaseAckResolve:
		| ((result: { ok: boolean }) => void)
		| null = null;

	ipcMain.handle(
		"hud-webcam-bubble-composited-recording-control",
		async (
			_event,
			phase: "prepare" | "begin" | "stop",
			meta?: { sessionTimestamp?: number; durationMs?: number },
		) => {
			// Recording must keep the bubble window alive even if the HUD briefly
			// marked preview inactive — otherwise prepare/begin no-op and no sidecar.
			if (phase === "prepare" || phase === "begin") {
				syncHudWebcamBubble({
					active: true,
					webcamDeviceId: hudWebcamBubbleSyncPayload.webcamDeviceId,
					recordingSessionActive: true,
				});
			}
			const bubble = getHudWebcamBubbleWindow();
			if (!bubble || bubble.isDestroyed()) {
				return phase === "stop" ? null : { ok: false };
			}
			if (phase === "stop") {
				return new Promise<string | null>((resolve) => {
					compositedWebcamRecordingStopResolve = resolve;
					bubble.webContents.send("hud-webcam-bubble-composited-recording", {
						phase: "stop",
						...meta,
					});
				});
			}
			return new Promise<{ ok: boolean }>((resolve) => {
				compositedWebcamRecordingPhaseAckResolve = resolve;
				bubble.webContents.send("hud-webcam-bubble-composited-recording", {
					phase,
					...meta,
				});
				syncHudWebcamBubbleInteractiveStack();
				setTimeout(() => {
					if (compositedWebcamRecordingPhaseAckResolve === resolve) {
						compositedWebcamRecordingPhaseAckResolve = null;
						resolve({ ok: false });
					}
				}, 8_000);
			});
		},
	);

	ipcMain.on("hud-webcam-bubble-composited-recording-result", (_event, path: string | null) => {
		compositedWebcamRecordingStopResolve?.(path ?? null);
		compositedWebcamRecordingStopResolve = null;
	});

	ipcMain.on(
		"hud-webcam-bubble-composited-recording-phase-ack",
		(_event, payload: { ok?: boolean } | null) => {
			compositedWebcamRecordingPhaseAckResolve?.({ ok: Boolean(payload?.ok) });
			compositedWebcamRecordingPhaseAckResolve = null;
		},
	);
}
