import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
	let esbuild;
	try {
		esbuild = require("esbuild");
	} catch {
		esbuild = require(path.join(root, "node_modules", "vite", "node_modules", "esbuild"));
	}

	await esbuild.build({
		entryPoints: [path.join(root, "electron", "preload-peiqi-camera.ts")],
		bundle: true,
		platform: "node",
		format: "cjs",
		outfile: path.join(root, "dist-electron", "preload-peiqi-camera.cjs"),
		external: ["electron"],
		target: "node20",
		logLevel: "info",
	});
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});