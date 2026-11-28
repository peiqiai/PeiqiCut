import { existsSync } from "node:fs";
import path from "node:path";
import { app } from "electron";

const isDev = Boolean(process.env["VITE_DEV_SERVER_URL"]);

if (isDev) {
	const devUserDataPath = path.join(app.getPath("appData"), "Recordly-dev");
	app.setPath("userData", devUserDataPath);
	app.setPath("sessionData", path.join(devUserDataPath, "session"));
} else {
	// Rebrand note: the product used to be called Recordly, and its data lives in
	// %APPDATA%\Recordly. Keep pointing at that folder so existing projects,
	// recordings, drafts and the whisper model stay reachable after the rename.
	// This must run before anything else reads app.getPath("userData").
	const legacyUserDataPath = path.join(app.getPath("appData"), "Recordly");
	if (existsSync(legacyUserDataPath)) {
		app.setPath("userData", legacyUserDataPath);
	}
}

export const USER_DATA_PATH = app.getPath("userData");
export const RECORDINGS_DIR = path.join(USER_DATA_PATH, "recordings");
