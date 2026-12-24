# StratusGrid

**High-Altitude Tactical Telemetry & Counter-Strat Engine** — an AI-assisted scouting war room for 5v5 hero-shooter coaches, built for **Category 1 (Tactical FPS Scouting)** and the **Best AI-Powered Workflow Story** bonus at the **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026**.

StratusGrid turns GRID-style telemetry into a 60 FPS spatial command centre: clustered utility executes, first-duel and sniper sightlines, rotation-velocity flags, a live "What-If" counter-strat evaluator, a grounded round-citing analyst, and a printable pre-match coach dossier.

![StratusGrid war room](docs/screenshots/war-room.png)

<p>
  <code>Next.js 15</code> · <code>React 19</code> · <code>React-Konva</code> · <code>Tailwind CSS</code> · <code>FastAPI</code> · <code>DuckDB</code> · <code>NumPy / SciPy</code> · <code>pytest (36 passing)</code> · <code>MIT</code>
</p>

---

## Why it stands out

- **Zero-friction for judges.** One command with Docker, or two local commands. Three complete 24-round pro-style scrims across three original maps load instantly — no API keys, no external data downloads, no sign-in.
- **Spatial, not just tabular.** A React-Konva engine renders original vector floorplans with five toggleable layers, a 60 FPS timeline, smooth zoom/pan and a click-to-place counter-strat tool.
- **Coaching concepts as explicit math.** 4.0s / 220px utility clustering, 180px / 3.5s trade spacing, 6s / 55 px/s rotation velocity, and a transparent 48 / 34 / 18 counter-strat score.
- **AI that shows its receipts.** Every analyst answer is retrieved from DuckDB first, returns clickable round citations, and works identically with or without an LLM key. The LLM only rewrites an evidence pack.
- **Real JetBrains footprint.** `.idea/` run configurations for WebStorm and PyCharm, DataGrip DuckDB dialect mapping for the SQL views, and `.junie/guidelines.md` for the coding agent.

| War room | Counter-strat What-If |
| --- | --- |
| ![War room](docs/screenshots/war-room.png) | ![Counter-strat](docs/screenshots/counter-strat.png) |
| **AI coach (grounded, cited)** | **Coach dossier (print-ready)** |
| ![AI coach](docs/screenshots/ai-coach.png) | ![Dossier](docs/screenshots/dossier.png) |
| **AI workflow story** | **Live grounded analyst demo** |
| ![AI workflow](docs/screenshots/ai-workflow.png) | ![AI workflow analyst](docs/screenshots/ai-workflow-analyst.png) |

More screenshots: [`utility-combos.png`](docs/screenshots/utility-combos.png) · [`sightline-matrix.png`](docs/screenshots/sightline-matrix.png) · [`dossier-print.png`](docs/screenshots/dossier-print.png)

---

## Quick start

### Option A — Docker (one command)

```bash
docker compose up --build
```

| Surface | URL |
| --- | --- |
| War room | <http://localhost:3000> |
| Coach dossier | <http://localhost:3000/dossier> |
| AI workflow story | <http://localhost:3000/ai-workflow> |
| Engine API docs (Swagger) | <http://localhost:8000/docs> |
| Engine health | <http://localhost:8000/api/health> |

The web container proxies `/engine/*` to the engine container over the Compose network. No API key is required. To enable the optional LLM rewrite, export `OPENAI_API_KEY` before `docker compose up`.

### Option B — local development

Requirements: Python 3.11+ (Docker uses 3.12), Node.js 20.9+.

```bash
# Terminal 1 — analytics engine
cd services/engine
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Terminal 2 — web app
cd apps/web
npm install
npm run dev
```

Open <http://localhost:3000>. Next.js rewrites `/engine/*` to `ENGINE_INTERNAL_URL` (default `http://localhost:8000`), so no CORS setup is needed. If the engine is not running, the UI automatically switches to the embedded offline snapshot and shows an **Offline snapshot** badge — all three matches, every layer, the dossier, and preset analyst answers remain explorable.

### Optional configuration

