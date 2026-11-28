import fs from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	isPeiqiCameraEmbedAvailable,
	resolvePeiqiCameraEmbedIndexPath,
} from "../peiqiCamera/embedPaths";
import {
	clearPeiqiCameraLastSavedRecordingPath,
	resetPeiqiCameraRecordingWaitState,
} from "../peiqiCamera/peiqiCameraRecordingState";
import { setPeiqiEmbedSessionRecordingsDir } from "../peiqiCamera/peiqiEmbedSession";
import {
	dispatchPeiqiRemoteRecording,
	ensurePeiqiCameraWindowForRecording,
	getPeiqiCameraWindow,
	showPeiqiCameraWindow,
} from "../peiqiCamera/peiqiCameraWindow";
import { app } from "electron";
import { getRecordingsDir } from "./utils";

export type CompanionCameraCommand = "start" | "stop";

/** Shipped under `process.resourcesPath/peiqi-camera/` when staged for Windows builds. */
export const BUNDLED_CAMERA_DIR = "peiqi-camera";
export const BUNDLED_CAMERA_EXE_NAME = "佩奇桌面摄像头.exe";

/** Standalone Peiqi builds may ship under either name. */
export const COMPANION_CAMERA_EXE_NAMES = [
	BUNDLED_CAMERA_EXE_NAME,
	"peiqi-camera.exe",
] as const;

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function spawnDetached(exePath: string, args: string[] = []) {
	const child = spawn(exePath, args, {
		cwd: path.dirname(exePath),
		detached: true,
		stdio: "ignore",
		windowsHide: true,
	});
	child.unref();
}

export function companionCameraInstallDirs(): string[] {
	const dirs: string[] = [];
	if (process.resourcesPath) {
		dirs.push(path.join(process.resourcesPath, BUNDLED_CAMERA_DIR));
	}
	dirs.push(path.join(process.cwd(), "resources", BUNDLED_CAMERA_DIR));

	const masterDist = process.env.RECORDLY_CAMERA_MASTER_DIST?.trim();
	if (masterDist) {
		dirs.push(path.join(masterDist, "win-unpacked"));
		dirs.push(masterDist);
	}

	const peiqiDist = process.env.PEIQI_CAMERA_DIST?.trim();
	if (peiqiDist) {
		dirs.push(peiqiDist);
	}

	const defaultCameraMaster = path.join(
		"F:",
		"个人独立开发项目",
		"camera-master",
		"dist",
		"win-unpacked",
	);
	dirs.push(defaultCameraMaster);
	dirs.push(path.join(defaultCameraMaster, "..", ".."));
	dirs.push(path.join("D:", "peiqi-camera"));

	try {
		const recordlyExe = app.getPath("exe");
		const recordlyDir = path.dirname(recordlyExe);
		dirs.push(path.join(recordlyDir, BUNDLED_CAMERA_DIR));
		dirs.push(path.join(recordlyDir, "..", BUNDLED_CAMERA_DIR));
	} catch {
		// ignore before app ready in tests
	}

	const localAppData = process.env.LOCALAPPDATA?.trim();
	if (localAppData) {
		dirs.push(path.join(localAppData, "Programs", BUNDLED_CAMERA_DIR));
		dirs.push(path.join(localAppData, BUNDLED_CAMERA_DIR));
	}

	const appData = process.env.APPDATA?.trim();
	if (appData) {
		dirs.push(path.join(appData, BUNDLED_CAMERA_DIR));
	}

	return [...new Set(dirs.filter(Boolean))];
}

export function bundledCompanionCameraCandidates(): string[] {
	const candidates: string[] = [];
	for (const dir of companionCameraInstallDirs()) {
		for (const name of COMPANION_CAMERA_EXE_NAMES) {
			candidates.push(path.join(dir, name));
		}
	}
	return candidates;
}

export function findBundledCompanionCameraExe(): string | null {
	for (const candidate of bundledCompanionCameraCandidates()) {
		if (candidate && fs.existsSync(candidate)) {
			return candidate;
		}
	}
	return null;
}

