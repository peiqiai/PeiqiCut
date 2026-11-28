import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	BUNDLED_CAMERA_EXE_NAME,
	findBundledCompanionCameraExe,
	resolveCompanionCameraExe,
} from "./companionCamera";

describe("resolveCompanionCameraExe", () => {
	const previousMasterDist = process.env.RECORDLY_CAMERA_MASTER_DIST;

	afterEach(() => {
		if (previousMasterDist === undefined) {
			delete process.env.RECORDLY_CAMERA_MASTER_DIST;
		} else {
			process.env.RECORDLY_CAMERA_MASTER_DIST = previousMasterDist;
		}
	});

	it("prefers explicit user path over on-disk discovery", () => {
		const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "recordly-peiqi-"));
		const unpacked = path.join(tempRoot, "win-unpacked");
		fs.mkdirSync(unpacked, { recursive: true });
		const bundledExe = path.join(unpacked, BUNDLED_CAMERA_EXE_NAME);
		fs.writeFileSync(bundledExe, "");
		process.env.RECORDLY_CAMERA_MASTER_DIST = tempRoot;

		const resolved = resolveCompanionCameraExe({
			prefsExePath: "C:\\custom\\camera.exe",
			useBundled: true,
		});
		expect(resolved).toBe("C:\\custom\\camera.exe");
	});

	it("resolves peiqi-camera.exe in a known install folder", () => {
		const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "recordly-peiqi-install-"));
		const installDir = path.join(tempRoot, "peiqi-camera");
		fs.mkdirSync(installDir, { recursive: true });
		const altExe = path.join(installDir, "peiqi-camera.exe");
		fs.writeFileSync(altExe, "");
		process.env.PEIQI_CAMERA_DIST = installDir;

		expect(resolveCompanionCameraExe({ useBundled: false })).toBe(altExe);
	});

	it("falls back to user path when bundled is missing and useBundled is false", () => {
		expect(
			resolveCompanionCameraExe({
				prefsExePath: "D:\\manual\\佩奇桌面摄像头.exe",
				useBundled: false,
			}),
		).toBe("D:\\manual\\佩奇桌面摄像头.exe");
	});

	it("findBundledCompanionCameraExe reads RECORDLY_CAMERA_MASTER_DIST", () => {
		const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "recordly-peiqi-"));
		const unpacked = path.join(tempRoot, "win-unpacked");
		fs.mkdirSync(unpacked, { recursive: true });
		const exe = path.join(unpacked, BUNDLED_CAMERA_EXE_NAME);
		fs.writeFileSync(exe, "");
		process.env.RECORDLY_CAMERA_MASTER_DIST = tempRoot;
		expect(findBundledCompanionCameraExe()).toBe(exe);
	});
});