import { existsSync } from "node:fs";
import path from "node:path";
import { app } from "electron";

const MODEL_FILE_NAME = "cb.rnnn";

/**
 * Escape an absolute path for use inside an FFmpeg filtergraph option value.
 * Drive letters (`C:`) and backslashes must be escaped so `:` is not treated
 * as an option separator. Wrap in single quotes so Unicode / spaces stay intact.
 */
export function escapeFfmpegFilterPath(filePath: string): string {
	return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export function buildArnndnFilter(modelPath: string): string {
	return `arnndn=m='${escapeFfmpegFilterPath(modelPath)}'`;
}

export function resolveRnnoiseModelPath(
	env: NodeJS.ProcessEnv = process.env,
	options?: {
		resourcesPath?: string;
		appPath?: string;
		cwd?: string;
	},
): string | null {
	const override = env.RECORDLY_RNNOISE_MODEL?.trim();
	if (override && existsSync(override)) {
		return override;
	}

	const resourcesPath = options?.resourcesPath ?? process.resourcesPath;
	const appPath = options?.appPath ?? (typeof app?.getAppPath === "function" ? app.getAppPath() : "");
	const cwd = options?.cwd ?? process.cwd();

	const candidates = [
		resourcesPath ? path.join(resourcesPath, "rnnoise", MODEL_FILE_NAME) : null,
		appPath ? path.join(appPath, "electron", "resources", "rnnoise", MODEL_FILE_NAME) : null,
		appPath ? path.join(appPath, "resources", "rnnoise", MODEL_FILE_NAME) : null,
		path.join(cwd, "electron", "resources", "rnnoise", MODEL_FILE_NAME),
		path.join(cwd, "resources", "rnnoise", MODEL_FILE_NAME),
	];

	for (const candidate of candidates) {
		if (candidate && existsSync(candidate)) {
			return candidate;
		}
	}

	return null;
}

export function getRnnoiseModelPath(): string | null {
	return resolveRnnoiseModelPath();
}