/** When Peiqi is already running, reuse its install path for `--recordly-camera=` IPC. */
export function discoverRunningCompanionCameraExe(): string | null {
	if (process.platform !== "win32") {
		return null;
	}
	try {
		const filter = COMPANION_CAMERA_EXE_NAMES.map(
			(name) => `Name='${name.replace(/'/g, "''")}'`,
		).join(" OR ");
		const script = `Get-CimInstance Win32_Process -Filter "${filter}" | Select-Object -ExpandProperty ExecutablePath -First 1`;
		const out = execFileSync(
			"powershell.exe",
			["-NoProfile", "-NonInteractive", "-Command", script],
			{ encoding: "utf8", timeout: 5000, windowsHide: true },
		).trim();
		if (out && fs.existsSync(out)) {
			return out;
		}
	} catch {
		// ignore — fallback to on-disk search
	}
	return null;
}

export type CompanionCameraResolveOptions = {
	prefsExePath?: string;
	/** When true (default), prefer the copy under extraResources. */
	useBundled?: boolean;
	envPath?: string;
};

/**
 * 联动佩奇桌面摄像头（camera-master）：
 * 只 spawn 一次并带上 `--recordly-camera=start|stop`。
 * 冷启动时佩奇从首个 argv 处理；已运行时由佩奇 single-instance / second-instance 接收。
 * （旧逻辑会先无参冷启动再带参启动，一次 start 起两个进程。）
 */
