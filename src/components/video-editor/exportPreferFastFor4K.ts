import { loadAppSetting } from "@/lib/appSettings";
import type { ExportEncodingMode } from "@/lib/exporter";
import { isHeavyExportResolution } from "@/lib/exporter/backendPolicy";

export const PREFER_FAST_ENCODING_FOR_4K_SETTING_KEY = "recordly.export.preferFastFor4K";

export function loadPreferFastEncodingFor4K(): boolean {
	const stored = loadAppSetting<boolean>(PREFER_FAST_ENCODING_FOR_4K_SETTING_KEY);
	// Default on: faster 4K exports without removing the quality path from the UI.
	return stored !== false;
}

export function resolveEffectiveExportEncodingMode(
	requested: ExportEncodingMode,
	exportWidth: number,
	exportHeight: number,
): ExportEncodingMode {
	if (
		requested === "balanced" &&
		loadPreferFastEncodingFor4K() &&
		isHeavyExportResolution(exportWidth, exportHeight)
	) {
		return "fast";
	}
	return requested;
}