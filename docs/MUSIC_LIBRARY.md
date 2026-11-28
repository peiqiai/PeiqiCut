# Music library

## Usage

1. Open the video editor with a loaded project.
2. Move the playhead to where the music should start.
3. Open **Music library** from:
   - **Scene** settings (sidebar → Scene),
   - **Audio** settings when an audio region is selected,
   - **Add layer** menu in the preview toolbar.
4. Search, preview a track, then click **Add to timeline**. The track is cached under `%APPDATA%/<app>/music-library/` (or the platform `userData` path).

## Catalog sources

| Source | When used | China notes |
|--------|-----------|-------------|
| Built-in (`src/data/music-catalog.json`) | Always (SoundHelix example MP3s) | Songs 1–6 ship inside the installer (`resources/assets/music`); other catalog IDs may still download from the network |
| Pixabay API | When `PIXABAY_API_KEY` is set for the Electron main process | May be slow or blocked without VPN; optional |

## Environment variables

Set before launching the app (main process only):

```bash
PIXABAY_API_KEY=your_pixabay_api_key
```

Get a key at https://pixabay.com/api/docs/

## Licensing / export

Tracks ship with `license` and `attribution` metadata. Published videos may require crediting the artist (especially SoundHelix / Pixabay). The editor does not embed attribution into exported video automatically.

## Limits

- First add downloads the full MP3 (~3–9 MB per SoundHelix example).
- Re-add uses the cached file.
- Placement uses the same rules as **Add audio** (playhead position, track collision).
- Remote preview requires network access; export uses the local cached file.