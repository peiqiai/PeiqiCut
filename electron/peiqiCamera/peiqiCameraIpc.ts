import fs from "node:fs/promises";
import path from "node:path";
import {
	app,
	BrowserWindow,
	dialog,
	ipcMain,
	Menu,
	shell,
	type MenuItemConstructorOptions,
} from "electron";
import { getRecordingsDir } from "../ipc/utils";
import { getPeiqiEmbedSessionRecordingsDir } from "./peiqiEmbedSession";
import { notifyPeiqiCameraRecordingSaved, resetPeiqiCameraRecordingWaitState } from "./peiqiCameraRecordingState";
import {
	getPeiqiCameraWindow,
	reassertPeiqiCameraCaptureProtection,
	showPeiqiCameraWindow,
} from "./peiqiCameraWindow";

const PEIQI_CAMERA_CHANNEL = "peiqi-camera:embed";

function isPeiqiCameraSender(webContents: Electron.WebContents): boolean {
	const embedWindow = getPeiqiCameraWindow();
	if (embedWindow && embedWindow.webContents === webContents) {
		return true;
	}
	const url = webContents.getURL();
	return (
		url.includes("camera-embed") ||
		url.includes("/out/renderer/") ||
		url.includes("/renderer/index.html")
	);
}

async function resolvePeiqiRecordingOutputDir(custom?: string): Promise<string> {
	const dir = typeof custom === "string" ? custom.trim() : "";
	if (dir) {
		return dir;
	}
	const sessionDir = getPeiqiEmbedSessionRecordingsDir();
	if (sessionDir) {
		return sessionDir;
	}
	return getRecordingsDir();
}

function backgroundDir(): string {
	return path.join(app.getPath("userData"), "peiqi-camera", "backgrounds");
}

const EMBED_LICENSE_STATUS = {
	activated: true,
	perpetual: true,
	master: true,
	trialDaysLeft: 0,
	trialExpired: false,
	embed: true,
	label: "Recordly 内置 · 已授权",
};

