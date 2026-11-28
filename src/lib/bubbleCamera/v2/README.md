# Bubble camera v2.0 (native Peiqi-style pipeline)

- **Not an embed**: HUD bubble runs Recordly-owned TypeScript (`native/pipeline.ts`, `vision.ts`, `shaders.ts`, …) adapted from camera-master reference sources.
- **Flag**: `VITE_RECORDLY_BUBBLE_CAMERA_V2=1` at build time.
- **HUD hook**: `useWebcamPreviewOverlay` → `hudBubbleCameraSession.ts` when the flag is on.
- **Models**: `public/mediapipe/` via the asset media server (selfie segmenter + face landmarker).

See `defaultPipelineSettings.ts` → `PEIQI_FEATURE_MANIFEST` for parity checklist.