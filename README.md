![StratusGrid — Evidence first. AI second.](docs/readme/cover.png)

# StratusGrid

**High-Altitude Tactical Telemetry & Counter-Strat War Room** — an AI-assisted scouting suite that turns **official GRID match data** into coach-ready, evidence-cited counter-strats.

Built for **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026** — Category 1 (Tactical FPS Scouting) and the Best AI-Powered Workflow Story bonus.

**Every tendency shows its work** — the round denominator, the share, a 95% Wilson interval and the counter-strat Cloud9 can run. Example: Team Liquid Visa on Fracture → Trapwire to A Main in **25 of 101 attack rounds (25%, 95% CI 17–34%)**.

![StratusGrid at a glance — MIT license, languages, 61 pytest, 9 Playwright, CI green](docs/readme/badges.gif)

[![CI](https://github.com/mimimoneydev/stratusgrid/actions/workflows/ci.yml/badge.svg)](https://github.com/mimimoneydev/stratusgrid/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-00AEEF.svg)](LICENSE)
![Tests](https://img.shields.io/badge/pytest-61%20passed-10B981)
![E2E](https://img.shields.io/badge/playwright-9%20passed-10B981)

---

## Category 1 blueprint coverage — at a glance

| What the category asks for (VAL/GC) | Where it lives | Proof it is real |
| --- | --- | --- |
| **Utility Placement & Ability Analysis** | Scouting Room → *Utility* tab: 12×12 placement heatmaps, cast origins (observed) vs inferred landings (modelled), side / window / category / ability filters | `UtilityPanel.tsx` · `GET /api/grid/utility` · 25 real-GRID tests |
| **Operator Tendency & Sniper Profiler** | Scouting Room → *Sniper* tab: holders, buy rate + 95% CI, handoffs, timing windows, setup depth, ranked zones | `OperatorPanel.tsx` · `GET /api/grid/operator` |
| **Evidence behind every tendency** | Every card shows n, the share, a 95% Wilson interval and the round denominator; `Evidence coverage` strip reports sample strength | `InsightCard.tsx` · `GET /api/grid/coverage` · `docs/METHODOLOGY.md` |
| **Anti-strat for Cloud9** | "How Cloud9 punishes it" on every card, Coach Mode's P1→P3 counter blueprint and a downloadable Markdown playbook | `CoachMode.tsx` · `GET /api/grid/playbook` |
| **Self-scouting** | Cloud9 / Cloud9 GC self-scout cards with the habit and the fix | `SelfScoutPanel.tsx` · `GET /api/grid/insights?scope=self` |
| **JetBrains toolchain** | WebStorm · PyCharm · DataGrip · Junie · JetBrains Air — with receipts | `docs/jetbrains/README.md` |

## Impact in numbers

- **1,484 of 2,361** team-map-side slices (63%) carry **n ≥ 20** rounds; median slice **25 rounds** (max 241) — `GET /api/grid/coverage`.
- The headline tendency — Team Liquid Visa · Fracture → Trapwire to A Main, **25 of 101 attack rounds (25%, 95% CI 17–34%)** — is backed by **4 matches** of the official corpus.
- Reproducing that one line by hand means scrubbing roughly **4 matches of VOD (≈3–5 h)**; in Coach Mode it is **3 clicks (< 10 s)** — an order-of-magnitude estimate, not a timed study.
- **857 series · 42,607 rounds · 13 maps · 176 teams** scouted; **28 series / 1,404 rounds** in the Cloud9 self-scout slice.

---

## Judge's 60-second tour

**Live demo:** <https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/?sharecode=ZL5VDR6JRM> — no login, no install. The hosted build runs on the embedded official-GRID snapshot (the header badge reads `SNAPSHOT`; start the engine locally for `ENGINE LIVE`). **First load after idle can take ~20–30 s while the host wakes** — if you ever see a 502, reload once; it is instant after that.

**Demo video (2:55):** <https://www.youtube.com/watch?v=Vpzp911jVmA>

1. **Open the demo** → the **Scouting Room** loads on official GRID aggregates (857 series · 42,607 rounds · 13 maps · 176 teams). Every insight card states its sample size and 95% Wilson interval.
2. **Pick the matchup** in the left rail: team **Team Liquid Visa**, map **Fracture** (or any team and map).
3. **Click `Coach Mode`** (top right) → Step 1 shows the round-denominator check → **Build scouting brief**.
4. **Read three tendencies** → Step 2: three plain-language tendencies with evidence bars and hot-zone maps → **Build counter blueprint**.
5. **Step 3 · Counter blueprint** → prioritised actions (P1/P2/P3) with a sample-size check → **Copy brief** copies the coach-ready text, **Download playbook** saves the same brief as a Markdown playbook (`GET /api/grid/playbook`).
6. **Check the sample strength** → the `Evidence coverage` strip at the bottom of the brief tab shows how many team-map-side slices carry n ≥ 20 (1,484 of 2,361 · median 25 rounds).
7. *(Optional)* Back in the Scouting Room: the **Utility** tab toggles **Cast origins (observed)** vs **Inferred landings (modelled)**; the **Sniper** tab shows holders, buy rate with 95% CI, handoffs, timing windows and setup depth; **Scout Cloud9 ourselves** opens the self-scout; the **AI Analyst** tab answers plain-English questions with evidence citations.

Hosted routes: [`/ai-workflow`](https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/ai-workflow?sharecode=ZL5VDR6JRM) · [`/dossier`](https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/dossier?sharecode=ZL5VDR6JRM) · [`/war-room`](https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/war-room?sharecode=ZL5VDR6JRM) (synthetic sandbox). Prefer local? See [Quick start](#quick-start).

---

## What it is

Two surfaces, one codebase:

| Surface | Route | Data | Purpose |
| --- | --- | --- | --- |
| **Scouting Room** | `/` | **Official GRID corpus** — 857 series, 42,607 rounds, 13 maps, plus a 28-series Cloud9 self-scout slice | Scout any of 176 teams: utility placement heatmaps, sniper/operator profiler, Cloud9 self-scout, evidence-cited AI analyst and a 3-step Coach Mode |
| **Synthetic sandbox** | `/war-room` | Deterministic simulated scrims (3 original maps, 24 rounds each) | Interactive what-if counter-strat scoring, 60 FPS React-Konva map, timeline playback, execute choreography, sightlines and rotation velocity |

Plus a printable **Coach Dossier** (`/dossier`) and the interactive **AI Workflow Story** (`/ai-workflow`).

No API keys, no external downloads. The app ships a complete offline snapshot: with the backend stopped, every view still works and the top-right badge reads `SNAPSHOT` instead of `ENGINE LIVE`.

---

## Architecture & data flow

**System architecture, start → end.** Colour is the flow: cyan = official GRID data, amber = query/serve, violet = AI workflow, emerald = synthetic sandbox (kept separate), rose = coach output & verification.

![StratusGrid system architecture — animated, start to end](docs/readme/architecture.gif)

**Data flow, raw feed → coach brief.** Ingest → scan → aggregate → serve → explain → decide → verify, with the real numbers on every step.

![StratusGrid data flow — animated, raw feed to coach brief](docs/readme/dataflow.gif)

Both GIFs are generated from [`scripts/readme/diagrams.html`](scripts/readme/diagrams.html) by `./scripts/readme/build.sh` (Playwright frames → ffmpeg palette GIF); the cover and the info strip above come from the same source.

---

## Demo video (2:55)

[![StratusGrid demo video](docs/video/poster.jpg)](https://www.youtube.com/watch?v=Vpzp911jVmA)

**▶ [Watch the demo on YouTube](https://www.youtube.com/watch?v=Vpzp911jVmA)** — 2:55, 1920×1080, 30 fps, H.264/AAC. In-repo copy: [`docs/video/stratusgrid-demo.mp4`](docs/video/stratusgrid-demo.mp4).

A narrated walkthrough (Microsoft neural voice **`en-US-AndrewNeural`**) covering the problem, the Scouting Room on official GRID data, Utility Placement, the Sniper/Operator profiler, Cloud9 self-scout, the grounded AI analyst, Coach Mode, the synthetic what-if sandbox, the architecture and verification (61 pytest · 9 Playwright · CI), and the JetBrains toolchain (WebStorm, PyCharm, DataGrip, Junie, JetBrains Air). Intro, animated scene graphics and outro are original; the music bed is synthesized from scratch.

The full source is in [`video/`](video/README.md): narration script (`narration.json`), TTS (`tts.py`), timeline builder, NumPy music generator, sidechain mix, the HTML/CSS scene player (`scenes.html`) and the Playwright frame renderer (`render.mjs`). `./video/build.sh` rebuilds the MP4 end to end.

---

## Screenshots

| Scouting Room — official GRID data | Coach Mode — guided counter blueprint |
| --- | --- |
| ![Scouting Room](docs/screenshots/scouting-room.png) | ![Coach Mode](docs/screenshots/coach-mode.png) |

| Sniper / Operator profiler | Cloud9 self-scout |
| --- | --- |
| ![Sniper profiler](docs/screenshots/sniper-profiler.png) | ![Self-scout](docs/screenshots/self-scout.png) |

| Synthetic sandbox — What-If counter-strat | Print-ready dossier |
| --- | --- |
| ![Sandbox](docs/screenshots/counter-strat.png) | ![Dossier](docs/screenshots/dossier-print.png) |

More in [`docs/screenshots/`](docs/screenshots).

---

## Why it stands out

- **Real GRID data first.** Every percentage on the Scouting Room comes from observed rounds in the official starter corpus, with a 95% Wilson confidence interval rendered as an evidence bar. No synthetic numbers are mixed into the real experience.
- **Both featured blueprints, built on real data.**
  - *Utility Placement & Ability Analysis* — placement cells per ability, side, timing window and category, placeable-utility priority, and a clear split between **observed cast origins** and **modelled inferred landings**.
  - *Operator Tendency & Sniper Profiler* — possession / buy rate per holder with CI, best map, handoffs, hold-timing windows, aggressive-vs-passive setup depth and ranked setup zones.
- **Cloud9 self-scout.** The same engine run on Cloud9 and Cloud9 GC: the habits opponents can read, and how to fix them before the next match.
- **Grounded AI analyst.** Retrieves aggregates before writing, resolves team / map / player from the question, cites its evidence. `OPENAI_API_KEY` is optional and only rewrites the grounded draft; the deterministic engine answers instantly without it.
- **Coach Mode.** Three steps for a coach with no analytics background: pick the matchup → read three plain-language tendencies → get a prioritised counter blueprint you can copy.
- **Sandbox for what-if modelling.** The only place synthetic data lives, clearly labelled, with an interactive counter-strat evaluator that scores user-placed defensive utility against historical executes and sightlines.
- **Compliant and reproducible.** Aggregates only in git (no raw feeds, player IDs or match IDs), a committed ETL, original schematics, MIT licence, and JetBrains configs for WebStorm, PyCharm, DataGrip, Junie and Air.

---

## Quick start

### Option A — Docker (one command)

```bash
docker compose up --build
# Scouting Room   → http://localhost:3000/
# Sandbox         → http://localhost:3000/war-room
# Dossier         → http://localhost:3000/dossier
# AI Workflow     → http://localhost:3000/ai-workflow
# API docs        → http://localhost:8000/docs
```

### Option B — local development

```bash
# 1. Analytics engine (Python 3.12)
cd services/engine
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 2. Web app (Node 20+, Next.js 15)
cd apps/web
npm install
npm run dev            # http://localhost:3000
```

The Next.js app proxies `/engine/*` to the engine at request time using `ENGINE_INTERNAL_URL` (default `http://localhost:8000`). If the engine is not running, everything still works from the embedded snapshots.

### Optional configuration

Copy `.env.example` to `.env` only if you want to override defaults. Everything works with zero configuration.

| Variable | Service | Default | Purpose |
| --- | --- | --- | --- |
| `OPENAI_API_KEY` | engine | empty | Optional LLM rewrite of grounded analyst drafts; empty = deterministic engine |
| `OPENAI_MODEL` / `OPENAI_BASE_URL` | engine | `gpt-4o-mini` / OpenAI | OpenAI-compatible endpoint |
| `ENGINE_INTERNAL_URL` | web | `http://localhost:8000` | Engine URL used by the `/engine/*` proxy route |
| `CORS_ORIGINS` | engine | `*` | Allowed browser origins |
| `STRATUSGRID_MAX_UPLOAD_MB` / `STRATUSGRID_MAX_DECOMPRESSED_MB` | engine | `60` / `300` | Upload safety limits (`.jsonl` or `.jsonl.zst`) |

Hosting instructions (Render blueprint, Fly.io templates, Vercel + engine host): [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

---

## What you can do in the app

### 1. Scouting Room (`/`)

- **Top bar** — provenance badge (`OFFICIAL GRID DATA · 857 series · 42,607 rounds · 13 maps · C9 28 series`), **Coach Mode / Analyst Room** toggle, links to Sandbox, Coach Dossier, AI Workflow, and the live/snapshot engine badge.
- **Left rail** — opponent selector (176 teams, quick picks), map chips, side (Both / Attack / Defense), utility window (`0-20s`, `20-40s`, `40s+`), utility type (placeable, recon, smoke, stall, flash), ability, **Cast origins / Inferred landing** layer, **Utility heat / Sniper setup** map layer, and the **Scout Cloud9 ourselves** shortcut.
- **Center stage** — original schematic floorplan with a 12×12 placement heatmap, callouts, click-to-inspect cells, legend and KPI strip (casts, rounds, matches, attack/defense round denominators, inferred landings or handoffs).
- **Inspector tabs**
  - **Brief** — insight cards ranked by sample: plain-language “So what”, evidence bar with 95% CI, and “How Cloud9 punishes it”. Click a card to slice the map to that tendency.
  - **Utility** — placeable utility priority, placement zones table, abilities used, and the observed-vs-modelled explanation for the active data layer.
  - **Sniper** — holders with possession rounds / buy rate and CI, handoffs per map, hold-timing windows, setup depth (forward vs deep) and setup zones.
  - **Self-scout** — Cloud9 and Cloud9 GC predictability cards with “Fix before next match”.
  - **AI Analyst** — grounded chat with evidence citations and follow-up questions.

### 2. Coach Mode (`/` → Coach Mode)

1. **Pick the matchup** — search 176 teams, choose a map, see the sample (series, casts, sniper samples, buy rounds, attack/defense round denominators).
2. **Read three tendencies** — plain-language cards with evidence bars and a hot-zone mini map.
3. **Counter blueprint** — one prioritised action per tendency, a sample-size check (thin samples flagged *directional only*), and **Copy brief**.

### 3. Synthetic sandbox (`/war-room`)

Clearly labelled with a banner and a `SANDBOX` badge, and always one click from the Scouting Room. Features: React-Konva map with zoom/pan, five toggleable layers (floorplan, heatmap, sightlines, utility choreography, interactive counter-strat), `0:00 → 1:40 + post-plant` timeline playback at 1×/2×, left filters, right inspector (Brief / Combos / Duels / Rotations / AI), and the **What-If counter-strat** tool. Upload your own GRID JSONL (`.jsonl` or `.jsonl.zst`) to run the sandbox analytics on a real match.

### 4. Coach Dossier (`/dossier`)

A print-ready brief for the sandbox match: executive brief, execute tendencies, counter-strat blueprint with an SVG map, sightline matrix, rotation discipline, round-by-round appendix. Prints to 3 A4 pages with white margins.

### 5. AI Workflow Story (`/ai-workflow`)

Interactive 7-stage evidence pipeline, live grounded-analyst demo with retrieval trace, JetBrains tooling matrix, guardrails and receipts. Companion to [`AI_SHOWCASE.md`](AI_SHOWCASE.md).

---

## Official GRID data pipeline

The official GRID starter corpus lives outside the repository. Its licensed feeds are **not** committed; instead `python -m app.etl_grid` reduces them to an aggregate-only bundle.

| Coverage | Series | Rounds | Maps | Ability casts | Sniper damage events |
| --- | --- | --- | --- | --- | --- |
| Official corpus | 857 | 42,607 | 13 | 891,082 | 19,348 |
| Cloud9 / Cloud9 GC slice | 28 | 1,404 | 12 | 31,588 | 560 |

The round-denominator scan counts **43,032 round-starts** across 857 series and yields **2,361 team-map-side denominators** for **176 teams** (the extraction pipeline reports 42,607 completed rounds; feeds can contain restarted or invalidated rounds).

**Bundle** — `data/real/grid_scouting.json` (mirrored to `apps/web/src/lib/fallback/grid-scouting.json`): utility placement cells (cast + landing), sniper damage cells, sniper possession rows, handoffs, round denominators per team-map-side, curated insight cards, team directory and original schematic metadata. No raw events, player IDs, match IDs or timestamps. See [`data/real/README.md`](data/real/README.md) and [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

**Rebuild the bundle** (needs the starter corpus and the extraction-pipeline aggregate slices):

```bash
cd services/engine
python -m app.etl_grid \
  --starter-dir /path/to/stl-hackathon-2026-grid-starter-full \
  --aggregates /path/to/aggregates.json /path/to/c9_aggregates.json \
  --output ../../data/real/grid_scouting.json \
  --denominators-cache ../../data/real/.round_scan_cache.json
cp ../../data/real/grid_scouting.json ../../apps/web/src/lib/fallback/grid-scouting.json
```

**Real-GRID endpoints**

| Method | Path | Returns |
| --- | --- | --- |
| `GET` | `/api/grid/overview` | Coverage, maps + schematic metadata, teams, abilities, agents, players, counts |
| `GET` | `/api/grid/scouting` | The full committed bundle |
| `GET` | `/api/grid/utility` | Utility placement profile — filters: `team`, `opponent`, `map`, `side`, `category`, `ability`, `bucket`, `agent`, `kind=cast\|landing` |
| `GET` | `/api/grid/operator` | Sniper profiler — filters: `team`, `opponent`, `map`, `side`, `player`, `bucket` |
| `GET` | `/api/grid/insights` | Curated + dynamic insight cards — `team`, `map`, `scope`, `limit` |
| `POST` | `/api/grid/analyst/query` | Grounded answer — `{ question, team?, map? }` → answer, citations, follow-ups, engine, intent, evidence_count, latency_ms |

---

## Architecture

```text
stratusgrid/
├── .air/                              # JetBrains Air task briefs
├── .github/workflows/ci.yml           # pytest · tsc · next build · Playwright
├── .idea/                             # WebStorm / PyCharm / DataGrip configs
├── .junie/guidelines.md               # Agent rules and verification gates
├── apps/web/                          # Next.js 15 · React 19 · TypeScript · Tailwind · React-Konva
│   ├── e2e/scouting.spec.ts           # Playwright browser smoke suite
│   ├── playwright.config.ts
│   └── src/
│       ├── app/
│       │   ├── page.tsx               # Scouting Room (official GRID data) + Coach Mode
│       │   ├── war-room/page.tsx      # Synthetic sandbox (React-Konva)
│       │   ├── dossier/page.tsx       # Printable coach dossier
│       │   ├── ai-workflow/page.tsx   # Interactive AI workflow story
│       │   └── engine/[...path]/route.ts  # Runtime proxy → FastAPI (ENGINE_INTERNAL_URL)
│       ├── components/grid/           # Real-GRID UI: top bar, coach mode, insight card,
│       │                              #   real map, utility/operator/self-scout panels, analyst
│       ├── components/canvas/         # Sandbox Konva layers
│       ├── components/hud/            # Sandbox HUD
│       ├── components/analyst/        # Sandbox analyst chat + win-prob chart
│       └── lib/                       # types, api, gridReal (profiles + offline analyst),
│                                      #   gridTypes, fallback JSON (grid + sandbox)
├── services/engine/                   # Python 3.12 · FastAPI · DuckDB · pandas · NumPy
│   ├── app/
│   │   ├── main.py                    # HTTP API + uploads (incl. .jsonl.zst)
│   │   ├── grid_real.py               # Real-GRID profiles, insights, grounded analyst
│   │   ├── etl_grid.py                # Round-denominator scan + bundle assembly
│   │   ├── export_warehouse.py        # DuckDB file for DataGrip
│   │   ├── generator.py, ingest.py    # Sandbox telemetry + GRID JSONL adapters
│   │   ├── analytics.py               # Sequences, sightlines, rotation, counter-strat
│   │   ├── ai_analyst.py              # Sandbox grounded analyst
│   │   └── export_sample.py, export_fallback.py
│   ├── sql/tactical_views.sql         # 13 DuckDB views (DataGrip dialect)
│   └── tests/                         # 36 sandbox + 20 real-GRID tests
├── data/
│   ├── real/grid_scouting.json        # Official GRID aggregate bundle
│   └── samples/c9_scrim_citadel_grid.jsonl  # Deterministic sandbox sample
├── deploy/fly/                        # Fly.io templates
├── docs/                              # methodology, Devpost copy, demo script, deployment,
│                                      #   JetBrains receipts (jetbrains/), screenshots, video/
├── docs/readme/                       # cover.png, architecture.gif, dataflow.gif, badges.gif
├── docs/video/stratusgrid-demo.mp4    # 2:55 narrated demo video (1080p30) · YouTube: https://www.youtube.com/watch?v=Vpzp911jVmA
├── video/                             # video source: narration, TTS, music synth, scenes.html, renderer
├── scripts/jetbrains/inspect.sh       # headless WebStorm + PyCharm inspections → summary.json
├── scripts/readme/                    # diagrams.html + render.mjs + build.sh → cover + 3 GIFs
├── render.yaml, docker-compose.yml, LICENSE, README.md, AI_SHOWCASE.md
```

---

## Analytics definitions

### Real-GRID layer (`services/engine/app/grid_real.py`, `apps/web/src/lib/gridReal.ts`)

- **Placement cells** — 12×12 grid (`bx`, `by` ∈ 0…11) with nearest-callout zones from `mapMeta`. `kind = cast` is the observed player position at cast; `kind = landing` is the inferred effect cell from the ability supplement.
- **Round denominator** — observed `game-started-round` events per `(team, map, side)` from the ETL scan. Shares are `rounds / denominator` with a 95% Wilson interval. When no denominator exists, the UI shows raw `n` and says so.
- **Sniper buy rate** — `possessionRounds / roundsPlayed` per player-map-side with a 95% Wilson interval; best map by buy rate.
- **Hold-timing windows** — sniper damage samples bucketed `0–20s`, `20–40s`, `40s+`.
- **Setup depth** — forward (`by ≥ 6`) vs deep/passive (`by < 6`), share of sniper damage samples.
- **Category priority for insights** — placeable > operator > recon > stall > smoke > flash; dynamic cards require the group to exist in the bundle.

### Sandbox layer (`services/engine/app/analytics.py`)

- **Execute sequences** — same-team casts chained when `|Δt| ≤ 4.0s` and distance `≤ 220px` (connected components, ≥ 2 casts).
- **Trade spacing** — traded when a surviving teammate was within `180px` of the victim at death and killed the killer within `3.5s`.
- **Sightlines** — every first-duel kill and every long-range sniper kill.
- **Rotation velocity** — defender displacement over the `6.0s` window from first opposite-site attacker utility/contact; `over_rotated` at `≥ 55 px/s` while anchored on the opposite site.
- **Counter-strat** — `0.48 × execute_disruption + 0.34 × sightline_denial + 0.18 × round_coverage`, with per-utility-type factors documented in `.junie/guidelines.md`.
- **Win probability** — pre-round from score/side/buy; post-round from a first-to-13 DP.

---

## API reference (sandbox + shared)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service status, matches loaded, event counts, LLM availability |
| `GET` | `/api/matches` | List loaded matches (simulated + uploaded) |
| `GET` | `/api/matches/{id}` | Full match payload: map, rounds, kills, casts, sequences, sightlines, rotation, trajectories, summary |
| `POST` | `/api/matches/upload` | Upload GRID JSONL (raw body or multipart; `.jsonl` or `.jsonl.zst`) |
| `POST` | `/api/samples/{id}/import` | Import a bundled sandbox sample (`citadel`, `harborline`, `foundry`) |
| `POST` | `/api/counter-strat` | Evaluate placed defensive utility → score, grade, breakdown, affected sequences/sightlines, recommendations |
| `POST` | `/api/analyst/query` | Sandbox grounded analyst with `[Round N]` citations |

Interactive docs at `http://localhost:8000/docs`.

---

## GRID JSONL ingestion

- Accepts flattened StratusGrid-style JSONL (see `data/samples/c9_scrim_citadel_grid.jsonl`) and raw GRID envelope JSONL (`occurredAt` + `events[]`, e.g. `game-started-round`, `player-killed-player`, `player-used-ability`, `player-completed-plantBomb`, `team-won-round`).
- `.jsonl.zst` / `.zst` uploads are decompressed transparently with a safety cap; the first game of a multi-game series file is ingested.
- Coordinates are affine-normalised onto `[0, 1000] × [0, 1000]` and tagged with elevation (`Ground`, `Elevated/Heaven`, `Lower/Underpass`).
- Raw GRID envelopes lack map-calibrated positions for every map, so callouts on uploaded real feeds use the closest original template geometry and the payload carries a warning. The Scouting Room does not depend on uploads — it uses the committed aggregate bundle.

---

## JetBrains tooling & AI workflow

| Tool | Installed locally | Role | Committed artifacts |
| --- | --- | --- | --- |
| **JetBrains Air** | Air CLI **3.3.0** (`~/.local/bin/air`), **logged in as Mike Ns**; AI access sources: All Products Pack (`LQ8QCX40QC`) + AI Ultimate (`UY4JNO2CDE`), valid to 2027-02-27; Air plugin bundled in each 2026.3 IDE | Agent task briefs spanning web + engine; `air agents run junie` executed a real task on the repo (AI Ultimate) | `.air/README.md`, `.air/tasks/*.md`, `docs/jetbrains/junie-session/air-cli-run.txt`, `air-cli-change.diff` |
| **WebStorm** | **2026.3.2** (`WS-263.9005.87`, arm64) | Frontend development, headless inspections, e2e | `.idea/runConfigurations/Web_Frontend__WebStorm_.xml`, `Web_E2E__WebStorm_.xml` |
| **PyCharm** | **2026.3.2** (`PY-263.9005.85`, arm64) | Engine, ETL, tests, headless inspections | `.idea/runConfigurations/Analytics_Engine__PyCharm_.xml`, `Engine_Tests__PyCharm_.xml`, `Export_Warehouse__PyCharm_.xml` |
| **DataGrip** | **2026.3.2** (`DB-263.9005.88`, arm64) | DuckDB views and bundle inspection | `.idea/sqldialects.xml`, `.idea/dataSources.xml`, `data/warehouse/stratusgrid.duckdb` via `python -m app.export_warehouse` |
| **Junie** | **Junie CLI 26.12.2** (`~/.local/bin/junie`, routed through Air with AI Ultimate) + `ej-263.2144.30` plugin + repo rules | Real agent tasks: regression tests for the utility merge and the operator holder aggregation (**56 passed**) + read-only review of the Air brief | `.junie/guidelines.md`, `docs/jetbrains/junie-session/` (`transcript.txt`, `change.diff`, `air-brief-review.txt`, `air-cli-run.txt`, `air-cli-change.diff`), `docs/screenshots/jetbrains/Junie-cli-auth.png` |

Installation details, first-run status and the raw inspection receipts are in [`docs/jetbrains/README.md`](docs/jetbrains/README.md). The full AI-powered workflow story, including receipts and real iteration loops, is in [`AI_SHOWCASE.md`](AI_SHOWCASE.md). The interactive version is at `/ai-workflow`.

---

## Verification

| Check | Command | Result |
| --- | --- | --- |
| Backend tests | `cd services/engine && pytest -q` | **61 passed** (36 sandbox + 25 real GRID) |
| TypeScript | `cd apps/web && npx tsc --noEmit` | clean |
| Production build | `cd apps/web && npm run build` | clean — `/`, `/war-room`, `/dossier`, `/ai-workflow`, `/engine/*` |
| Browser e2e | `cd apps/web && npm run test:e2e` | **9 passed** (Scouting Room, filters, tabs, analyst, coverage summary, Coach Mode, playbook download, sandbox label, dossier/workflow) |
| Offline mode | stop the engine, reload `/` | badge reads `SNAPSHOT`; profiles, Coach Mode, analyst snapshot all work |
| Dossier print | print `/dossier` to PDF | 3 A4 pages, white margins, verified page by page |
| JetBrains inspections | `scripts/jetbrains/inspect.sh` | WebStorm **51 → 19** findings on `apps/web`; PyCharm **228 → 198** on `services/engine` (raw XML in `docs/jetbrains/inspections/`) |
| README diagrams | `./scripts/readme/build.sh` | cover PNG + 3 animated GIFs (architecture, data flow, info strip) rebuilt from `scripts/readme/diagrams.html` |
| JetBrains Air + Junie sessions | `docs/jetbrains/junie-session/` | Junie (direct, Junie Lite) added `test_utility_rows_merge_opponents_unfiltered_and_filter_when_requested`; **Air CLI** (`air agents run junie`, AI Ultimate) added `test_operator_holders_aggregate_across_maps_without_map_filter` → **56 passed**; read-only review of `.air/tasks/01-real-grid-scouting.md` |
| Demo video | <https://www.youtube.com/watch?v=Vpzp911jVmA> · in-repo `docs/video/stratusgrid-demo.mp4` | 1920×1080 · 30 fps · **2:55** (< 3:00) · narrated by `en-US-AndrewNeural` · rebuild with `./video/build.sh` |
| CI | `.github/workflows/ci.yml` | engine + web + e2e jobs on every push/PR |
| Docker | `docker compose up --build` | files provided; not executed in the build sandbox (no Docker daemon) |

---

## Submission package

- [`docs/DEVPOST_SUBMISSION.md`](docs/DEVPOST_SUBMISSION.md) — ready-to-paste Devpost copy, links table and bonus-track answer.
- [Watch the 2:55 demo video on YouTube](https://www.youtube.com/watch?v=Vpzp911jVmA) — in-repo copy: [`docs/video/stratusgrid-demo.mp4`](docs/video/stratusgrid-demo.mp4) (source in [`video/`](video/README.md)).
- [`docs/DEMO_VIDEO_SCRIPT.md`](docs/DEMO_VIDEO_SCRIPT.md) — shot-by-shot script with voice-over (the structure the video follows).
- [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) — data source, ETL, metric definitions, limitations, attribution.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Render blueprint, Fly.io templates, Vercel + engine host, post-deploy checklist.
- [`AI_SHOWCASE.md`](AI_SHOWCASE.md) — Best AI-Powered Workflow Story.

---

## Determinism, limits & honest assumptions

- **Aggregates, not trajectories.** The real bundle cannot replay paths; playback exists in the sandbox and for uploaded feeds.
- **12×12 zone bins.** Placement is zone-level, not pixel-level; callouts are nearest-anchor approximations.
- **Inferred landings are modelled.** They come from the ability supplement and are always labelled as such.
- **Small samples are flagged.** Coach Mode marks cards with fewer than 8 rounds as *directional only*; Wilson intervals widen.
- **The sandbox is simulated.** It is labelled everywhere and never mixed with official aggregates.
- **No live feed.** Pre-match scouting on historical series, not a live overlay.
- **JetBrains IDEs.** WebStorm, PyCharm, DataGrip 2026.3.2, Air CLI 3.3.0 and Junie CLI 26.12.2 are installed on the build machine; headless inspections, DataGrip's warehouse export and Air CLI + Junie sessions run without a GUI. The hackathon **All Products Pack** and **AI Ultimate** codes are redeemed on the JetBrains account (valid to 2027-02-27): Air CLI is logged in (`air agents run junie` works, Loop 11), Junie ran two real tasks, and IDE activation/trust dialogs still need one human click — see [`docs/jetbrains/README.md`](docs/jetbrains/README.md) for the exact state and screenshots.

---

## License

**MIT License** — © 2026 StratusGrid contributors. Full text in [`LICENSE`](LICENSE).

```text
MIT License

Copyright (c) 2026 StratusGrid contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Data, IP & attribution

- **Code:** MIT (above). Diagrams, cover art and the demo video are original work released under the same licence.
- **Official GRID data:** used under the hackathon's data terms; only **aggregates** are redistributed in `data/real/grid_scouting.json` (no raw feeds, match IDs, series IDs, event IDs or timestamps). Raw feeds stay outside git.
- **Third-party names:** VALORANT, League of Legends, Cloud9, JetBrains and GRID are trademarks of their respective owners. StratusGrid is an independent hackathon project, not affiliated with or endorsed by Riot Games, Cloud9, GRID or JetBrains.
- **Original assets:** sandbox maps, agents, roles and weapon codenames are original; real-data schematics are original vector diagrams with generic architectural callouts; the demo-video music bed is synthesized from scratch.
