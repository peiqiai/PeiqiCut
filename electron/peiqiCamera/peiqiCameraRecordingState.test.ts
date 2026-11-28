import { afterEach, describe, expect, it, vi } from "vitest";
import {
	clearPeiqiCameraLastSavedRecordingPath,
	notifyPeiqiCameraRecordingSaved,
	resetPeiqiCameraRecordingWaitState,
	waitForPeiqiCameraRecordingSaved,
} from "./peiqiCameraRecordingState";

describe("waitForPeiqiCameraRecordingSaved", () => {
	afterEach(() => {
		resetPeiqiCameraRecordingWaitState();
		vi.useRealTimers();
	});

	it("resolves immediately when save already completed", async () => {
		resetPeiqiCameraRecordingWaitState();
		notifyPeiqiCameraRecordingSaved("C:\\videos\\peiqi-1.webm");

		await expect(waitForPeiqiCameraRecordingSaved(500)).resolves.toBe(
			"C:\\videos\\peiqi-1.webm",
		);
	});

	it("waits for a new save after the prior path is cleared on stop", async () => {
		resetPeiqiCameraRecordingWaitState();
		notifyPeiqiCameraRecordingSaved("C:\\videos\\peiqi-old.webm");
		clearPeiqiCameraLastSavedRecordingPath();

		const pending = waitForPeiqiCameraRecordingSaved(10_000);
		notifyPeiqiCameraRecordingSaved("C:\\videos\\peiqi-new.webm");
		await expect(pending).resolves.toBe("C:\\videos\\peiqi-new.webm");
	});

	it("waits for a save that arrives after the waiter is registered", async () => {
		resetPeiqiCameraRecordingWaitState();
		vi.useFakeTimers();
		const pending = waitForPeiqiCameraRecordingSaved(10_000);
		notifyPeiqiCameraRecordingSaved("C:\\videos\\peiqi-2.webm");
		await expect(pending).resolves.toBe("C:\\videos\\peiqi-2.webm");
	});

	it("on timeout resolves last saved path if written just before deadline", async () => {
		resetPeiqiCameraRecordingWaitState();
		vi.useFakeTimers();
		const pending = waitForPeiqiCameraRecordingSaved(1000);
		notifyPeiqiCameraRecordingSaved("C:\\videos\\peiqi-late.webm");
		await vi.advanceTimersByTimeAsync(1000);
		await expect(pending).resolves.toBe("C:\\videos\\peiqi-late.webm");
	});
});