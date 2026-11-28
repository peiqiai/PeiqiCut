import { createHash } from "node:crypto";

/**
 * Minimal obs-websocket v5 client.
 *
 * Only what Recordly needs: authenticate, issue requests, and surface the
 * RecordStateChanged event so the caller learns the output path when a recording
 * stops. No external dependency — Electron's Node runtime ships a global
 * WebSocket.
 */

const DEFAULT_URL = "ws://127.0.0.1:4455";
const REQUEST_TIMEOUT_MS = 10_000;
const IDENTIFY_TIMEOUT_MS = 10_000;

export interface ObsRecordEvent {
	outputActive: boolean;
	outputState?: string;
	outputPath?: string;
}

function sha256Base64(value: string) {
	return createHash("sha256").update(value).digest("base64");
}

/** obs-websocket v5 authentication: base64(sha256(base64(sha256(pw + salt)) + challenge)). */
export function buildObsAuthToken(password: string, salt: string, challenge: string) {
	return sha256Base64(sha256Base64(password + salt) + challenge);
}

type PendingRequest = {
	resolve: (value: unknown) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout>;
};

export class ObsClient {
	private socket: WebSocket | null = null;
	private pending = new Map<string, PendingRequest>();
	private sequence = 0;
	private identified = false;
	private recordListeners = new Set<(event: ObsRecordEvent) => void>();

	get connected() {
		return this.identified && this.socket?.readyState === WebSocket.OPEN;
	}

	onRecordStateChanged(listener: (event: ObsRecordEvent) => void) {
		this.recordListeners.add(listener);
		return () => {
			this.recordListeners.delete(listener);
		};
	}

	async connect(url = DEFAULT_URL, password = "") {
		if (this.connected) {
			return;
		}
		this.close();

		await new Promise<void>((resolve, reject) => {
			const socket = new WebSocket(url);
			this.socket = socket;

			const fail = (message: string) => {
				clearTimeout(timer);
				try {
					socket.close();
				} catch {
					// ignore
				}
				reject(new Error(message));
			};

			const timer = setTimeout(() => fail("连接 OBS 超时，请确认 OBS 已打开且 WebSocket 服务器已启用。"), IDENTIFY_TIMEOUT_MS);

			socket.addEventListener("open", () => {
				// OBS sends Hello next; authentication happens there.
			});

			socket.addEventListener("error", () => {
				fail("无法连接 OBS WebSocket（127.0.0.1:4455）。请在 OBS 的「工具 → WebSocket 服务器设置」中启用服务器。");
			});

			socket.addEventListener("close", () => {
				this.identified = false;
				for (const [, entry] of this.pending) {
					clearTimeout(entry.timer);
					entry.reject(new Error("OBS WebSocket 连接已关闭。"));
				}
				this.pending.clear();
			});

			socket.addEventListener("message", (event) => {
				let message: { op: number; d?: Record<string, unknown> };
				try {
					message = JSON.parse(String(event.data));
				} catch {
					return;
				}

				if (message.op === 0) {
					const auth = message.d?.authentication as
						| { challenge?: string; salt?: string }
						| undefined;
					const identify: Record<string, unknown> = {
						rpcVersion: 1,
						// Subscribe to all non-high-volume events (Outputs included) so RecordStateChanged
						// delivers the output path when the recording closes.
						eventSubscriptions: 2047,
					};
					if (auth?.challenge && auth?.salt) {
						if (!password) {
							fail("OBS 要求密码，但当前没有配置密码。");
							return;
						}
						identify.authentication = buildObsAuthToken(
							password,
							auth.salt,
							auth.challenge,
						);
					}
					socket.send(JSON.stringify({ op: 1, d: identify }));
					return;
				}

				if (message.op === 2) {
					clearTimeout(timer);
					this.identified = true;
					resolve();
					return;
				}

				if (message.op === 5) {
					const eventType = message.d?.eventType;
					if (eventType === "RecordStateChanged") {
						const data = (message.d?.eventData ?? {}) as Record<string, unknown>;
						const payload: ObsRecordEvent = {
							outputActive: Boolean(data.outputActive),
							outputState:
								typeof data.outputState === "string" ? data.outputState : undefined,
							outputPath: typeof data.outputPath === "string" ? data.outputPath : undefined,
						};
						for (const listener of this.recordListeners) {
							listener(payload);
						}
					}
					return;
				}

				if (message.op === 7) {
					const requestId = String(message.d?.requestId ?? "");
					const entry = this.pending.get(requestId);
					if (!entry) {
						return;
					}
					this.pending.delete(requestId);
					clearTimeout(entry.timer);
					const status = message.d?.requestStatus as
						| { result?: boolean; comment?: string }
						| undefined;
					if (status?.result) {
						entry.resolve(message.d?.responseData ?? {});
					} else {
						entry.reject(new Error(status?.comment || "OBS 请求失败。"));
					}
				}
			});
		});
	}

	request<T = Record<string, unknown>>(
		requestType: string,
		requestData: Record<string, unknown> = {},
	): Promise<T> {
		const socket = this.socket;
		if (!socket || socket.readyState !== WebSocket.OPEN) {
			return Promise.reject(new Error("OBS 未连接。"));
		}

		const requestId = `recordly-${this.sequence++}`;
		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(requestId);
				reject(new Error(`OBS 请求超时：${requestType}`));
			}, REQUEST_TIMEOUT_MS);
			this.pending.set(requestId, {
				resolve: (value) => resolve(value as T),
				reject,
				timer,
			});
			socket.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
		});
	}

	close() {
		this.identified = false;
		if (this.socket) {
			try {
				this.socket.close();
			} catch {
				// ignore
			}
			this.socket = null;
		}
	}
}

