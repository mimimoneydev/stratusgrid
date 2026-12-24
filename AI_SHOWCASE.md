# AI_SHOWCASE.md — The StratusGrid AI-Powered Workflow Story

**Track:** Best AI-Powered Workflow Story ($1,000 Bonus)  
**Project:** StratusGrid — High-Altitude Tactical Telemetry & Counter-Strat Engine  
**Event:** Cloud9 × JetBrains: Sky's The Limit Hackathon 2026

---

## 1. The thesis: evidence first, AI second

A tactical coach does not need another chatbot that sounds confident about a map. A coach needs a workflow that turns raw telemetry into **auditable spatial evidence**, then uses AI to compress the time between question and decision — without ever asking anyone to trust a number they cannot inspect.

StratusGrid is built on three layers with deliberately different jobs:

| Layer | Job | Who owns it | Can it invent facts? |
| --- | --- | --- | --- |
| **Deterministic evidence** | Ingest, normalise, aggregate, compute spatial relationships | Python, DuckDB, NumPy | No — seeded telemetry, explicit math, tested thresholds |
| **AI-assisted synthesis** | Classify the question, retrieve evidence, rewrite into a coach brief | Intent router + optional LLM | No — the LLM only sees the evidence pack and must cite rounds |
| **Human judgment** | Test placements, check cited rounds, choose the game plan | Coach | Yes — and that is the point |

The result is a workflow where an LLM key is **optional, never required**. With a key, the model rewrites grounded evidence into prose. Without one, a deterministic synthesis engine returns the same structured, round-cited brief instantly. Every claim in the UI is clickable back to a round and timestamp.

---

## 2. The workflow problem

Traditional anti-strat work looks like this:

1. Scrub match VODs and manually timestamp every utility cast.
2. Guess which sequences repeat, often from memory or a spreadsheet.
3. Eyeball sniper angles and trade spacing without measuring them.
4. Write a counter-strat in a doc with no way to test it before scrims.
5. Rebuild the whole sheet for the next map.

That loop is slow, inconsistent between analysts, and hard to audit when a coach asks *"why are we smoking A Main at 31 seconds?"*

StratusGrid replaces it with a repeatable loop:

**Ingest JSONL → DuckDB evidence → spatial models → grounded brief → live What-If placement → printable dossier.**

The coach stays in control of the final call; the workflow handles the bookkeeping and the math.

---

## 3. Workflow architecture

```mermaid
flowchart TB
  subgraph EVIDENCE["Deterministic evidence layer"]
    ING["Ingest & affine normalise<br/>raw GRID JSONL → 0..1000 plane"]
    WH["DuckDB warehouse<br/>13 analytical SQL views"]
    SPATIAL["Spatial models<br/>4s/220px clusters · 180px/3.5s trades · 6s/55px/s rotation"]
    WHATIF["Counter-strat evaluator<br/>48% execute · 34% sightline · 18% round coverage"]
  end

  subgraph AI["AI-assisted layer"]
    ROUTE["Intent router<br/>9 tactical intents"]
    PACK["Evidence pack<br/>facts · rows · candidate rounds"]
    LLM["Optional LLM rewrite<br/>only rewrites the evidence pack"]
    DET["Deterministic synthesis<br/>same brief, zero keys"]
    CITE["Round citations + follow-ups<br/>clickable in the UI"]
  end

  subgraph HUMAN["Human layer"]
    COACH["Coach<br/>jump to cited rounds · test placements · print dossier · decide"]
  end

  ING --> WH --> SPATIAL --> WHATIF
  SPATIAL --> ROUTE
  WHATIF --> ROUTE
  ROUTE --> PACK --> LLM
  PACK --> DET
  LLM --> CITE
  DET --> CITE
  CITE --> COACH
  WHATIF --> COACH
```

Seven pipeline stages are visualised interactively on `/ai-workflow`:

