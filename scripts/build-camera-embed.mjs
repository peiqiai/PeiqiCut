import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const recordlyRoot = path.join(scriptDir, "..");

const defaultCameraRoot = "F:\\个人独立开发项目\\camera-master";
const cameraRoot =
	process.env.RECORDLY_CAMERA_MASTER_ROOT?.trim() ||
	(fs.existsSync(defaultCameraRoot) ? defaultCameraRoot : "");

const outDir = path.join(recordlyRoot, "public", "camera-embed");

function run(cmd, args, cwd) {
	const result = spawnSync(cmd, args, {
		cwd,
		stdio: "inherit",
		shell: process.platform === "win32",
	});
	if (result.status !== 0) {
		throw new Error(`${cmd} ${args.join(" ")} failed with code ${result.status}`);
	}
}

function copyRecursive(from, to) {
	fs.mkdirSync(to, { recursive: true });
	for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
		const src = path.join(from, entry.name);
		const dest = path.join(to, entry.name);
		if (entry.isDirectory()) {
			copyRecursive(src, dest);
		} else {
			fs.copyFileSync(src, dest);
		}
	}
}

function main() {
	if (!cameraRoot) {
		console.error(
			"Set RECORDLY_CAMERA_MASTER_ROOT to your camera-master checkout, then re-run.",
		);
		process.exit(1);
	}

	const packageJson = path.join(cameraRoot, "package.json");
	if (!fs.existsSync(packageJson)) {
		console.error(`camera-master not found at ${cameraRoot}`);
		process.exit(1);
	}

	console.log(`[build:camera-embed] building camera-master at ${cameraRoot}`);
	const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
	run(npmCmd, ["run", "build"], cameraRoot);

	const rendererOut = path.join(cameraRoot, "out", "renderer");
	const indexHtml = path.join(rendererOut, "index.html");
	if (!fs.existsSync(indexHtml)) {
		console.error(`Missing ${indexHtml} — camera build did not produce out/renderer`);
		process.exit(1);
	}

	if (fs.existsSync(outDir)) {
		fs.rmSync(outDir, { recursive: true, force: true });
	}
	copyRecursive(rendererOut, outDir);
	console.log(`[build:camera-embed] copied renderer → ${outDir}`);
}

main();