#!/usr/bin/env node
/**
 * Copy camera-master win-unpacked output into Recordly resources for extraResources bundling.
 *
 * Default source: PEIQI_CAMERA_DIST env, else F:\个人独立开发项目\camera-master\dist\win-unpacked
 *
 * Usage:
 *   npm run stage:peiqi-camera
 *   set PEIQI_CAMERA_DIST=D:\build\peiqi\win-unpacked && npm run stage:peiqi-camera
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const defaultSource = path.join("F:", "个人独立开发项目", "camera-master", "dist", "win-unpacked");
const sourceDir = path.resolve(process.env.PEIQI_CAMERA_DIST?.trim() || defaultSource);
const destDir = path.join(repoRoot, "resources", "peiqi-camera");
const requiredExe = "佩奇桌面摄像头.exe";

function assertSource() {
	const exePath = path.join(sourceDir, requiredExe);
	if (!fs.existsSync(exePath)) {
		console.error(
			[
				`未找到 ${requiredExe}`,
				`源目录: ${sourceDir}`,
				"请先在 camera-master 执行 npm run build:win，或设置 PEIQI_CAMERA_DIST 指向 win-unpacked。",
			].join("\n"),
		);
		process.exit(1);
	}
}

function removeIfExists(target) {
	if (fs.existsSync(target)) {
		fs.rmSync(target, { recursive: true, force: true });
	}
}

assertSource();
removeIfExists(destDir);
fs.mkdirSync(destDir, { recursive: true });
fs.cpSync(sourceDir, destDir, { recursive: true });

const stagedExe = path.join(destDir, requiredExe);
const stat = fs.statSync(stagedExe);
console.log(`已复制佩奇摄像头到 ${destDir}`);
console.log(`  ${requiredExe} (${(stat.size / (1024 * 1024)).toFixed(1)} MB)`);
console.log("下一步: npm run repack:win 或 npm run build:win");