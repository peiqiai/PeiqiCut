import { describe, expect, it } from "vitest";
import { DEFAULT_SHORTCUTS } from "@/lib/shortcuts";

describe("timeline keyboard shortcut defaults", () => {
	it("maps split to B and annotation to N so A/B stay free for tools", () => {
		expect(DEFAULT_SHORTCUTS.splitClip.key).toBe("b");
		expect(DEFAULT_SHORTCUTS.addAnnotation.key).toBe("n");
	});
});