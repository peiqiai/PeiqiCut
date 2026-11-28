import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, type WebContents } from "electron";
import { supportsHudCaptureProtection } from "../../src/lib/hudCaptureProtection";
import { resolvePeiqiCameraEmbedIndexPath } from "./embedPaths";

const electronDir = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = process.env.APP_ROOT?.trim() || path.join(electronDir, "..");
const MAIN_DIST = path.join(APP_ROOT, "dist-electron");

let peiqiCameraWindow: BrowserWindow | null = null;

export function getPeiqiCameraWindow(): BrowserWindow | null {
	if (peiqiCameraWindow && !peiqiCameraWindow.isDestroyed()) {
		return peiqiCameraWindow;
	}
	return null;
}

export function isPeiqiCameraWebContents(webContents: WebContents | null): boolean {
	if (!webContents || webContents.isDestroyed()) {
		return false;
	}

	const embedWindow = getPeiqiCameraWindow();
	return Boolean(embedWindow && embedWindow.webContents === webContents);
}

function getPreloadPath(): string {
	return path.join(MAIN_DIST, "preload-peiqi-camera.cjs");
}

/** Keep the on-screen preview local-only; the separate webm holds the baked camera feed. */
export function applyPeiqiCameraCaptureProtection(win: BrowserWindow): void {
	if (!supportsHudCaptureProtection(process.platform)) {
		return;
	}

	try {
		win.setContentProtection(true);
	} catch (error) {
		console.warn("[peiqi-camera] Failed to exclude window from display capture:", error);
	}
}

/** Native show/moveTop/bounds changes can drop WDA_EXCLUDEFROMCAPTURE; reapply before WGC starts. */
export function reassertPeiqiCameraCaptureProtection(): void {
	const win = getPeiqiCameraWindow();
	if (!win || win.isDestroyed()) {
		return;
	}
	applyPeiqiCameraCaptureProtection(win);
}

export function resolvePeiqiCameraPageUrl(): string | null {
	const indexPath = resolvePeiqiCameraEmbedIndexPath(APP_ROOT);
	if (!indexPath) {
		return null;
	}
	return indexPath;
}

function createPeiqiCameraWindow(): BrowserWindow {
	const win = new BrowserWindow({
		width: 720,
		height: 405,
		minHeight: 300,
		minWidth: 300,
		alwaysOnTop: true,
		show: false,
		autoHideMenuBar: true,
		skipTaskbar: false,
		frame: false,
		hasShadow: false,
		transparent: true,
		title: "佩奇专业摄像头",
		webPreferences: {
			preload: getPreloadPath(),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: false,
			webSecurity: true,
			backgroundThrottling: false,
		},
	});

	win.setAlwaysOnTop(true, "screen-saver");
	applyPeiqiCameraCaptureProtection(win);
	win.on("show", () => {
		if (!win.isDestroyed()) {
			applyPeiqiCameraCaptureProtection(win);
		}
	});
	win.on("ready-to-show", () => {
		if (!win.isDestroyed()) {
			applyPeiqiCameraCaptureProtection(win);
			win.show();
			applyPeiqiCameraCaptureProtection(win);
		}
	});
	win.on("closed", () => {
		if (peiqiCameraWindow === win) {
			peiqiCameraWindow = null;
		}
	});

	const pagePath = resolvePeiqiCameraPageUrl();
	if (pagePath) {
		void win.loadFile(pagePath);
	}

	peiqiCameraWindow = win;
	return win;
}

export function showPeiqiCameraWindow(): { success: boolean; error?: string } {
	const pagePath = resolvePeiqiCameraPageUrl();
	if (!pagePath) {
		return {
			success: false,
			error:
				"未找到内置摄像头界面。请先运行 npm run build:camera-embed，或设置 RECORDLY_CAMERA_MASTER_ROOT。",
		};
	}

	let win = getPeiqiCameraWindow();
	if (!win) {
		win = createPeiqiCameraWindow();
	} else if (!win.webContents.getURL().includes("index.html")) {
		void win.loadFile(pagePath);
	}
	applyPeiqiCameraCaptureProtection(win);
	win.show();
	applyPeiqiCameraCaptureProtection(win);
	win.moveTop();
	applyPeiqiCameraCaptureProtection(win);
	return { success: true };
}

export type PeiqiRemoteRecordingAction = "start" | "stop";

export function dispatchPeiqiRemoteRecording(action: PeiqiRemoteRecordingAction): {
	success: boolean;
	error?: string;
} {
	const win = getPeiqiCameraWindow();
	if (!win) {
		const opened = showPeiqiCameraWindow();
		if (!opened.success) {
			return opened;
		}
	}
	const target = getPeiqiCameraWindow();
	if (!target) {
		return { success: false, error: "无法创建专业摄像头窗口。" };
	}

	const send = () => {
		target.webContents.send("peiqi-camera:remote-recording", action);
		applyPeiqiCameraCaptureProtection(target);
		target.show();
		applyPeiqiCameraCaptureProtection(target);
		target.moveTop();
		applyPeiqiCameraCaptureProtection(target);
	};

	if (target.webContents.isLoading()) {
		target.webContents.once("did-finish-load", send);
	} else {
		send();
	}

	return { success: true };
}

function waitForPeiqiWebContentsReady(
	webContents: WebContents,
	timeoutMs: number,
): Promise<void> {
	if (!webContents.isLoading()) {
		return Promise.resolve();
	}
	return new Promise((resolve) => {
		const finish = () => {
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(finish, Math.max(200, timeoutMs));
		webContents.once("did-finish-load", finish);
	});
}

export async function ensurePeiqiCameraWindowForRecording(
	warmupMs: number,
	options?: { embeddedFastSync?: boolean },
): Promise<{
	success: boolean;
	error?: string;
}> {
	const opened = showPeiqiCameraWindow();
	if (!opened.success) {
		return opened;
	}
	const win = getPeiqiCameraWindow();
	if (options?.embeddedFastSync && win) {
		await waitForPeiqiWebContentsReady(win.webContents, 2_500);
		return { success: true };
	}
	const delayMs = Math.max(0, Math.round(warmupMs));
	if (delayMs > 0) {
		await new Promise((resolve) => setTimeout(resolve, delayMs));
	}
	reassertPeiqiCameraCaptureProtection();
	return { success: true };
}