| # | Stage | Kind | What it does | Primary artifacts |
| --- | --- | --- | --- | --- |
| 01 | **Ingest** | Deterministic | Generates three seeded 24-round scrims; parses uploaded GRID JSONL (flattened or raw envelopes); affine-normalises coordinates and tags elevation | `generator.py`, `ingest.py`, `data/samples/c9_scrim_citadel_grid.jsonl` |
| 02 | **Warehouse** | Deterministic | Registers rounds, casts, kills, plants, sequences, trajectories and rotation profiles in DuckDB; applies 13 SQL views | `analytics.py`, `sql/tactical_views.sql` |
| 03 | **Spatial** | Deterministic | Clusters execute utility, builds sightline vectors, computes trade spacing, measures rotation velocity | `analytics.py`, `maps.py`, `tests/test_analytics.py` |
| 04 | **What-If** | Deterministic + interactive | Evaluates user-placed smokes/flashes against execute paths and sniper sightlines; returns score, grade, attribution, recommendations | `analytics.py`, `CounterStratLayer.tsx`, `lib/counterStrat.ts` |
| 05 | **Retrieve** | AI-assisted routing | Classifies question into one of nine intents, queries matching DuckDB views, assembles evidence pack | `ai_analyst.py` |
| 06 | **Synthesize** | LLM optional | Rewrites evidence into a structured brief with `[Round N]` citations, or deterministic synthesis if no key/failure | `ai_analyst.py`, `AiCoachChat.tsx`, `MarkdownBrief.tsx` |
| 07 | **Decide** | Human | Coach clicks citations, scrubs timeline, tests placements, prints the dossier, makes the call | `app/page.tsx`, `app/dossier/page.tsx` |

---

## 4. Anatomy of the grounded analyst

`GroundedAnalyst` in `services/engine/app/ai_analyst.py` is deliberately boring where it matters.

### 4.1 Intent routing

A keyword-weighted classifier maps the question to one of nine intents:

`overview` · `utility` · `sightline` · `rotation` · `counter` · `economy` · `plant` · `player` · `site`

It also decides whether "our / Cloud9" means the focus team (self-scout) or the opponent (default). For example:

- *"How do their defenders rotate?"* → `rotation`, target = opponent.
- *"How is our economy?"* → `economy`, target = Cloud9.
- *"Build a counter-strat for their A execute"* → `counter`, target = opponent.

### 4.2 Evidence pack

Each intent runs real DuckDB queries through the same governed views the UI uses, then computes the specific facts it needs. Examples:

- **Utility / execute** — groups `sequences` by pattern, site and phase; returns callouts, cast counts, average window start, round lists.
- **Sightline** — reads `v_first_duels`, `v_first_duel_summary`, `v_sniper_kills`; computes first-duel split, sniper leaders, average distance, traded rate.
- **Rotation** — reads `v_rotation_profiles` and `v_rotation_events`; filters to the target team, ranks early rotators, pulls over-rotation events with trigger times and speeds.
- **Counter** — finds the most repeated opponent execute, picks the lane entry flash for a suggested smoke and the site-pop flash for the counter-flash, runs the real counter-strat evaluator, and reports the projected score and breakdown.
- **Economy / plant / player / site / overview** — each has its own SQL and computed facts, with round citations attached.

The evidence pack is a JSON object containing `facts`, `citations`, a deterministic `draft`, and the intent. This is the **only** thing an LLM ever sees.

### 4.3 LLM contract (optional)

When `OPENAI_API_KEY` is present, the system prompt is:

> *"You are StratusGrid's grounded tactical analyst for a professional 5v5 hero-shooter coach. Use ONLY the EVIDENCE JSON supplied by the user. Never invent rounds, players, weapons or numbers. Cite every factual claim with [Round N] using only rounds present in the evidence. Return a compact markdown brief: a bold headline, 3–5 bullets, and one bold Coaching action. Maximum 210 words. If evidence is thin, say so."*

The user message contains the question, intent, facts, citations and draft. The LLM is a **rewriter**, not a researcher.

