import { type IpcRendererEvent, contextBridge, ipcRenderer } from "electron";
import { electronAPI } from "@electron-toolkit/preload";

const api = {
	quit: (): void => ipcRenderer.send("quit"),
	minimizeToTray: (): void => ipcRenderer.send("minimize-to-tray"),
	downloadProgress: (callback: (progress: unknown) => void): void => {
		ipcRenderer.on("downloadProgress", (_event, progress) => {
			callback(progress);
		});
	},
	toggleRound: (opt: { aspectRatio: number; width: number; height: number }): void => {
		ipcRenderer.send("toggleRound", opt);
	},
	contextMenu: (): void => {
		ipcRenderer.send("contextMenu");
	},
	version: (callback: (version: string) => void): void => {
		ipcRenderer.on("version", (_event: IpcRendererEvent, version) => callback(version));
	},
	toggleFullscreen: (): void => {
		ipcRenderer.send("toggleFullscreen");
	},
	openNewCamera: (): void => {
		ipcRenderer.send("openNewWindow");
	},
	saveRecording: (
		data: ArrayBuffer,
		name: string,
		dir?: string,
	): Promise<{ path: string } | { error: string }> =>
		ipcRenderer.invoke("save-recording", { data, name, dir }),
	getDefaultRecordDir: (): Promise<string> => ipcRenderer.invoke("default-recording-dir"),
	pickRecordingDir: (): Promise<{ dir: string } | null> =>
		ipcRenderer.invoke("pick-recording-dir"),
	openRecordingsFolder: (dir?: string): Promise<void> =>
		ipcRenderer.invoke("peiqi-camera:open-recordings-folder", dir),
	axios: (): Promise<unknown> => ipcRenderer.invoke("axios"),
	pickBackgroundImage: (): Promise<
		{ dataUrl: string; name: string } | { error: string } | null
	> => ipcRenderer.invoke("pick-background-image"),
	pickBackgroundVideo: (): Promise<
		{ path: string; name: string } | { error: string } | null
	> => ipcRenderer.invoke("pick-background-video"),
	readBackgroundVideo: (filePath: string): Promise<Uint8Array | null> =>
		ipcRenderer.invoke("read-background-video", filePath),
	onRemoteRecording: (callback: (action: "start" | "stop") => void): (() => void) => {
		const handler = (_event: IpcRendererEvent, action: "start" | "stop") => {
			if (action === "start" || action === "stop") {
				callback(action);
			}
		};
		ipcRenderer.on("peiqi-camera:remote-recording", handler);
		return () => ipcRenderer.removeListener("peiqi-camera:remote-recording", handler);
	},
};

const licenseApi = {
	status: (): Promise<unknown> => ipcRenderer.invoke("license:status"),
	machineId: (): Promise<string> => ipcRenderer.invoke("license:machine-id"),
	activate: (code: string): Promise<unknown> => ipcRenderer.invoke("license:activate", code),
	renew: (): Promise<unknown> => ipcRenderer.invoke("license:renew"),
	config: (): Promise<unknown> => ipcRenderer.invoke("license:config"),
	reset: (): Promise<unknown> => ipcRenderer.invoke("license:reset"),
};

const updateApi = {
	check: (): Promise<unknown> => ipcRenderer.invoke("update:check"),
	download: (url: string): Promise<unknown> => ipcRenderer.invoke("update:download", url),
	install: (file: string): Promise<unknown> => ipcRenderer.invoke("update:install", file),
	openDownload: (url: string): Promise<unknown> =>
		ipcRenderer.invoke("update:open-download", url),
	config: (): Promise<unknown> => ipcRenderer.invoke("update:config"),
	onAvailable: (cb: (info: unknown) => void): (() => void) => {
		const h = (_e: IpcRendererEvent, info: unknown): void => cb(info);
		ipcRenderer.on("update:available", h);
		return () => ipcRenderer.removeListener("update:available", h);
	},
	onProgress: (cb: (pct: number) => void): (() => void) => {
		const h = (_e: IpcRendererEvent, pct: number): void => cb(pct);
		ipcRenderer.on("update:progress", h);
		return () => ipcRenderer.removeListener("update:progress", h);
	},
};

contextBridge.exposeInMainWorld("electron", electronAPI);
contextBridge.exposeInMainWorld("api", api);
contextBridge.exposeInMainWorld("excaliLicense", licenseApi);
contextBridge.exposeInMainWorld("excaliUpdate", updateApi);
contextBridge.exposeInMainWorld("__RECORDLY_PEIQI_EMBED__", true);