export function registerPeiqiCameraIpcHandlers(): void {
	ipcMain.on("openNewWindow", () => {
		showPeiqiCameraWindow();
	});

	ipcMain.on("quit", (event) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return;
		}
		const win = BrowserWindow.fromWebContents(event.sender);
		win?.hide();
	});

	ipcMain.on("minimize-to-tray", (event) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return;
		}
		BrowserWindow.fromWebContents(event.sender)?.hide();
	});

	ipcMain.on(
		"toggleRound",
		(
			event,
			opt: { aspectRatio: number; width?: number; height?: number },
		) => {
			if (!isPeiqiCameraSender(event.sender)) {
				return;
			}
			const win = BrowserWindow.fromWebContents(event.sender);
			if (!win) {
				return;
			}
			win.setAspectRatio(opt.aspectRatio);
			const { height } = win.getBounds();
			if (opt.aspectRatio === 1) {
				win.setBounds({ width: height, height });
			} else {
				win.setBounds({ width: Math.floor(height * 1.7), height });
			}
			reassertPeiqiCameraCaptureProtection();
		},
	);

	ipcMain.on("toggleFullscreen", (event) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return;
		}
		const win = BrowserWindow.fromWebContents(event.sender);
		if (!win) {
			return;
		}
		win.setFullScreen(!win.isFullScreen());
		win.setAspectRatio(16 / 9);
		reassertPeiqiCameraCaptureProtection();
	});

	ipcMain.on("contextMenu", (event) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return;
		}
		const win = BrowserWindow.fromWebContents(event.sender);
		if (!win) {
			return;
		}
		const template: MenuItemConstructorOptions[] = [
			{
				label: "隐藏摄像头窗口",
				click: () => win.hide(),
			},
			{
				label: "在资源管理器中打开录制文件夹",
				click: async () => {
					const dir = await resolvePeiqiRecordingOutputDir();
					await fs.mkdir(dir, { recursive: true });
					await shell.openPath(dir);
				},
			},
		];
		Menu.buildFromTemplate(template).popup({ window: win });
	});

	ipcMain.handle("pick-background-image", async (event) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return null;
		}
		const win = BrowserWindow.fromWebContents(event.sender);
		const options: Electron.OpenDialogOptions = {
			title: "选择背景图片",
			properties: ["openFile"],
			filters: [{ name: "图片", extensions: ["jpg", "jpeg", "png", "webp", "bmp"] }],
		};
		const result = win
			? await dialog.showOpenDialog(win, options)
			: await dialog.showOpenDialog(options);
		if (result.canceled || !result.filePaths.length) {
			return null;
		}
		const filePath = result.filePaths[0];
		try {
			const buffer = await fs.readFile(filePath);
			if (buffer.byteLength > 16 * 1024 * 1024) {
				return { error: "图片超过 16MB，请换一张小一点的图片" };
			}
			const ext = path.extname(filePath).slice(1).toLowerCase();
			const mime =
				ext === "jpg" || ext === "jpeg"
					? "image/jpeg"
					: ext === "webp"
						? "image/webp"
						: ext === "bmp"
							? "image/bmp"
							: "image/png";
			return {
				dataUrl: `data:${mime};base64,${buffer.toString("base64")}`,
				name: path.basename(filePath),
			};
		} catch (err) {
			return { error: `读取图片失败：${err instanceof Error ? err.message : String(err)}` };
		}
	});

	ipcMain.handle("pick-background-video", async (event) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return null;
		}
		const win = BrowserWindow.fromWebContents(event.sender);
		const options: Electron.OpenDialogOptions = {
			title: "选择背景视频",
			properties: ["openFile"],
			filters: [{ name: "视频", extensions: ["mp4", "webm", "m4v", "mov"] }],
		};
		const result = win
			? await dialog.showOpenDialog(win, options)
			: await dialog.showOpenDialog(options);
		if (result.canceled || !result.filePaths.length) {
			return null;
		}
		const filePath = result.filePaths[0];
		try {
			const info = await fs.stat(filePath);
			if (info.size > 80 * 1024 * 1024) {
				return { error: "视频超过 80MB，请先压缩（建议 720p / 8~15 秒）" };
			}
			const dir = backgroundDir();
			await fs.mkdir(dir, { recursive: true });
			const target = path.join(dir, `bg-${Date.now()}${path.extname(filePath).toLowerCase()}`);
			const bytes = await fs.readFile(filePath);
			await fs.writeFile(target, new Uint8Array(bytes));
			return { path: target, name: path.basename(filePath) };
		} catch (err) {
			return { error: `读取视频失败：${err instanceof Error ? err.message : String(err)}` };
		}
	});

	ipcMain.handle("read-background-video", async (event, filePath: string) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return null;
		}
		try {
			const dir = backgroundDir();
			if (typeof filePath !== "string" || !filePath.startsWith(dir)) {
				return null;
			}
			const info = await fs.stat(filePath).catch(() => null);
			if (!info?.isFile()) {
				return null;
			}
			return await fs.readFile(filePath);
		} catch {
			return null;
		}
	});

	ipcMain.handle("default-recording-dir", async (event) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return getRecordingsDir();
		}
		return resolvePeiqiRecordingOutputDir();
	});

	ipcMain.handle("pick-recording-dir", async (event) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return null;
		}
		const win = BrowserWindow.fromWebContents(event.sender);
		const options: Electron.OpenDialogOptions = {
			title: "选择录制保存位置",
			properties: ["openDirectory", "createDirectory"],
			defaultPath: await resolvePeiqiRecordingOutputDir(),
		};
		const result = win
			? await dialog.showOpenDialog(win, options)
			: await dialog.showOpenDialog(options);
		if (result.canceled || !result.filePaths.length) {
			return null;
		}
		return { dir: result.filePaths[0] };
	});

	ipcMain.handle(
		"save-recording",
		async (
			event,
			payload: { data: ArrayBuffer; name: string; dir?: string },
		): Promise<{ path: string } | { error: string }> => {
			if (!isPeiqiCameraSender(event.sender)) {
				return { error: "非专业摄像头窗口。" };
			}
			try {
				const dir = await resolvePeiqiRecordingOutputDir(payload.dir);
				await fs.mkdir(dir, { recursive: true });
				const safeName = payload.name.replace(/[\\/:*?"<>|]/g, "-");
				const target = path.join(dir, safeName);
				await fs.writeFile(target, new Uint8Array(payload.data));
				notifyPeiqiCameraRecordingSaved(target);
				event.sender.send(`${PEIQI_CAMERA_CHANNEL}:recording-saved`, { path: target });
				return { path: target };
			} catch (err) {
				return { error: err instanceof Error ? err.message : String(err) };
			}
		},
	);

	ipcMain.handle("peiqi-camera:open-recordings-folder", async (event, custom?: string) => {
		if (!isPeiqiCameraSender(event.sender)) {
			return;
		}
		const dir = await resolvePeiqiRecordingOutputDir(custom);
		await fs.mkdir(dir, { recursive: true });
		await shell.openPath(dir);
	});

	// Embed stubs — license / updater stripped in Recordly bundle (follow-up: real policy).
	ipcMain.handle("license:status", () => EMBED_LICENSE_STATUS);
	ipcMain.handle("license:machine-id", () => "RECORDLY-EMBED");
	ipcMain.handle("license:activate", () => ({
		ok: true,
		status: EMBED_LICENSE_STATUS,
	}));
	ipcMain.handle("license:renew", () => ({
		ok: true,
		status: EMBED_LICENSE_STATUS,
	}));
	ipcMain.handle("license:reset", () => ({ ok: true }));
	ipcMain.handle("license:config", () => ({
		apiBase: "",
		appCode: "recordly-embed",
		trialDays: 0,
		badgeMode: "never",
	}));

	ipcMain.handle("update:check", () => ({ ok: true, updateAvailable: false }));
	ipcMain.handle("update:download", () => ({ ok: false, message: "内置版由 Recordly 统一更新" }));
	ipcMain.handle("update:install", () => ({ ok: false }));
	ipcMain.handle("update:open-download", () => ({ ok: true }));
	ipcMain.handle("update:config", () => ({
		feedUrl: "",
		portable: true,
		current: app.getVersion(),
	}));

	ipcMain.handle("axios", async () => {
		throw new Error("内置摄像头未启用独立授权网络请求");
	});

	ipcMain.handle("peiqi-camera:recording-wait-reset", () => {
		resetPeiqiCameraRecordingWaitState();
		return { success: true };
	});
}