Copy `.env.example` to `.env` only if you want to override defaults:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | empty | Optional LLM rewrite for `POST /api/analyst/query`; deterministic synthesis is used when empty or on any failure |
| `OPENAI_MODEL` | `gpt-4o-mini` | Chat-completions model used for the rewrite |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible base URL |
| `ENGINE_INTERNAL_URL` | `http://localhost:8000` | Where Next.js proxies `/engine/*` |
| `NEXT_PUBLIC_API_URL` | empty (same-origin `/engine`) | Point the browser directly at an engine URL instead of the Next proxy |
| `STRATUSGRID_MAX_UPLOAD_MB` | `30` | GRID JSONL upload limit |
| `STRATUSGRID_SAMPLE_DIR` | `<repo>/data/samples` | Location of the bundled JSONL sample |
| `CORS_ORIGINS` | `*` | Comma-separated allowed origins for the engine |

---

## What you can do in the app

### 1. War room (`/`)

A three-zone broadcast-grade command centre:

- **Top command bar** — match library dropdown, **Upload GRID JSONL** modal (drag-and-drop file or import the bundled scrim sample), live telemetry badge, and links to the dossier and AI workflow pages.
- **Left filter rail (280px)** — perspective toggle (`Cloud9 Attack` / `Cloud9 Defense`), buy-tier multi-select (`Pistol`, `Eco`, `Force`, `Bonus`, `Full Buy`), role overlay (`Controller`, `Initiator`, `Sentinel`, `Duelist`), outcome filter (`All`, `C9 Wins`, `Opp Wins`, `Planted`), and a scrollable round log with buy differential, tier matchup, plant/clutch markers, score, W/L and MVP.
- **Center stage** — React-Konva map with mouse-wheel zoom, drag pan and reset view. Five toggleable layers:
  1. **Map** — original vector floorplan: walls, cover, sites, elevation zones, teleporters, spawns and architectural callouts.
  2. **Heat** — Gaussian KDE kill-density or player-presence heatmap, split by team colour, with traded-kill rings.
  3. **Duels** — first-duel and sniper sightlines, faded for non-selected rounds and highlighted for the active round, with weapon badges and hover tooltips (distance, callout, trade status, spacing score).
  4. **Utility** — numbered execute choreography (`1 → 2 → 3…`) with AoE rings, connector path, plant-link badge and per-cast hover details.
  5. **Counter** — click-to-place Defensive Smoke or Counter-Flash; score updates instantly (local preview) and then syncs with `POST /api/counter-strat`.
- **Timeline scrubber** — `0:00` to `1:40` plus post-plant extension, Play/Pause (`1×`/`2×`), colour-coded kill/utility/plant ticks, spike countdown, phase chip, drag-to-scrub, and keyboard shortcuts (`Space` play/pause, `←/→` ±1s, `Shift+←/→` ±5s, `R` restart, `1/2` speed).
- **Right inspector (360px)** — five tabs:
  - **Overview** — round hero, economy split, win-probability swing chart (click a round to jump), six key metrics, and a clickable round story feed.
  - **Duels** — first-duel split, sniper threats, sightline cards, and a rotation/anchor discipline panel with speed bars against the 55 px/s threshold.
  - **Combos** — execute sequences for the selected round or filtered slice; selecting a sequence expands the cast timeline and seeks the map.
  - **Counter** — score gauge, breakdown bars, tool controls, radius slider, Quick setup, per-utility attribution, disrupted sequences, denied sightlines and coaching readout.
  - **AI** — grounded chat with suggested questions, follow-ups and clickable round citations.

### 2. Coach dossier (`/dossier`)

A print-ready pre-match sheet with eight sections: Executive Brief, Three Win Conditions, Opponent Execute Tendencies, Counter-Strat Blueprint (with an SVG map overlay), Sightline & Opening Duel Matrix, Rotation Velocity & Anchor Discipline, Player Scouting Board, and a 24-round appendix. **Print / Save PDF** produces three A4 pages with white margins and no clipped sections.

### 3. AI workflow story (`/ai-workflow`)

