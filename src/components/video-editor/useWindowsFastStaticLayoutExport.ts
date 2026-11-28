import { useCallback, useState } from "react";
import { loadAppSetting, saveAppSetting } from "@/lib/appSettings";

export const WINDOWS_FAST_STATIC_LAYOUT_SETTING_KEY =
	"recordly.export.windowsFastStaticLayout";

export function loadInitialWindowsFastStaticLayoutExport(): boolean {
	return loadAppSetting<boolean>(WINDOWS_FAST_STATIC_LAYOUT_SETTING_KEY) === true;
}

export function saveWindowsFastStaticLayoutExport(enabled: boolean) {
	return saveAppSetting(WINDOWS_FAST_STATIC_LAYOUT_SETTING_KEY, enabled);
}

export function useWindowsFastStaticLayoutExport({
	isWindows,
	onEnabled,
}: {
	isWindows: boolean;
	onEnabled?: () => void;
}) {
	const [windowsFastStaticLayoutExport, setWindowsFastStaticLayoutExportState] = useState(
		() => isWindows && loadInitialWindowsFastStaticLayoutExport(),
	);

	const setWindowsFastStaticLayoutExport = useCallback(
		(enabled: boolean) => {
			if (!isWindows) {
				return;
			}
			const nextEnabled = enabled === true;
			setWindowsFastStaticLayoutExportState(nextEnabled);
			saveWindowsFastStaticLayoutExport(nextEnabled);
			if (nextEnabled) {
				onEnabled?.();
			}
		},
		[isWindows, onEnabled],
	);

	return {
		windowsFastStaticLayoutExport: isWindows && windowsFastStaticLayoutExport,
		setWindowsFastStaticLayoutExport,
	};
}