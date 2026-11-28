import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const EMBED_DIR_NAMES = ["camera-embed", "peiqi-camera-embed"] as const;

function existsFile(filePath: string): boolean {
	try {
		return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
	} catch {
		return false;
	}
}

/** Candidate roots that contain `index.html` for the embedded Vue camera UI. */
export function peiqiCameraEmbedIndexCandidates(appRoot: string): string[] {
	const candidates: string[] = [];

	if (process.resourcesPath) {
		for (const dirName of EMBED_DIR_NAMES) {
			candidates.push(path.join(process.resourcesPath, dirName, "index.html"));
		}
	}

	for (const dirName of EMBED_DIR_NAMES) {
		candidates.push(path.join(appRoot, "public", dirName, "index.html"));
		candidates.push(path.join(appRoot, "dist", dirName, "index.html"));
	}

	const masterRoot = process.env.RECORDLY_CAMERA_MASTER_ROOT?.trim();
	if (masterRoot) {
		candidates.push(path.join(masterRoot, "out", "renderer", "index.html"));
	}

	const masterOut = process.env.RECORDLY_CAMERA_MASTER_OUT?.trim();
	if (masterOut) {
		candidates.push(path.join(masterOut, "index.html"));
	}

	return candidates;
}

export function resolvePeiqiCameraEmbedIndexPath(appRoot: string): string | null {
	for (const candidate of peiqiCameraEmbedIndexCandidates(appRoot)) {
		if (candidate && existsFile(candidate)) {
			return candidate;
		}
	}
	return null;
}

export function isPeiqiCameraEmbedAvailable(appRoot: string): boolean {
	return resolvePeiqiCameraEmbedIndexPath(appRoot) !== null;
}

export function getPeiqiCameraTrustedEmbedDocumentUrls(appRoot: string): string[] {
	const indexPath = resolvePeiqiCameraEmbedIndexPath(appRoot);
	if (!indexPath) {
		return [];
	}

	return [pathToFileURL(indexPath).href];
}