# README diagrams

Generates the assets used at the top of the root README:

| Output | Scene | What it is |
| --- | --- | --- |
| `docs/readme/cover.png` | `cover` | 1600×640 cover banner |
| `docs/readme/architecture.gif` | `arch` | Animated system architecture, start → end (colour-coded flows) |
| `docs/readme/dataflow.gif` | `flow` | Animated data flow, raw feed → coach brief (7 steps) |
| `docs/readme/badges.gif` | `badges` | Animated info strip: MIT licence, languages (real line counts), 55 pytest, 7 Playwright, CI green |

```bash
./scripts/readme/build.sh            # renders frames (Playwright) + encodes GIFs (ffmpeg)
node render.mjs --scene arch --preview 6.4,9.9   # single stills → build/readme/preview/
```

- `diagrams.html` — all four scenes in one deterministic player. Every animation is a pure function of `t` (`window.SG.seek(scene, t)`), so frames are reproducible.
- `render.mjs` — Playwright frame capture at 1.5× (2× for the cover) and PNG stills.
- `build.sh` — runs the renderer, then ffmpeg `palettegen`/`paletteuse` → looping GIFs at 10 fps (frames are rendered at 12 fps, downscaled to 1400×820).
- Language stats in the info strip are computed from tracked source files: TypeScript 11,755 lines (53.1%), Python 9,634 (43.5%), CSS 271 (1.2%), SQL 242 (1.1%), Shell 145 (0.7%), JavaScript 83 (0.4%) — 22,130 lines across 69 files.
- Requires the same Playwright install used by `video/render.mjs` and `python3 -c "import imageio_ffmpeg"` for the ffmpeg binary.
