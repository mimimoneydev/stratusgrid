# Demo video source — `docs/video/stratusgrid-demo.mp4`

**Watch:** <https://www.youtube.com/watch?v=Vpzp911jVmA> · in-repo: [`docs/video/stratusgrid-demo.mp4`](../docs/video/stratusgrid-demo.mp4)

The 2:52 demo video is fully reproducible from this folder: narration is synthesized with the Microsoft neural voice **`en-US-AndrewNeural`** (via `edge-tts`), the music bed is generated from scratch with NumPy (no third-party audio), every scene is an HTML/CSS/JS composition driven deterministically by time, frames are captured with Playwright and encoded with ffmpeg.

## Files

| File | Purpose |
| --- | --- |
| `narration.json` | The 12 narration segments, voice (`en-US-AndrewNeural`), rate and pitch |
| `tts.py` | Synthesizes each segment to `build/audio/*.mp3` and measures durations (`build/durations.json`) |
| `build_timeline.py` | Turns narration durations + lead/tail pads into `build/timeline.json` and assembles the voice track `build/voice.wav` |
| `music.py` | Generates the original ambient bed `build/music.wav` (pad, sub, pluck arpeggio, transition whooshes) |
| `mix.py` | Sidechain-ducks the music under the voice, loudness-normalises (EBU R128, −15 LUFS) and encodes `build/mix.m4a` |
| `scenes.html` | All 12 animated scenes (1920×1080) with a deterministic `window.SG.seek(t)` timeline |
| `render.mjs` | Playwright frame renderer: `node render.mjs` → `build/frames/f_00000.jpg …` (30 fps) |
| `assets/` | 1440×900 app captures (device scale 1.5) and `boxes.json` — measured element rectangles used to place highlight boxes |
| `build.sh` | End-to-end rebuild (TTS → timeline → music → mix → frames → encode) |

## Rebuild

```bash
cd video
./build.sh            # full rebuild, ~6–8 minutes (TTS is the slow part)
```

`build/` is git-ignored (frames, WAVs, previews); the final MP4 lives in `docs/video/`.

## Scene timeline (2:52.4)

| # | Scene | Start | Length | What the narration covers |
| --- | --- | --- | --- | --- |
| 1 | Intro | 0:00.0 | 12.8s | Hook + title card: “Evidence first. AI second.” |
| 2 | Problem | 0:12.8 | 13.2s | VOD scrubbing vs. real data, clear evidence, defensible counter-strat |
| 3 | Scouting Room | 0:26.0 | 24.9s | Official GRID corpus, 176 teams, sample sizes, Trapwire → A Main 25/101 (25%, CI 17–34%) |
| 4 | Utility Placement | 0:50.9 | 16.0s | Slicing, placeable priority, cast origins vs inferred landings |
| 5 | Sniper Profiler | 1:06.9 | 12.2s | Buy rate + CI, handoffs, timing windows, setup depth, zones |
| 6 | Self-scout | 1:19.0 | 8.3s | Cloud9 predictability and fixes |
| 7 | Grounded Analyst | 1:27.4 | 11.2s | Retrieve → ground → cite, no API key |
| 8 | Coach Mode | 1:38.6 | 10.6s | Pick → read → blueprint → copy brief |
| 9 | Synthetic Sandbox | 1:49.1 | 10.6s | Labelled sandbox, 60 FPS map, what-if counter-strat (46%, Grade C) |
| 10 | Architecture & verification | 1:59.7 | 19.5s | ETL, FastAPI + DuckDB, Next.js 15 / React 19 / React-Konva, 56 tests, 7 e2e, CI |
| 11 | JetBrains toolchain | 2:19.2 | 18.6s | WebStorm, PyCharm, DataGrip, Junie, JetBrains Air + inspection receipts |
| 12 | Outro | 2:37.8 | 14.6s | Repo URL, hackathon, closing tagline |

## Requirements

- `python3` with `edge-tts` (≥ 7.4.3), `numpy`, `imageio-ffmpeg` (provides the ffmpeg binary)
- Node 20+ with `playwright-core` + Chromium (the repo's `apps/web` Playwright install works)
- Network access for `edge-tts` and Google Fonts (Inter, JetBrains Mono) when rendering frames

## Notes

- To regenerate `assets/*.png` and `assets/boxes.json`, run the app (`uvicorn` on :8000, `npm run dev` on :3000) and capture at 1440×900 with `deviceScaleFactor: 1.5`; the highlight rectangles are viewport coordinates of the real UI elements, so they stay aligned with the screenshots.
- Frames are rendered at 30 fps, 1920×1080, JPEG q93 → H.264 High, CRF 21, yuv420p, `+faststart` (≈ 40 MB, under GitHub's 50 MB warning threshold); audio AAC 256 kbps.
