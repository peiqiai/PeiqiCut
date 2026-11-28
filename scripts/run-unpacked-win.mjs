import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const exe = path.join(root, "release", "win-unpacked", "Recordly.exe");

if (!fs.existsSync(exe)) {
	console.error(
		"未找到 release/win-unpacked/Recordly.exe，请先运行：npm run repack:win",
	);
	process.exit(1);
}

const child = spawn(exe, [], {
	cwd: path.dirname(exe),
	detached: true,
	stdio: "ignore",
});
child.unref();