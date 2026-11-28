import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { app, ipcMain } from "electron";

/**
 * Crash protection for unsaved edits.
 *
 * Recordly's autosave only runs once the project has been saved to a file, so an
 * unsaved montage is lost if the app dies. These drafts are written regardless and
 * offered back when the same video is opened.
 */

type DraftPayload = {
	videoPath: string;
	project: unknown;
	savedAt?: number;
	displayName?: string;
};

export type ListedProjectDraft = {
	videoPath: string;
	savedAt: number;
	displayName: string;
	project: unknown;
};

function displayNameFromVideoPath(videoPath: string) {
	const base = path.basename(videoPath);
	return base.replace(/\.[^.]+$/, "") || base || videoPath;
}

function getDraftDir() {
	return path.join(app.getPath("userData"), "drafts");
}

function draftPathFor(videoPath: string) {
	const key = createHash("sha1").update(videoPath).digest("hex").slice(0, 16);
	return path.join(getDraftDir(), `${key}.json`);
}

export async function saveProjectDraft(payload: DraftPayload) {
	try {
		if (!payload?.videoPath || !payload.project) {
			return { success: false as const, error: "缺少数据。" };
		}
		await fs.mkdir(getDraftDir(), { recursive: true });
		const target = draftPathFor(payload.videoPath);
		const savedAt = payload.savedAt ?? Date.now();
		const displayName =
			typeof payload.displayName === "string" && payload.displayName.trim().length > 0
				? payload.displayName.trim()
				: displayNameFromVideoPath(payload.videoPath);
		const body = JSON.stringify(
			{ videoPath: payload.videoPath, savedAt, displayName, project: payload.project },
			null,
			2,
		);
		// Write to a temp file first so a crash mid-write cannot corrupt the draft.
		const temp = `${target}.tmp`;
		await fs.writeFile(temp, body, "utf-8");
		await fs.rename(temp, target);
		return { success: true as const, path: target };
	} catch (error) {
		return { success: false as const, error: error instanceof Error ? error.message : String(error) };
	}
}

export async function listProjectDrafts(videoPath?: string) {
	try {
		const dir = getDraftDir();
		const names = await fs.readdir(dir).catch(() => [] as string[]);
		const drafts: ListedProjectDraft[] = [];
		for (const name of names) {
			if (!name.endsWith(".json")) continue;
			try {
				const raw = await fs.readFile(path.join(dir, name), "utf-8");
				const parsed = JSON.parse(raw) as {
					videoPath?: string;
					savedAt?: number;
					displayName?: string;
					project?: unknown;
				};
				if (!parsed?.videoPath || !parsed.project) continue;
				if (videoPath && parsed.videoPath !== videoPath) continue;
				drafts.push({
					videoPath: parsed.videoPath,
					savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : 0,
					displayName:
						typeof parsed.displayName === "string" && parsed.displayName.trim().length > 0
							? parsed.displayName.trim()
							: displayNameFromVideoPath(parsed.videoPath),
					project: parsed.project,
				});
			} catch {
				// skip malformed drafts
			}
		}
		drafts.sort((a, b) => b.savedAt - a.savedAt);
		return { success: true as const, drafts };
	} catch (error) {
		return { success: false as const, drafts: [], error: String(error) };
	}
}

export async function clearProjectDraft(videoPath: string) {
	try {
		if (!videoPath) {
			return { success: false as const };
		}
		await fs.rm(draftPathFor(videoPath), { force: true });
		return { success: true as const };
	} catch {
		return { success: false as const };
	}
}

export function registerProjectDraftHandlers() {
	ipcMain.handle("save-project-draft", async (_, payload: DraftPayload) => saveProjectDraft(payload));
	ipcMain.handle("list-project-drafts", async (_, videoPath?: string) => listProjectDrafts(videoPath));
	ipcMain.handle("clear-project-draft", async (_, videoPath: string) => clearProjectDraft(videoPath));
}