export async function runCompanionCameraCommand(options: {
	exePath: string;
	command: CompanionCameraCommand;
	warmupMs: number;
	launchBeforeStart: boolean;
	/** When set, do not block longer than this while launching the external camera app. */
	startBudgetMs?: number;
}): Promise<{ success: boolean; error?: string }> {
	const exePath = options.exePath.trim();
	if (!exePath) {
		return {
			success: false,
			error:
				"未找到独立佩奇摄像头程序（佩奇桌面摄像头.exe 或 peiqi-camera.exe）。请先在「更多」里选择 .exe，或保持佩奇在运行后再录屏。",
		};
	}
	if (!fs.existsSync(exePath)) {
		return { success: false, error: `找不到摄像头程序：${exePath}` };
	}

	const arg = `--recordly-camera=${options.command}`;

	try {
		spawnDetached(exePath, [arg]);

		if (options.command === "start") {
			let waitMs = 0;
			if (options.launchBeforeStart) {
				waitMs =
					typeof options.startBudgetMs === "number"
						? Math.min(
								Math.max(0, options.warmupMs),
								Math.max(0, options.startBudgetMs),
							)
						: Math.max(0, options.warmupMs);
			} else {
				waitMs =
					typeof options.startBudgetMs === "number"
						? Math.min(400, Math.max(0, options.startBudgetMs))
						: 400;
			}
			if (waitMs > 0) {
				await delay(waitMs);
			}
		}
		return { success: true };
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export function resolveCompanionCameraExe(
	options: CompanionCameraResolveOptions = {},
): string {
	const prefsPath = options.prefsExePath?.trim();
	if (prefsPath) {
		return prefsPath;
	}

	const envPath = options.envPath ?? process.env.RECORDLY_COMPANION_CAMERA_EXE?.trim();
	if (envPath) {
		return envPath;
	}

	const onDisk = findBundledCompanionCameraExe();
	if (onDisk) {
		return onDisk;
	}

	const running = discoverRunningCompanionCameraExe();
	if (running) {
		return running;
	}

	return "";
}

export async function openCompanionCameraWindow(options: {
	exePath: string;
	warmupMs?: number;
}): Promise<{ success: boolean; error?: string }> {
	const exePath = resolveCompanionCameraExe({
		prefsExePath: options.exePath,
	});
	if (!exePath) {
		return {
			success: false,
			error:
				"未找到佩奇摄像头。请运行 npm run build:camera-embed，或在「更多」中指定外部 .exe。",
		};
	}
	if (!fs.existsSync(exePath)) {
		return { success: false, error: `找不到摄像头程序：${exePath}` };
	}
	try {
		spawnDetached(exePath);
		const warmupMs = Math.max(0, options.warmupMs ?? 0);
		if (warmupMs > 0) {
			await delay(warmupMs);
		}
		return { success: true, error: undefined };
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export function companionCameraWarmupFromPrefs(
	prefs: Record<string, unknown>,
	fallback = 4000,
): number {
	const raw = prefs.companionCameraWarmupMs;
	return typeof raw === "number" && Number.isFinite(raw) && raw >= 0
		? Math.round(raw)
		: fallback;
}

export function companionCameraUseBundledFromPrefs(prefs: Record<string, unknown>): boolean {
	return prefs.companionCameraUseBundled !== false;
}

function recordlyAppRoot(): string {
	return (
		process.env.APP_ROOT ??
		path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..")
	);
}

export function resolveEmbeddedPeiqiCameraIndexPath(): string | null {
	return resolvePeiqiCameraEmbedIndexPath(recordlyAppRoot());
}

export function isEmbeddedPeiqiCameraAvailable(): boolean {
	return isPeiqiCameraEmbedAvailable(recordlyAppRoot());
}

/** OBS 开录时是否联动佩奇：开启「OBS 录制时联动」即可，不必再勾工具栏同步。 */
export function shouldAutoSyncCompanionCamera(prefs: Record<string, unknown>): boolean {
	if (shouldUseEmbeddedPeiqiCamera(prefs)) {
		return true;
	}
	if (getPeiqiCameraWindow()) {
		return true;
	}
	return prefs.companionCameraEnabled === true;
}

/** Recordly 本机（非 OBS）工具栏录制是否联动佩奇（需显式开启）。 */
export function shouldSyncCompanionWithRecordlyCapture(
	prefs: Record<string, unknown>,
): boolean {
	return prefs.companionCameraSyncRecordly === true;
}

/** Start Peiqi only when toolbar sync is explicitly on (not via OBS companion flag alone). */
export function shouldStartCompanionWithRecordlyRecording(
	prefs: Record<string, unknown>,
): boolean {
	return shouldSyncCompanionWithRecordlyCapture(prefs);
}

/** Manual Peiqi control: no Recordly-driven stop unless toolbar sync is explicitly on. */
export function shouldStopCompanionWithRecordlyRecording(
	prefs: Record<string, unknown>,
): boolean {
	return shouldSyncCompanionWithRecordlyCapture(prefs);
}

/** Cap how long screen recording waits for Peiqi cold start; capture continues either way. */
export const RECORDLY_COMPANION_START_BUDGET_MS = 1_200;

/** Stop Peiqi when OBS stops if OBS companion sync is on (opt out via companionCameraStopWithObs). */
export function shouldStopCompanionOnObsStop(prefs: Record<string, unknown>): boolean {
	if (!shouldAutoSyncCompanionCamera(prefs)) {
		return false;
	}
	return prefs.companionCameraStopWithObs !== false;
}

/**
 * Use the in-process camera-embed window when available so Recordly can apply
 * WDA_EXCLUDEFROMCAPTURE. The standalone 佩奇桌面摄像头.exe is a separate process;
 * Recordly cannot set capture protection on its HWND.
 */
export function shouldUseEmbeddedPeiqiCamera(prefs: Record<string, unknown>): boolean {
	const explicitExe =
		typeof prefs.companionCameraExePath === "string" && prefs.companionCameraExePath.trim();
	if (explicitExe) {
		return false;
	}
	if (prefs.companionCameraUseBundled === false) {
		return false;
	}
	return isEmbeddedPeiqiCameraAvailable();
}

async function runEmbeddedCompanionCamera(
	mode: "start" | "stop" | "open",
	warmupMs: number,
): Promise<{ success: boolean; error?: string; skipped?: boolean; embedded?: boolean }> {
	if (mode === "open") {
		return { ...showPeiqiCameraWindow(), embedded: true };
	}
	if (mode === "start") {
		resetPeiqiCameraRecordingWaitState();
		setPeiqiEmbedSessionRecordingsDir(await getRecordingsDir());
		const ready = await ensurePeiqiCameraWindowForRecording(warmupMs, {
			embeddedFastSync: true,
		});
		if (!ready.success) {
			return ready;
		}
		return { ...dispatchPeiqiRemoteRecording("start"), embedded: true };
	}
	clearPeiqiCameraLastSavedRecordingPath();
	return { ...dispatchPeiqiRemoteRecording("stop"), embedded: true };
}

export async function executeCompanionCameraFromPrefs(
	prefs: Record<string, unknown>,
	mode: "start" | "stop" | "open",
	options?: { startBudgetMs?: number },
): Promise<{ success: boolean; error?: string; skipped?: boolean; embedded?: boolean }> {
	const warmupMs = companionCameraWarmupFromPrefs(prefs);
	const startBudgetMs = options?.startBudgetMs;

	if (shouldUseEmbeddedPeiqiCamera(prefs)) {
		const effectiveWarmup =
			mode === "start" && typeof startBudgetMs === "number"
				? Math.min(warmupMs, startBudgetMs)
				: warmupMs;
		return runEmbeddedCompanionCamera(mode, effectiveWarmup);
	}

	const exePath = resolveCompanionCameraExe({
		prefsExePath:
			typeof prefs.companionCameraExePath === "string"
				? prefs.companionCameraExePath
				: undefined,
		useBundled: companionCameraUseBundledFromPrefs(prefs),
	});

	if (mode === "open") {
		return openCompanionCameraWindow({ exePath, warmupMs: Math.min(warmupMs, 1500) });
	}

	return runCompanionCameraCommand({
		exePath,
		command: mode,
		warmupMs,
		launchBeforeStart: mode === "start",
		startBudgetMs: mode === "start" ? startBudgetMs : undefined,
	});
}

export async function runCompanionCameraWithRecordlyCapture(
	command: "start" | "stop",
	prefs: Record<string, unknown>,
): Promise<{ success: boolean; error?: string; skipped?: boolean }> {
	if (command === "start") {
		if (!shouldStartCompanionWithRecordlyRecording(prefs)) {
			return { success: true, skipped: true };
		}
		const work = executeCompanionCameraFromPrefs(prefs, "start", {
			startBudgetMs: RECORDLY_COMPANION_START_BUDGET_MS,
		});
		const raced = await Promise.race([
			work,
			delay(RECORDLY_COMPANION_START_BUDGET_MS).then(() => ({
				success: true as const,
			})),
		]);
		if (!raced.success && !("skipped" in raced && raced.skipped)) {
			return raced;
		}
		return { success: true };
	}

	if (!shouldStopCompanionWithRecordlyRecording(prefs)) {
		return { success: true, skipped: true };
	}
	return executeCompanionCameraFromPrefs(prefs, "stop");
}

export async function companionWebmSearchDirs(videoPath?: string): Promise<string[]> {
	const dirs = new Set<string>();
	const trimmed = videoPath?.trim();
	if (trimmed) {
		dirs.add(path.dirname(trimmed));
	}
	try {
		dirs.add(await getRecordingsDir());
	} catch {
		// ignore
	}
	const videos = app.getPath("videos");
	dirs.add(videos);
	dirs.add(path.join(videos, "camera-master"));
	dirs.add(path.join(app.getPath("userData"), "recordings"));
	const appData = app.getPath("appData");
	dirs.add(path.join(appData, "peiqi-camera"));
	dirs.add(path.join(appData, "peiqi-camera", "recordings"));
	return [...dirs].filter(Boolean);
}

export type CompanionWebmSearchOptions = {
	/** 放宽时间窗：最近 N 毫秒内改动的 webm 也算（佩奇后停录时 notBefore 可能偏紧）。 */
	relaxed?: boolean;
	maxAgeMs?: number;
	notBeforeSlackMs?: number;
};

/** 独立佩奇将 webm 写在录制目录；停录后按修改时间匹配最近的佩奇文件。 */
export async function findLatestCompanionWebmRecording(
	searchDirs: string[],
	notBeforeMs: number,
	options?: CompanionWebmSearchOptions,
): Promise<string | null> {
	const uniqueDirs = [...new Set(searchDirs.map((d) => d.trim()).filter(Boolean))];
	const slackMs = options?.notBeforeSlackMs ?? 120_000;
	const maxAgeMs = options?.maxAgeMs ?? 45 * 60_000;
	const relaxed = options?.relaxed === true;
	const now = Date.now();
	let best: { path: string; mtimeMs: number } | null = null;
	for (const dir of uniqueDirs) {
		let entries: import("node:fs").Dirent[];
		try {
			entries = await fs.promises.readdir(dir, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			if (!entry.isFile() || !/\.webm$/iu.test(entry.name)) {
				continue;
			}
			if (/-webcam\.webm$/iu.test(entry.name)) {
				continue;
			}
			const fullPath = path.join(dir, entry.name);
			try {
				const stat = await fs.promises.stat(fullPath);
				const passesStrict = stat.mtimeMs >= notBeforeMs - slackMs;
				const passesRelaxed = relaxed && stat.mtimeMs >= now - maxAgeMs;
				if (!passesStrict && !passesRelaxed) {
					continue;
				}
				if (!best || stat.mtimeMs > best.mtimeMs) {
					best = { path: fullPath, mtimeMs: stat.mtimeMs };
				}
			} catch {
				continue;
			}
		}
	}
	return best?.path ?? null;
}

export {
	waitForPeiqiCameraRecordingSaved,
	peekLastPeiqiCameraRecordingPath,
} from "../peiqiCamera/peiqiCameraRecordingState";