An interactive bonus-track walkthrough: a seven-stage pipeline (Ingest → Warehouse → Spatial → What-If → Retrieve → Synthesize → Decide), a live grounded-analyst demo with an evidence trace, the JetBrains tooling matrix, guardrails, division of labour between AI and humans, and three prompt → artifact → verification receipts. See [`AI_SHOWCASE.md`](AI_SHOWCASE.md) for the long-form story.

---

## Architecture

```mermaid
flowchart LR
  subgraph DATA["Telemetry inputs"]
    GEN["Deterministic generator<br/>3 maps × 24 rounds"]
    SAMPLE["data/samples<br/>c9_scrim_citadel_grid.jsonl"]
    UPLOAD["Uploaded GRID JSONL<br/>flattened or raw envelopes"]
  end

  subgraph ENGINE["FastAPI + DuckDB engine (PyCharm)"]
    ING["ingest.py<br/>affine normalise → 0..1000"]
    ANA["analytics.py<br/>DuckDB views + NumPy geometry"]
    SQL["sql/tactical_views.sql<br/>13 analytical views"]
    AI["ai_analyst.py<br/>intent → evidence pack → brief"]
    API["main.py<br/>/api/matches · /upload · /counter-strat · /analyst/query"]
  end

  subgraph WEB["Next.js 15 war room (WebStorm)"]
    MAP["React-Konva engine<br/>5 layers + 60 FPS timeline"]
    HUD["Filter rail · inspector · AI coach"]
    DOS["/dossier print sheet"]
    STORY["/ai-workflow story + live demo"]
  end

  GEN --> ING
  SAMPLE --> ING
  UPLOAD --> ING
  ING --> ANA
  SQL --> ANA
  ANA --> API
  AI --> API
  API -->|"JSON payloads"| MAP
  API -->|"analyst / counter"| HUD
  HUD --> DOS
  HUD --> STORY
  GEN -.->|"offline fallback JSON"| HUD
```

### Repository layout

```text
stratusgrid/
├── .idea/
│   ├── runConfigurations/
│   │   ├── Web_Frontend__WebStorm_.xml
│   │   └── Analytics_Engine__PyCharm_.xml
│   ├── sqldialects.xml
│   ├── modules.xml
│   └── stratusgrid.iml
├── .junie/
│   └── guidelines.md
├── apps/
│   └── web/                          # Next.js 15 + TypeScript + Tailwind + React-Konva
│       ├── src/
│       │   ├── app/
│       │   │   ├── layout.tsx
│       │   │   ├── page.tsx          # Main 3-zone Tactical War Room
│       │   │   ├── dossier/page.tsx  # Printable Pre-Match Coach Dossier
│       │   │   └── ai-workflow/page.tsx # AI Workflow Story + live analyst
│       │   ├── components/
│       │   │   ├── hud/              # TopCommandBar, LeftFilterRail, RightInspectorDrawer, TimelineScrubber
│       │   │   ├── canvas/           # TacticalMapCanvas + Map/Heatmap/Sightline/Utility/Counter/Player layers
│       │   │   └── analyst/          # AiCoachChat, WinProbChart, MarkdownBrief
│       │   └── lib/                  # types.ts, api.ts, analytics.ts, counterStrat.ts, fallbackData.ts + fallback/*.json
│       ├── Dockerfile
│       ├── package.json
│       └── tailwind.config.ts
├── services/
│   └── engine/                       # Python 3.12 + FastAPI + DuckDB + NumPy/SciPy
│       ├── app/
│       │   ├── main.py               # FastAPI app, CORS, registry, upload endpoints
│       │   ├── models.py             # Pydantic v2 schemas + normalisation helpers
│       │   ├── maps.py               # Original Citadel / Harborline / Foundry floorplans
│       │   ├── generator.py          # Deterministic 24-round pro scrim generator
│       │   ├── ingest.py             # GRID JSONL parser, normaliser, envelope adapter
│       │   ├── analytics.py          # DuckDB warehouse, clustering, sightlines, rotation, counter-strat
│       │   ├── ai_analyst.py         # Grounded query engine + optional LLM rewrite
│       │   ├── export_sample.py      # Regenerate the committed JSONL sample
│       │   └── export_fallback.py    # Regenerate the embedded frontend snapshot
│       ├── sql/tactical_views.sql    # DataGrip-compatible DuckDB views
│       ├── tests/test_analytics.py   # 36 pytest checks
│       ├── requirements.txt
│       ├── pytest.ini
│       └── Dockerfile
├── data/samples/c9_scrim_citadel_grid.jsonl
├── docs/screenshots/
├── AI_SHOWCASE.md
├── docker-compose.yml
├── LICENSE
└── README.md
```