Failure handling is silent and total: missing key, timeout (12s), HTTP error, malformed JSON or empty completion all fall back to deterministic synthesis. The response records `engine: "llm" | "heuristic"`, `grounded: true`, `intent`, `evidence_count`, `latency_ms`, and citations. The UI shows an `LLM · GROUNDED` or `EVIDENCE · GROUNDED` badge so nobody has to guess which path answered.

### 4.4 Citations as navigation

Citations are not decoration. Each has `round`, `label`, `detail`, `t` (round-clock seconds) and `kind`. In the AI tab, citation chips are buttons: clicking `[Round 19 · 24s]` jumps the war room to Round 19, seeks the timeline to 24.0s, selects the default sequence for that round and pauses playback. If the cited round is outside the active filter slice, the filter rail relaxes automatically so the round is visible.

---

## 5. How AI was used to build StratusGrid

StratusGrid was built through an AI-native engineering loop: a principal-engineer brief, AI coding agents doing implementation and iteration, JetBrains tools for each surface, and human-defined verification gates. AI accelerated volume and speed; the guardrails and final judgment stayed human.

### 5.1 Division of labour

| AI accelerated | Humans owned |
| --- | --- |
| Scaffolding the monorepo, FastAPI service, Next.js pages and 30+ React components from one architecture brief | Product thesis: auditable spatial evidence rather than a chatbot bolted onto a dashboard |
| Drafting the deterministic generator, 13 DuckDB views, pytest suite and TypeScript types alongside the UI | Tactical definitions and thresholds: 4.0s/220px clusters, 180px/3.5s trades, 6s/55px/s rotation gate, 48/34/18 disruption weights |
| Writing the analyst's intent router, nine evidence builders, citation plumbing and offline snapshot exporter | IP and data rules: original maps, agents, roles and weapon codenames; no third-party assets; no licensed feeds committed |
| Producing docs, JetBrains run configurations, Junie guidelines and Docker packaging | Verification gates: reading generated analytics, running pytest/build, browser click-throughs, inspecting screenshots and PDF output |
| Iterating on layout from browser screenshots | Final coaching judgment: which utility setups to keep, which site to pressure, what ships in the dossier |

### 5.2 JetBrains tooling evidence

| Tool | What it owned | Committed proof |
| --- | --- | --- |
| **WebStorm** | Next.js 15 App Router, React 19 + React-Konva canvas, Tailwind design system, strict TypeScript, browser smoke tests | `.idea/runConfigurations/Web_Frontend__WebStorm_.xml`, `apps/web/` |
| **PyCharm** | FastAPI engine, DuckDB warehouse, spatial analytics, grounded analyst, pytest suite | `.idea/runConfigurations/Analytics_Engine__PyCharm_.xml`, `services/engine/` |
| **DataGrip** | DuckDB dialect mapping and SQL view development/verification | `.idea/sqldialects.xml`, `services/engine/sql/tactical_views.sql` |
| **Junie** | Repo-level rules read by the coding agent before edits: IP compliance, coordinate contracts, thresholds, test gates, UI system | `.junie/guidelines.md` |

The Junie guidelines are not decorative. They encode the non-negotiables that AI agents tend to drift on: no third-party IP, no placeholder stubs, coordinates always 0..1000, thresholds changed only with tests, large fallback payloads never inlined as TS literals, and every change verified by pytest + TypeScript + production build.

### 5.3 Prompt → artifact → verification receipts

