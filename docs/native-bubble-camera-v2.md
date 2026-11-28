# Native bubble camera: v1.0 (preserved) vs v2.0 (Peiqi effects)

## v1.0 — frozen, do not rewrite

Version **1.0** is the existing Recordly bubble stack. It stays in place, buildable, and is the **default** at runtime.

| Area | v1.0 implementation (leave unchanged) |
|------|----------------------------------------|
| Editor / export beauty | `src/components/video-editor/webcamBeauty.ts` (canvas filters) |
| Green-screen / keyer | `src/components/video-editor/chromaKey.ts` |
| Person mask (MediaPipe) | `src/lib/segmentation/selfieSegmenter.ts`, `public/mediapipe/` |
| Live bubble composite (editor) | `src/components/video-editor/VideoPlayback.tsx` |
| Export compositing | `src/lib/exporter/frameRenderer.ts`, `modernFrameRenderer.ts` |
| HUD recording preview | `src/components/launch/hooks/useWebcamPreviewOverlay.ts` (mirrored `<video>`, no Peiqi pipeline) |

**Rule:** Peiqi **v2.0** work must not edit the files above except bugfixes explicitly scoped to v1.0. New logic lives under `src/lib/bubbleCamera/v2/`.

## v2.0 — Peiqi-style pipeline (optional, off by default)

Version **2.0** reimplements the Peiqi **CameraPipeline** natively under `src/lib/bubbleCamera/v2/native/` (WebGL shaders + MediaPipe). It does **not** load or nest `public/camera-embed/` in the HUD bubble.

v2.0 is **not** wired to OBS ↔ Peiqi companion sync and does **not** re-enable native Recordly auto start/stop of the external Peiqi app.

### Enable v2.0 (development only)

Set at build time:

```bash
# .env.local (not committed)
VITE_RECORDLY_BUBBLE_CAMERA_V2=1
```

Or in the renderer:

```ts
import { isBubbleCameraV2Enabled } from "@/lib/bubbleCamera";
```

When the flag is unset or not `1`, **all code paths behave as v1.0**.

### Module layout

- `src/lib/bubbleCamera/version.ts` — version gate (1.0 default, 2.0 opt-in)
- `src/lib/bubbleCamera/v1/` — re-exports v1.0 APIs without moving source files
- `src/lib/bubbleCamera/v2/` — **new** Peiqi port; HUD hooks call here only when `isBubbleCameraV2Enabled()`

### Git / branch (recommended)

Keep `main` (or your release branch) on v1.0-only merges. Develop v2.0 on a dedicated branch, e.g. `feature/bubble-camera-v2`, merging only when the flag defaults stay off until v2 is validated.

### Commit messages

Use prefix: `bubble-camera-v2:` for v2.0-only changes; avoid mixing v1.0 file edits in the same commit.