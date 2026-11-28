import { describe, expect, it } from "vitest";
import { buildArnndnFilter, escapeFfmpegFilterPath } from "./rnnoiseModel";

describe("rnnoiseModel", () => {
	it("escapes Windows paths for FFmpeg filter options", () => {
		expect(escapeFfmpegFilterPath("C:\\foo\\bar\\cb.rnnn")).toBe("C\\:/foo/bar/cb.rnnn");
	});

	it("builds an arnndn filter that points at the model", () => {
		expect(buildArnndnFilter("C:\\models\\cb.rnnn")).toBe("arnndn=m='C\\:/models/cb.rnnn'");
	});
});