---

## Analytics definitions

All thresholds live in `services/engine/app/analytics.py` and are covered by tests.

| Concept | Definition |
| --- | --- |
| Coordinate normalisation | Raw `(x, y)` → `[0, 1000]²` using each map's affine `raw_bounds`; raw `z` → `Elevated/Heaven` (≥80), `Lower/Underpass` (≤−60) or `Ground`. |
| Utility Execute Sequence | Same team, same round, casts chained by connected components when `|Δt| ≤ 4.0s` and Euclidean distance `≤ 220px`; clusters need ≥2 casts. Named `Callout Utility -> Callout Utility -> …` (e.g. `A-Main Recon -> A-Heaven Smoke -> A-Site Smoke -> A-Main Flash -> A-Site Flash`). Phases: `execute`, `fake`, `retake`, `setup`. |
| Sightline matrix | Every first-duel kill and every `Long-Range Sniper` kill becomes a `(killer_x, killer_y) → (victim_x, victim_y)` vector with weapon category, engagement distance, callout and `sightline_kind` (`first_duel`, `sniper`, `both`). |
| Trade spacing | A kill is `traded` when a surviving teammate of the victim was within `180px` at the moment of death and killed the original killer within `3.5s`. Traded kills score `100`; untraded kills score `0–50` from nearest-teammate spacing. |
| Rotation velocity | For each defender anchored away from the hit site, measure displacement over the `6.0s` window starting at `max(first opposite-site attacker utility/contact, 5.8s setup settle)`. Flag `over_rotated` when average speed `≥ 55 px/s`. Profiles classify `Early Rotator`, `Aggressive Rotator`, `Mid Flex`, `Disciplined Anchor`, `Sniper Anchor`. |
| Counter-strat score | `0.48 × execute_disruption + 0.34 × sightline_denial + 0.18 × round_coverage`, 0–100, graded S–F. Execute coverage is length-weighted circle–polyline intersection over historical execute paths; sightline denial is circle–segment coverage over first-duel/sniper vectors. |
| Win probability | Pre-round from score difference, side and buy differential; post-round from a first-to-13 series DP with neutral future rounds (12–12 = 50%). |
| Grounded analyst | Intent classification → DuckDB evidence pack → deterministic synthesis; optional LLM rewrite constrained to the evidence and `[Round N]` citations. |

### Built-in maps

| Map | Layout | Highlights |
| --- | --- | --- |
| **Citadel** | 3-lane mid-control | A Main / Mid Courtyard / B Main, Heaven positions, Mid Window, connectors |
| **Harborline** | 2-site split | Sunken Canal (Underpass), Canal Bridge, Market, Overlook, Heaven pods |
| **Foundry** | Teleporter / rotator | Furnace Pit (Underpass), Crucible, Rail Relay and Crucible Lift teleporters, Smelters |

Every wall, cover box, site, callout, spawn, agent, weapon codename and player handle is original to this project. No third-party artwork, icons, audio or trademarks are used.

---

## API reference

Base URL: `http://localhost:8000`. Interactive docs at `/docs`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service status, matches loaded, event count, DuckDB version, LLM configured flag |
| `GET` | `/api/matches` | Match library summaries (score, rounds, event count, top opponent execute) |
| `GET` | `/api/matches/{match_id}` | Full normalised match payload: map, rounds, casts, kills, sightlines, plants, sequences, rotation, trajectories, summary |
| `POST` | `/api/matches/upload` | Ingest GRID JSONL — multipart `file` field or raw JSONL body; returns `UploadResponse` |
| `GET` | `/api/samples` | List bundled sample files |
| `POST` | `/api/samples/{sample_id}/import` | Import the bundled sample through the upload pipeline (`citadel`) |
| `POST` | `/api/counter-strat` | Evaluate virtual defensive utility against opponent attack rounds |
| `POST` | `/api/analyst/query` | Grounded tactical analyst with round citations |

