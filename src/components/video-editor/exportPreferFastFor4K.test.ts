import { describe, expect, it, vi, beforeEach } from "vitest";
import { loadAppSetting } from "@/lib/appSettings";
import { resolveEffectiveExportEncodingMode } from "./exportPreferFastFor4K";

vi.mock("@/lib/appSettings", () => ({
	loadAppSetting: vi.fn(() => undefined),
}));

describe("resolveEffectiveExportEncodingMode", () => {
	beforeEach(() => {
		vi.mocked(loadAppSetting).mockReturnValue(undefined);
	});

	it("upgrades balanced to fast for 4K when prefer-fast default is on", () => {
		expect(resolveEffectiveExportEncodingMode("balanced", 3840, 2160)).toBe("fast");
	});

	it("keeps quality mode at 4K", () => {
		expect(resolveEffectiveExportEncodingMode("quality", 3840, 2160)).toBe("quality");
	});

	it("honors prefer-fast disabled setting", () => {
		vi.mocked(loadAppSetting).mockReturnValue(false);
		expect(resolveEffectiveExportEncodingMode("balanced", 3840, 2160)).toBe("balanced");
	});
});