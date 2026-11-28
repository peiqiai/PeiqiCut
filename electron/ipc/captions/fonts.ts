import fs from "node:fs/promises";
import path from "node:path";
import { dialog } from "electron";
import { USER_DATA_PATH } from "../../appPaths";

/**
 * User-imported caption fonts live in `<userData>/caption-fonts` as plain files.
 * The directory is the single source of truth: the renderer lists it on startup,
 * reads each file back, and registers it with the CSS Font Loading API.
 */

const CAPTION_FONT_DIR = path.join(USER_DATA_PATH, "caption-fonts");
const ALLOWED_EXTENSIONS = [".ttf", ".otf"];
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export interface InstalledCaptionFont {
	id: string;
	name: string;
	fileName: string;
}

function isAllowedExtension(filePath: string) {
	return ALLOWED_EXTENSIONS.includes(path.extname(filePath).toLowerCase());
}

/** Stable, filesystem-safe id derived from the original file name. */
function toFontId(fileName: string) {
	const stem = path.basename(fileName, path.extname(fileName));
	const slug = stem
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 56);
	return slug || `font-${Date.now().toString(36)}`;
}

function toDisplayName(fileName: string) {
	return path.basename(fileName, path.extname(fileName)).slice(0, 80) || "Imported font";
}

async function ensureDir() {
	await fs.mkdir(CAPTION_FONT_DIR, { recursive: true });
}

async function resolveFontPath(id: string) {
	if (!ID_PATTERN.test(id)) {
		return null;
	}
	for (const extension of ALLOWED_EXTENSIONS) {
		const candidate = path.join(CAPTION_FONT_DIR, `${id}${extension}`);
		try {
			await fs.access(candidate);
			return candidate;
		} catch {
			// try the next extension
		}
	}
	return null;
}

export async function listCaptionFonts(): Promise<InstalledCaptionFont[]> {
	try {
		await ensureDir();
		const entries = await fs.readdir(CAPTION_FONT_DIR, { withFileTypes: true });
		const fonts: InstalledCaptionFont[] = [];
		for (const entry of entries) {
			if (!entry.isFile() || !isAllowedExtension(entry.name)) {
				continue;
			}
			fonts.push({
				id: toFontId(entry.name),
				name: toDisplayName(entry.name),
				fileName: entry.name,
			});
		}
		return fonts.sort((a, b) => a.name.localeCompare(b.name));
	} catch {
		return [];
	}
}

export async function importCaptionFont() {
	const result = await dialog.showOpenDialog({
		title: "导入字幕字体",
		filters: [
			{ name: "字体文件", extensions: ["ttf", "otf"] },
			{ name: "所有文件", extensions: ["*"] },
		],
		properties: ["openFile"],
	});

	if (result.canceled || result.filePaths.length === 0) {
		return { success: false, canceled: true };
	}

	const sourcePath = result.filePaths[0];
	if (!isAllowedExtension(sourcePath)) {
		return { success: false, error: "只支持 .ttf 和 .otf 字体文件。" };
	}

	try {
		const stats = await fs.stat(sourcePath);
		if (stats.size <= 0) {
			return { success: false, error: "字体文件是空的。" };
		}
		if (stats.size > 64 * 1024 * 1024) {
			return { success: false, error: "字体文件超过 64 MB。" };
		}

		await ensureDir();
		const id = toFontId(sourcePath);
		const fileName = `${id}${path.extname(sourcePath).toLowerCase()}`;
		await fs.copyFile(sourcePath, path.join(CAPTION_FONT_DIR, fileName));

		return {
			success: true,
			font: { id, name: toDisplayName(sourcePath), fileName },
		};
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : "导入字体失败。",
		};
	}
}

export async function readCaptionFont(id: string) {
	const fontPath = await resolveFontPath(id);
	if (!fontPath) {
		return { success: false, error: "字体不存在。" };
	}
	try {
		const bytes = await fs.readFile(fontPath);
		return { success: true, data: bytes };
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : "读取字体失败。",
		};
	}
}

export async function deleteCaptionFont(id: string) {
	const fontPath = await resolveFontPath(id);
	if (!fontPath) {
		return { success: false, error: "字体不存在。" };
	}
	try {
		await fs.rm(fontPath, { force: true });
		return { success: true };
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : "删除字体失败。",
		};
	}
}