### Examples

```bash
# Ask the grounded analyst
curl -s http://localhost:8000/api/analyst/query \
  -H 'Content-Type: application/json' \
  -d '{"match_id":"c9-vs-neb-citadel","question":"Build a counter-strat for their A execute"}' | jq

# Test a counter-strat placement
curl -s http://localhost:8000/api/counter-strat \
  -H 'Content-Type: application/json' \
  -d '{"match_id":"c9-vs-neb-citadel","utilities":[{"type":"smoke","x":185,"y":500,"radius":125},{"type":"flash","x":235,"y":415,"radius":105}]}' | jq '.score, .grade, .breakdown'

# Upload a GRID JSONL file
curl -s -X POST http://localhost:8000/api/matches/upload \
  -F 'file=@data/samples/c9_scrim_citadel_grid.jsonl' | jq '.match.id, .ingested_events, .normalized_frames'
```

---

## GRID JSONL ingestion

The bundled sample is a GRID-style flattened event stream (one JSON object per line). `match-started` defines teams, players, map template and raw bounds; subsequent events use raw world coordinates, which are affine-normalised on ingest.

```json
{"type":"match-started","match_id":"c9-vs-neb-citadel","map_id":"citadel","teams":[…],"players":[…],"raw_bounds":{"min_x":-3400,"max_x":3800,"min_y":-3000,"max_y":4200}}
{"type":"round-started","round":4,"attack_team_id":"c9","defense_team_id":"neb","buy_tier_attack":"Full Buy","buy_tier_defense":"Bonus","loadout_attack":4950,"loadout_defense":4050,"planned_site":"B"}
{"type":"ability-used","round":4,"t":29.3,"player_id":"c9-quill","team_id":"c9","side":"attack","ability":"Echo Pulse","utility_type":"recon","callout":"B Main","x":…,"y":…,"z":0}
{"type":"player-killed","round":4,"t":34.2,"killer_id":"c9-kestrel","victim_id":"neb-vortex","weapon":"VK-7 Rifle","weapon_category":"Heavy Rifle","first_duel":true,"x":…,"y":…,"killer_x":…,"killer_y":…}
{"type":"spike-planted","round":4,"t":38.4,"player_id":"c9-kestrel","team_id":"c9","site":"B","x":…,"y":…}
{"type":"round-ended","round":4,"t":69.4,"winner_team_id":"c9","end_reason":"spike","planted":true,"site":"B","plant_time":38.4}
```

- **Accepted event types:** `match-started`, `round-started`, `player-frame`, `ability-used`, `player-killed`, `spike-planted`, `round-ended`. Optional `match-ended` is ignored. Only `player-frame` is optional (trajectories fall back to spawn positions).
- **Raw GRID envelopes** (`{"occurredAt":…,"events":[…]}` containing `game-started-round`, `player-used-ability`, `player-killed-player`, `player-completed-plantBomb`, `team-won-round`) are supported on a best-effort basis: the first game in a series is mapped onto one of the three original template floorplans (never official artwork), roles/agents/weapon classes are inferred when absent, and the upload response lists warnings.
- Invalid JSON, missing teams/players, missing `round-ended` events and unsupported schemas return a clean `422` with a human-readable detail message.
- **Regenerate the bundled sample:** `cd services/engine && python -m app.export_sample`.
- **Regenerate the offline frontend snapshot:** `cd services/engine && python -m app.export_fallback` (writes `apps/web/src/lib/fallback/*.json` and `fallbackData.ts`).

---

## AI workflow & JetBrains tooling

StratusGrid's AI story is **evidence first, AI second**. DuckDB views and explicit spatial geometry do the reasoning groundwork; the LLM (optional) only rewrites retrieved evidence into a cited brief; the human coach tests placements, checks cited rounds and makes the final call.