| Prompt excerpt (condensed) | Artifacts produced | Verification gate |
| --- | --- | --- |
| *"Build a 60 FPS React-Konva spatial engine with zoom, pan, five toggleable layers and a scrubbable round timeline."* | `TacticalMapCanvas.tsx`, `MapVectorLayer.tsx`, `HeatmapLayer.tsx`, `SightlineLayer.tsx`, `UtilityComboLayer.tsx`, `CounterStratLayer.tsx`, `PlayerLayer.tsx`, `TimelineScrubber.tsx` | Strict TypeScript; production build; headless browser playback (clock advanced 0:00.0 → 0:01.2 in 1.6s); layer toggle and tab click-through with zero console errors |
| *"Measure defender displacement speed in the 6s after first attacker utility/contact on the opposite site and flag early over-rotators."* | `analytics.py::compute_rotation()`, `v_rotation_events`, `v_rotation_profiles`, `test_rotation_profiles_flag_early_rotators_and_disciplined_anchors` | pytest asserts flagged events ≥55 px/s, anchors are on the opposite site, early rotators have ≥50% over-rotation rate, disciplined anchors stay under 10 px/s, snipers are classified as `Sniper Anchor` |
| *"Every answer must be backed by DuckDB aggregations with cited rounds; use an LLM only if a key exists, otherwise fall back deterministically."* | `ai_analyst.py::GroundedAnalyst`, nine intent builders, `test_analyst_intents_are_grounded_and_cited` (9 parametrised cases), `AiCoachChat.tsx`, `MarkdownBrief.tsx` | Tests run with no `OPENAI_API_KEY`; assert intent, engine `heuristic`, non-empty citations resolving to real rounds, evidence_count > 0, follow-ups; browser test confirms live engine response and citation chips |
| *"Generate realistic 24-round pro match telemetry with utility combos, sniper sightlines, trades and rotation leaks."* | `generator.py`, `maps.py`, `ingest.py`, `data/samples/c9_scrim_citadel_grid.jsonl` | Determinism test; 24 rounds and 13–11 score for all three maps; clustering connectivity test; sample JSONL re-ingest equivalence test; trade geometry test |
| *"Zero-friction judge experience: one command, no API keys, no external downloads."* | `docker-compose.yml`, both Dockerfiles, embedded fallback JSON snapshot, offline analyst answers, browser-side counter-strat preview | Offline mode verified in browser when the engine is stopped; fallback payload generated from the same engine code (`export_fallback.py`) |

### 5.4 Four real iteration loops where verification caught AI mistakes

These are the moments that make the workflow credible: the AI produced plausible code, and a test or screenshot proved it wrong.

**Loop 1 — Rotation trigger sign error.**
The first generated rotation profiles showed almost no early rotators. A human reading the output noticed the rotator only started moving after the execute began, not after the first utility. Root cause: `trigger_t = execute_start - EXECUTE_CAST_OFFSETS[0]` added 3.2s because the offset constant is negative; it should have been `execute_start + EXECUTE_CAST_OFFSETS[0]`. The pytest gate (`test_rotation_profiles_flag_early_rotators_and_disciplined_anchors`) had been written from the coaching definition, not from the implementation, so it exposed the mismatch. After the one-character fix, each match produced 21–24 flagged over-rotation events and clear `Early Rotator` vs `Disciplined Anchor` profiles.

**Loop 2 — Offline snapshot that hung the frontend toolchain.**
The first embedded fallback was a 1.8MB single-line TypeScript object literal. `next build` and `next dev` appeared to hang during compilation. Replacing the snapshot with a tiny stub compiled in 4 seconds, isolating the cause to the giant literal. Fix: move the payloads into `apps/web/src/lib/fallback/*.json` and keep `fallbackData.ts` as a tiny typed wrapper importing them. Build dropped back to ~4.2 seconds with all three matches embedded.

**Loop 3 — React-Konva version vs Next.js bundled React.**
The browser smoke test surfaced: *"react-konva requires React 19.3 or later within React 19."* Even though `package.json` had React 19.3.1 and react-konva 19.3.2, Next.js 15.5 bundles React `19.2.0-canary` for the App Router, so the runtime version check failed. Fix: pin React 19.2.9 and react-konva 19.2.7 (the matching 19.2 line). The browser test then loaded the canvas with zero console errors.

**Loop 4 — Print dossier with dark margins and a wasted page.**
The first headless print-to-PDF produced a mostly blank page 3 and dark page margins. Sampling pixels with PyMuPDF showed the margins were `#121212` — `color-scheme: dark` leaking into print. Fix: force `color-scheme: light` in `@media print`, set explicit white backgrounds, and remove a forced page break before the appendix. The final dossier prints as three well-filled A4 pages with white margins, verified page by page.

