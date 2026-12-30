# Devpost submission copy — StratusGrid

Ready-to-paste text for the Devpost submission form. The live demo URL is filled in; the only remaining placeholder is the public YouTube URL for the demo video.

---

## Project name

**StratusGrid**

## Tagline (≤ 120 chars)

High-altitude tactical telemetry: turn real GRID match data into coach-ready counter-strats in three clicks.

## Track / category

**Category 1 — Tactical FPS Scouting (VAL/GC)**
Also submitted for: **Best AI-Powered Workflow Story ($1,000 bonus)**

## Links

| Field | Value |
| --- | --- |
| Public repository | `https://github.com/mimimoneydev/stratusgrid` |
| Live demo | <https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/?sharecode=ZL5VDR6JRM> (hosted Scouting Room; runs on the embedded official-GRID snapshot) |
| Demo video (≤ 3 min) | In-repo: [`docs/video/stratusgrid-demo.mp4`](video/stratusgrid-demo.mp4) (2:52, 1080p30, `en-US-AndrewNeural` narration) · `‹YouTube URL after upload›` |
| AI workflow story (bonus) | `https://github.com/mimimoneydev/stratusgrid/blob/main/AI_SHOWCASE.md` |
| AI workflow interactive page | <https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/ai-workflow?sharecode=ZL5VDR6JRM> |
| Methodology | `https://github.com/mimimoneydev/stratusgrid/blob/main/docs/METHODOLOGY.md` |

---

## Inspiration

A VALORANT coach preparing for a match has three days, dozens of opponent series and no analyst. The questions are simple and specific: *Where does their Sentinel put utility, in what percentage of rounds, and what do we do about it? Who holds the sniper, how often do they buy it, and where do they set up? Where are we predictable ourselves?*

Answering those questions today means scrubbing VODs or writing one-off queries. We wanted a war room where the answer is on screen in seconds — with the sample size attached, so a coach can decide whether to trust it. GRID's hackathon dataset made that possible with real Cloud9 and opponent series, and JetBrains' tooling let us build the analytics, the UI and the data workflow in one project.

## What it does

StratusGrid is an AI-assisted scouting suite for a tactical 5v5 hero-shooter. It has two surfaces:

**1. Scouting Room (`/`) — official GRID data, the primary experience**
- Pick any of **176 teams** and any of their maps. Every number comes from **857 real series / 42,607 rounds / 13 maps** in the official GRID starter corpus, plus a dedicated **28-series Cloud9 self-scout slice**.
- **Utility Placement & Ability Analysis** — placement heatmaps on an original schematic floorplan, filterable by side, timing window (`0-20s`, `20-40s`, `40s+`), utility category (placeable, recon, smoke, stall, flash) and individual ability. Placeable utility is prioritised. Cast origins (observed) and inferred landings (modelled from the ability supplement) are separate, clearly labelled layers.
- **Operator Tendency & Sniper Profiler** — sniper possession / buy rate per player with 95% confidence intervals, best map, handoff counts, hold-timing windows, aggressive-vs-passive setup depth and ranked setup zones.
- **Insight cards** — every tendency states the evidence (`25 of 101 attack rounds — 25%, 95% CI 17%–34%`), a plain-language “So what”, and how Cloud9 punishes it. The grey band on each bar is the Wilson interval.
- **Cloud9 self-scout** — the same engine run on Cloud9 and Cloud9 GC, surfacing the habits opponents can read and how to fix them.
- **Grounded AI analyst** — ask questions in plain English. It retrieves aggregates first, resolves the team, map and player from the question, and answers with evidence citations. No key required; an optional OpenAI key only rewrites the grounded draft.
- **Coach Mode** — a three-step guided flow for coaches with no analytics background: pick the matchup → read three tendencies → get a prioritised counter blueprint you can copy.

**2. Synthetic sandbox (`/war-room`) — labelled sandbox**
- Three deterministic 24-round scrims on original maps (Citadel, Harborline, Foundry) with a React-Konva 60 FPS map, zoom/pan, timeline playback, execute-sequence choreography, first-duel sightlines, rotation-velocity profiling and an interactive **What-If counter-strat** tool that scores user-placed defensive utility live.
- Upload real GRID JSONL feeds (`.jsonl` or `.jsonl.zst`) to run the same analytics on your own match. No data is pre-downloaded or bundled.

Supporting pages: a printable **Coach Dossier** (`/dossier`) and the interactive **AI Workflow Story** (`/ai-workflow`) for the bonus prize.

## How we built it