- **9 tactical intents:** `overview`, `utility`, `sightline`, `rotation`, `counter`, `economy`, `plant`, `player`, `site`.
- **Deterministic fallback:** without `OPENAI_API_KEY`, or on timeout/HTTP error/malformed response, a deterministic synthesis engine produces the same structured, round-cited answer instantly.
- **Counter answer with proof:** the `counter` intent even runs a simulated smoke + counter-flash placement on the opponent's most repeated execute and reports the projected disruption score.
- **Full story, prompt receipts and debugging loops:** [`AI_SHOWCASE.md`](AI_SHOWCASE.md).

| Tool | Role | Repository evidence |
| --- | --- | --- |
| **WebStorm** | Next.js 15 / React 19 / Konva frontend, Tailwind design system, TypeScript checks, browser verification | `.idea/runConfigurations/Web_Frontend__WebStorm_.xml`, `apps/web/` |
| **PyCharm** | FastAPI engine, DuckDB analytics, deterministic generator, pytest | `.idea/runConfigurations/Analytics_Engine__PyCharm_.xml`, `services/engine/` |
| **DataGrip** | DuckDB SQL dialect mapping and 13 analytical views | `.idea/sqldialects.xml`, `services/engine/sql/tactical_views.sql` |
| **Junie** | Project rules for compliant, deterministic, placeholder-free changes | `.junie/guidelines.md` |

---

## Verification

What was run on the delivered tree:

```bash
# Backend
cd services/engine
.venv/bin/pytest -q
# 36 passed

# Frontend
cd apps/web
npx tsc --noEmit          # clean
npm run build
# Compiled successfully; routes /, /dossier, /ai-workflow prerendered
```

The pytest suite covers coordinate normalisation, deterministic generation across all three maps, 24-round / 13–11 structure, 4s/220px clustering connectivity, trade-spacing geometry, rotation flags vs disciplined anchors, DuckDB views, counter-strat scoring and filters, nine analyst intents, sample JSONL equivalence, raw GRID envelope ingestion, upload endpoints and error handling.

Headless browser smoke checks (1440×900, zero console errors) covered:

- War room load, match switching (Citadel → Harborline), perspective toggle (Attack ↔ Defense), timeline playback, all inspector tabs.
- Quick setup and manual counter-strat placement, engine sync badge, live AI chat with clickable citations.
- Upload modal → bundled scrim sample import → uploaded match selected.
- Dossier rendering and print-to-PDF (3 A4 pages, white margins, no clipped sections).
- AI workflow pipeline interaction and live grounded-analyst demo.

> Docker packaging is provided (`docker-compose.yml` + both Dockerfiles) for one-command launch; the local Python/Node path above is the one exercised during verification.

---

## Determinism, limits & honest assumptions

- The three matches are **deterministic synthetic pro scrims** (fixed seeds), not real team data. The bundled sample is generated from the Citadel seed; `pytest` checks that regenerating and re-ingesting it reproduces the same rounds, kills, casts and sequences.
- Win probability, player rating and KAST are transparent heuristics intended for scouting storytelling, not betting or official statistics.
- Real GRID envelope uploads are mapped onto original template floorplans; callouts and geometry therefore reflect the template, not the source map.
- The LLM rewrite is optional and never required for any feature. When enabled, it is constrained to the evidence pack; the deterministic engine remains the source of record.
- Docker images were not built in the authoring environment; the Dockerfiles follow standard multi-stage patterns and the Compose healthcheck gates the web container on `/api/health`.

---

## License & IP

- **Code:** [MIT License](LICENSE).
- **Original IP only:** StratusGrid, its three maps, agents, weapon codenames, callouts, icons and UI are original works created for this project. No third-party publisher trademarks, official map artwork, agent portraits, ability icons or licensed telemetry feeds are included or redistributed.
- **Bundled sample:** `data/samples/c9_scrim_citadel_grid.jsonl` is generated by `services/engine/app/generator.py` from the same deterministic seed used at engine startup.
