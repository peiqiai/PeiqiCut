# 佩奇摄像头 × Recordly 打包说明

## 架构（MVP）

- **Option A（本版本）**：安装包通过 `extraResources/peiqi-camera/` 携带 `佩奇桌面摄像头.exe` 完整目录，Recordly 主进程 `spawn` 启动；录制联动通过 `--recordly-camera=start|stop`（camera-master `recordlyBridge.ts`）。
- Recordly 自带简单 webcam 气泡录制 **保留**；专业能力走佩奇相机，二者可并存。
- **Option B（后续）**：在 Recordly 内嵌 `BrowserWindow` 加载 `camera-master/out/renderer`，需共享 preload 与双 Electron 版本对齐，未在本 MVP 实现。

## 开发调试（不打包）

1. 在 camera-master 构建：`npm run build:win`，得到 `dist/win-unpacked/佩奇桌面摄像头.exe`。
2. 任选其一：
   - `set RECORDLY_CAMERA_MASTER_DIST=F:\个人独立开发项目\camera-master\dist`
   - 或在「更多 → 佩奇相机」中手动选择 exe
3. `npm run dev` 启动 Recordly，HUD「摄像头」菜单 → **打开专业摄像头**。

## 打入安装包

```bash
cd camera-master && npm run build:win
cd recordly-src-v140
npm run stage:peiqi-camera
npm run repack:win:with-camera
```

产物：`release/win-unpacked/resources/peiqi-camera/佩奇桌面摄像头.exe`

环境变量 `PEIQI_CAMERA_DIST` 可覆盖默认源目录。

## 用户操作

| 入口 | 行为 |
|------|------|
| HUD 摄像头 ▾ | 打开专业摄像头（美颜 / AI 背景 / Canvas 录制） |
| 更多 ▾ → 佩奇相机 | 同上 + 内置/外挂路径 + OBS/Recordly 联动开关 |
| OBS 录制 | 开启「OBS 录制时联动」后同开同停 |
| Recordly 录制 | 可选「Recordly 录制时联动」（默认关，避免影响现有用户） |

佩奇输出的 `camera-*.webm` 需用户手动与主视频对齐，或通过 OBS 模式下的 `link-webcam-recording` 链路（仍适用于 Recordly 简单 webcam 副轨）。