- **Backend** — Python 3.12, FastAPI, DuckDB, pandas, NumPy, Pydantic v2. A spatial analytics engine (`services/engine`) with 13 DataGrip-compatible SQL views, deterministic telemetry generation for the sandbox, a GRID ingestion adapter, a What-If counter-strat evaluator and a grounded analyst with deterministic fallback.
- **Real-data layer** — a reproducible ETL (`python -m app.etl_grid`) that scans the official corpus for round denominators and assembles the committed aggregate-only bundle (`data/real/grid_scouting.json`). No raw licensed feeds, player IDs or match IDs are redistributed.
- **Frontend** — Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, React-Konva, custom SVG floorplans and Wilson-interval evidence bars. The app ships a complete offline snapshot so judges can explore without starting the backend.
- **JetBrains tooling** — WebStorm for the frontend, PyCharm for the engine, DataGrip for the DuckDB views (`data/warehouse/stratusgrid.duckdb`), Junie guidelines (`.junie/guidelines.md`) and JetBrains Air task briefs (`.air/tasks/`). Junie CLI 26.12.2 executed two real tasks on the repo — a utility-merge regression test (Junie Lite) and an operator holder-aggregation test routed through the **JetBrains Air CLI** with the hackathon AI Ultimate licence (suite now 56 passing) — plus a read-only acceptance review of the Air brief; transcripts, diffs and the Air login receipt are in `docs/jetbrains/junie-session/`. Run configurations, SQL dialect mappings and the DataGrip data source are committed in `.idea/`.
- **Verification** — 56 pytest tests, strict TypeScript, a production build, 7 Playwright browser tests and GitHub Actions CI.

## Challenges we ran into

- **GRID coordinates are not portable across maps.** Raw positions have different origins and scales. We normalised them into comparable 12×12 zone bins with original schematic callouts, and kept the two blueprint features (placement and sniper profiling) at that zone level so percentages are honest.
- **Cast position is not landing position.** GRID tells you where a player stood when they pressed the ability. Landings are modelled from the ability supplement, so we exposed them as a separate layer and labelled them as inferred everywhere.
- **Denominators matter more than averages.** “Trapwire 25 times” is meaningless without “out of 101 attack rounds”. We built a separate round-denominator scan over the corpus and a Wilson interval for every share, and the UI degrades to raw `n` rather than inventing a percentage.
- **Licensing vs. usability.** We could not commit raw GRID feeds. Aggregating to counts and cells kept the repo compliant while still powering a full offline demo.
- **Making it usable for a non-analyst.** The Analyst Room is dense by design; Coach Mode reduces it to three steps and plain language without hiding the evidence.

## Accomplishments we are proud of

- A **working real-data scouting room** where every claim carries its sample size and confidence interval.
- The **What-If counter-strat evaluator** in the sandbox: place a smoke and a counter-flash on the map and watch the disruption score recompute against the opponent's historical executes and sightlines.
- **Three original vector floorplans** and a fully data-driven map renderer with zero third-party game art.
- A **grounded analyst** that cites the exact evidence and works with or without an LLM key.
- A **print-ready dossier** and an **AI workflow story** that shows the retrieval-before-generation pipeline step by step.

## What we learned

- Coaches trust a number with a denominator and an interval far more than a heatmap alone.
- Retrieval-before-generation is not just an AI safety idea; it is what makes an analyst answer defensible in a team meeting.
- Separating observed data from modelled data (cast origins vs. landings) is a product feature, not a footnote.
- A labelled sandbox is valuable for what-if modelling, but it must never be mistaken for real data — the provenance badge and route naming do that job.

## What's next

- Live GRID feed ingestion for in-series updates.
- Pixel-level placement once a calibrated minimap transform is available.
- Multi-match trend lines and patch-aware filtering.
- Role-aware auto-tagging from the ability supplement.
- Exportable counter-strat playbook for the whole coaching staff.

## Built with

`python` · `fastapi` · `duckdb` · `pandas` · `numpy` · `pydantic` · `next.js` · `react` · `typescript` · `tailwindcss` · `react-konva` · `konva` · `playwright` · `pytest` · `docker` · `github-actions` · `webstorm` · `pycharm` · `datagrip` · `junie` · `jetbrains-air` · `grid`

---

## Bonus track — Best AI-Powered Workflow Story (short answer)

**What was the workflow?** StratusGrid was built as an evidence-first agent workflow. `.junie/guidelines.md` encodes IP rules, coordinate contracts, analytics thresholds and verification gates; `.air/tasks/*.md` holds self-contained task briefs; JetBrains Air task briefs are executed by the Junie CLI (free Junie Lite tier) across the Next.js app and the Python engine; DataGrip verifies the DuckDB views; and every change is gated by pytest, strict TypeScript, a production build and Playwright.

**What did AI do that a human couldn't easily do?** It turned the official GRID corpus into coach-readable evidence: scanning 857 compressed feeds for round denominators, clustering placement cells into tendencies, and drafting cited briefs that only ever restate retrieved aggregates.

**How is it verifiable?** The full story, receipts and guardrails are in [`AI_SHOWCASE.md`](../AI_SHOWCASE.md), with the interactive pipeline at `/ai-workflow`, the rules in `.junie/guidelines.md`, the task briefs in `.air/tasks/`, and the CI workflow in `.github/workflows/ci.yml`.
