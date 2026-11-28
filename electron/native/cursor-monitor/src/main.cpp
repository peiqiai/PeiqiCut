#include <windows.h>
#include <cstdio>
#include <iostream>
#include <string>
#include <thread>
#include <atomic>
#include <unordered_map>

static std::atomic<bool> g_running{true};
static HHOOK g_mouseHook = nullptr;

// Never do I/O inside LowLevelMouseProc — a blocked stdout pipe stalls every
// mouse event system-wide. Queue click events and flush from the main loop.
static constexpr int kInteractionQueueCapacity = 64;
static std::atomic<uint32_t> g_interactionQueue[kInteractionQueueCapacity];
static std::atomic<uint32_t> g_interactionWrite{0};
static std::atomic<uint32_t> g_interactionRead{0};

static void enqueueInteraction(bool isDown, int button) {
	const uint32_t value = (isDown ? 1u : 0u) | (static_cast<uint32_t>(button & 0x3) << 1);
	const uint32_t write = g_interactionWrite.load(std::memory_order_relaxed);
	const uint32_t next = (write + 1) % kInteractionQueueCapacity;
	if (next == g_interactionRead.load(std::memory_order_acquire)) {
		// Drop oldest on overflow rather than blocking the input path.
		g_interactionRead.store((g_interactionRead.load(std::memory_order_relaxed) + 1) %
				kInteractionQueueCapacity,
			std::memory_order_release);
	}
	g_interactionQueue[write].store(value, std::memory_order_relaxed);
	g_interactionWrite.store(next, std::memory_order_release);
}

static void flushInteractionQueue() {
	while (true) {
		const uint32_t read = g_interactionRead.load(std::memory_order_relaxed);
		if (read == g_interactionWrite.load(std::memory_order_acquire)) {
			break;
		}
		const uint32_t value = g_interactionQueue[read].load(std::memory_order_relaxed);
		g_interactionRead.store((read + 1) % kInteractionQueueCapacity, std::memory_order_release);
		const bool isDown = (value & 1u) != 0;
		const int button = static_cast<int>((value >> 1) & 0x3u);
		if (isDown) {
			std::cout << "INTERACTION:mousedown:" << button << std::endl;
		} else {
			std::cout << "INTERACTION:mouseup:" << button << std::endl;
		}
	}
}

static void stdinListener() {
	std::string line;
	while (std::getline(std::cin, line)) {
		if (line == "stop") {
			g_running.store(false);
			return;
		}
	}
	g_running.store(false);
}

static LRESULT CALLBACK LowLevelMouseProc(int nCode, WPARAM wParam, LPARAM lParam) {
	if (nCode == HC_ACTION) {
		int button = 1;
		if (wParam == WM_RBUTTONDOWN || wParam == WM_RBUTTONUP) {
			button = 2;
		} else if (wParam == WM_MBUTTONDOWN || wParam == WM_MBUTTONUP) {
			button = 3;
		}

		if (wParam == WM_LBUTTONDOWN || wParam == WM_RBUTTONDOWN || wParam == WM_MBUTTONDOWN) {
			enqueueInteraction(true, button);
		} else if (wParam == WM_LBUTTONUP || wParam == WM_RBUTTONUP || wParam == WM_MBUTTONUP) {
			enqueueInteraction(false, button);
		}
	}
	return CallNextHookEx(g_mouseHook, nCode, wParam, lParam);
}

int main() {
	std::setvbuf(stdout, nullptr, _IONBF, 0);

	std::unordered_map<HCURSOR, std::string> cursorMap;
	cursorMap[LoadCursor(NULL, IDC_ARROW)] = "arrow";
	cursorMap[LoadCursor(NULL, IDC_IBEAM)] = "text";
	cursorMap[LoadCursor(NULL, IDC_HAND)] = "pointer";
	cursorMap[LoadCursor(NULL, IDC_CROSS)] = "crosshair";
	cursorMap[LoadCursor(NULL, IDC_NO)] = "not-allowed";
	cursorMap[LoadCursor(NULL, IDC_SIZEWE)] = "resize-ew";
	cursorMap[LoadCursor(NULL, IDC_SIZENS)] = "resize-ns";
	cursorMap[LoadCursor(NULL, IDC_SIZEALL)] = "open-hand";
	cursorMap[LoadCursor(NULL, IDC_WAIT)] = "arrow";
	cursorMap[LoadCursor(NULL, IDC_APPSTARTING)] = "arrow";

	std::thread listener(stdinListener);
	listener.detach();

	g_mouseHook = SetWindowsHookExW(WH_MOUSE_LL, LowLevelMouseProc, GetModuleHandleW(nullptr), 0);
	if (!g_mouseHook) {
		std::cerr << "Failed to install low-level mouse hook" << std::endl;
	}

	std::string lastType;

	while (g_running.load()) {
		// Pump messages so the low-level mouse hook keeps delivering events.
		MSG msg;
		while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
			TranslateMessage(&msg);
			DispatchMessageW(&msg);
		}

		flushInteractionQueue();

		CURSORINFO ci = {};
		ci.cbSize = sizeof(ci);

		if (GetCursorInfo(&ci) && (ci.flags & CURSOR_SHOWING)) {
			auto it = cursorMap.find(ci.hCursor);
			std::string type = (it != cursorMap.end()) ? it->second : "arrow";

			if (type != lastType) {
				lastType = type;
				std::cout << "STATE:" << type << std::endl;
			}
		}

		// Keep the original PeekMessage loop; 16ms was enough for click queue
		// flush but left WH_MOUSE_LL callbacks delayed so the OS cursor felt
		// heavy during recording. 1ms preserves the same structure with a
		// responsive pump.
		Sleep(1);
	}

	flushInteractionQueue();

	if (g_mouseHook) {
		UnhookWindowsHookEx(g_mouseHook);
		g_mouseHook = nullptr;
	}

	return 0;
}