Each loop followed the same pattern: **AI proposes → deterministic gate or visual evidence checks → human interprets → targeted fix → regression check.** That is the workflow we are showcasing, not the fantasy of one-shot generation.

---

## 6. Guardrails that make the AI trustworthy

1. **Evidence before generation.** The analyst classifies intent and queries DuckDB before any synthesis. If evidence is empty, the answer says so.
2. **Round citations by construction.** Every answer carries citation chips tied to real rounds and timestamps; clicking one jumps the timeline. The LLM is instructed to use only rounds present in the evidence.
3. **LLM optional, never required.** No key → deterministic synthesis; key + failure → deterministic synthesis. The UI shows which engine answered.
4. **Deterministic core, test-gated.** Seeded telemetry, explicit thresholds and 36 pytest checks guard the analytics. TypeScript strict mode and the production build guard the UI.
5. **No fabricated telemetry.** The UI never contains hand-typed stats; every number comes from ingested events. The bundled sample is generated from the same seed as the engine startup data, and a test asserts re-ingestion equivalence.
6. **IP and data hygiene.** Original maps, agents and weapon codenames only; no third-party assets; no raw licensed feeds committed. Uploaded real GRID envelopes are mapped onto original template floorplans and flagged with warnings.

---

## 7. What the workflow produces

Real numbers from the seeded datasets shipped in the repo:

- **3 maps** (Citadel, Harborline, Foundry), **3 matches**, **24 rounds each**, final score **13–11** in every match.
- **~24,600 events per match** (73,836 total), normalised onto the 0..1000 tactical plane with elevation tags.
- **13 DuckDB analytical views**; **36 pytest checks**; **9 analyst intents**; **5 map layers**; **7 interactive pipeline stages**.
- **31–39 execute sequences**, **36–46 sightlines** and **21–24 flagged over-rotations** per match (Citadel seed: 37 / 36 / 22).
- Counter-strat Quick setup on the Citadel seed: **46% projected disruption (Grade C)** — 43% execute disruption, 44% sightline denial, 58% round coverage across 12 opponent attack rounds.
- Dossier print: **3 A4 pages**, verified page by page.
- **0 API keys required**; **0 console errors** in the headless browser smoke run.

---

## 8. Try the story yourself

```bash
# One command (Docker)
docker compose up --build
# then open:
#   http://localhost:3000/             war room
#   http://localhost:3000/dossier      print-ready dossier
#   http://localhost:3000/ai-workflow  interactive workflow story + live analyst
```

Or locally:

```bash
cd services/engine && python3 -m venv .venv && source .venv/bin/activate \
  && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000
cd apps/web && npm install && npm run dev
```

A five-minute demo path:

1. Open the war room; watch the map layers and play the Round 04 timeline.
2. Open **Counter**, hit **Quick setup**, see the score gauge and disrupted sequences; drag a utility or click the map to place another.
3. Open **AI**, ask *"Build a counter-strat for their main execute"* and click a citation chip to jump to the cited round and timestamp.
4. Open **Upload GRID JSONL** → **Load bundled scrim sample**; confirm the uploaded match appears as a new selectable match.
5. Open **Coach Dossier** → **Print / Save PDF**.
6. Open **AI Workflow** → click pipeline stages → run the live grounded analyst and inspect the evidence trace.

---

## 9. What comes next

- **Multi-match aggregation:** combine several uploaded maps into a series-level tendency report while keeping every insight traceable to a match and round.
- **Coach feedback loop:** let coaches accept or reject recommendations, then use that signal to rank which utility setups surface first (without changing the deterministic scoring math).
- **Richer spatial primitives:** occlusion-aware sightlines, wall-bounce utility paths and plant-position clustering on top of the existing 0..1000 geometry.
- **Streaming ingestion:** tail live GRID feeds through the same normaliser and warehouse for between-map updates.
- **Evaluation harness:** a golden set of coach questions with expected evidence packs, scored for citation precision and retrieval recall as the analyst evolves.

The north star stays the same: **the AI accelerates the coach; the evidence earns the trust.**
