import fs from "node:fs";
import path from "node:path";

const VIDEO = String.raw`D:\AI课录制\2026-11-27 20-58-57.mp4`;
const dir = path.dirname(VIDEO);
const files = fs.readdirSync(dir);
const camera = files.find((f) => /^camera-.*\.webm$/i.test(f));
const manifestPath = path.join(dir, "2026-11-27 20-58-57.recordly-session.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

const besideFromManifest = path.join(dir, manifest.webcamFileName);
const cameraPath = camera ? path.join(dir, camera) : null;

const result = {
	ok: Boolean(cameraPath && fs.existsSync(cameraPath)),
	cameraPath,
	manifest,
	besideFromManifestExists: fs.existsSync(besideFromManifest),
	brokenCacheBasenameWouldFail: !fs.existsSync(path.join(dir, "f3dc4c4401df4f7b.mp4")),
};

console.log(JSON.stringify(result, null, 2));
if (!result.ok) {
	process.exit(1);
}
