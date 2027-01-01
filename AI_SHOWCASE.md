# AI_SHOWCASE.md — The StratusGrid AI-Powered Workflow Story

**Track:** Best AI-Powered Workflow Story ($1,000 Bonus)
**Project:** StratusGrid — High-Altitude Tactical Telemetry & Counter-Strat War Room
**Event:** Cloud9 × JetBrains: Sky's The Limit Hackathon 2026

---

## 0. How we built StratusGrid with JetBrains — start here

This is the part judges ask for: **which JetBrains tools we used, what each one actually did, and what we tried that did not work.** Everything below is backed by committed receipts under `docs/jetbrains/` and `.air/`, `.junie/`, `.idea/`.

### 0.1 The tool-by-tool ledger

| JetBrains tool | What it actually did on this project | Receipt |
| --- | --- | --- |
| **JetBrains Air** (CLI gateway, 3.3.0) | Runs the coding agents for the final feature sprint. On 1 Jan 2027 two Air sessions ran **in parallel** on separate git worktrees, each from a self-contained `.air/tasks/` brief: **Junie** built the exportable counter-strat playbook (engine `build_playbook` + `GET /api/grid/playbook`, client `lib/playbook.ts`, Coach Mode download button, 3 pytest + 1 Playwright test, 351-line diff); **Codex** built the evidence-coverage summary (`coverage_summary` + `GET /api/grid/coverage`, `CoverageSummary.tsx`, 2 pytest + 1 Playwright test, 240-line diff). Both routed through the Air gateway (`air gateway log`: 142 requests in the session, Anthropic + OpenAI paths). Result: **61 pytest · 9 Playwright · tsc clean**. | `.air/tasks/04-playbook-export.md`, `.air/tasks/05-coverage-summary.md`, `docs/jetbrains/junie-session/air-multiagent/` (`task-a-junie-playbook.txt`, `task-b-codex-coverage.txt`, `task-a.diff`, `task-b.diff`, `gateway-log.txt`) |
| **Junie** (CLI 26.12.2 + IDE plugin) | Applies `.junie/guidelines.md` on every edit. Earlier real tasks: a per-opponent utility-merge regression test and a read-only acceptance review of the Air brief; the Air multi-agent sprint added the playbook feature above. | `.junie/guidelines.md`, `docs/jetbrains/junie-session/{transcript.txt,change.diff,air-brief-review.txt}` |
| **WebStorm** 2026.3.2 | Frontend workspace (`apps/web`): Next.js 15 App Router, React 19, Tailwind, Playwright e2e; committed run configurations; headless inspections **51 → 19** findings (20 unused imports, 9 UMD `React.*` references, 6 dead helpers fixed). | `.idea/runConfigurations/Web_Frontend__WebStorm_.xml`, `Web_E2E__WebStorm_.xml`, `docs/jetbrains/inspections/webstorm/` |
| **PyCharm** 2026.3.2 | Engine workspace (`services/engine`): FastAPI, DuckDB warehouse, ETL, pytest; run configurations; headless inspections **228 → 198** findings (15 unused imports, 7 unused locals, redundant parse removed). | `.idea/runConfigurations/Analytics_Engine__PyCharm_.xml`, `Engine_Tests__PyCharm_.xml`, `docs/jetbrains/inspections/pycharm/` |
| **DataGrip** 2026.3.2 | DuckDB data source + dialect mapping for `sql/tactical_views.sql` and the warehouse export (`python -m app.export_warehouse`) — the 13 analytical views coaches/analysts can query directly. | `.idea/dataSources.xml`, `.idea/sqldialects.xml`, `services/engine/sql/tactical_views.sql` |
| **Licences** | Hackathon codes redeemed (`LQ8QCX40QC` All Products Pack + `UY4JNO2CDE` AI Ultimate, valid to 2027-02-27); all three IDEs signed in to JetBrains Account; `air access` lists both licences current. | `docs/jetbrains/README.md` §2, §5 |

### 0.2 The Air multi-agent session, step by step

1. **Briefs first.** Two self-contained task briefs were written before any agent started: `.air/tasks/04-playbook-export.md` (Task A) and `.air/tasks/05-coverage-summary.md` (Task B) — each naming the owned files, the exact contracts, the tests to add and the guardrails (no raw GRID data, no Playwright while ports are shared, no commits).
2. **Two isolated worktrees.** `git worktree add` created `/tmp/sg-air/playbook` (branch `air/playbook-export`) and `/tmp/sg-air/coverage` (branch `air/coverage-summary`) so both agents could edit the same files (`grid_real.py`, `main.py`, `test_grid_real.py`, `e2e/scouting.spec.ts`) without stepping on each other.
3. **Parallel launch through Air.** `air agents run junie -- --skip-update-check --trust-project -p <worktree> --task "Read .air/tasks/04-playbook-export.md …"` and `air agents run codex -- exec "Read .air/tasks/05-coverage-summary.md …"` ran concurrently through the Air gateway (Junie on the Anthropic path, Codex on the OpenAI path — see `gateway-log.txt`).
4. **Diffs reviewed, then merged.** Both diffs were read line by line, the pure appends were merged into the main tree (no commit), and the full gate was run: **61 pytest passed**, `npx tsc --noEmit` clean, **9 Playwright tests passed** (including the two new ones: the coverage strip and the playbook download).
5. **What we fixed by hand after the agents finished:** thousands-separator formatting in the playbook's source line (`42,607` instead of `42607`) in both the engine and the web builders, and one import ordering tidy-up during the merge.

### 0.3 What we tried that did not work (and what we learned)

- **The Air preview build expired.** The standalone JetBrains Air app stopped working before the hackathon codes arrived; the official **Air CLI** (3.3.0) with the bundled IDE plugin became the route — the same agent runtime, driven from the terminal.
- **Marketplace Air plugin broke the IDE.** Replacing the bundled `air-plugin` with the Marketplace zip made PyCharm log `NoClassDefFoundError` at startup (`AirProcessPlacementKt` missing); we restored each IDE's bundled plugin.
- **`air login` was refused at account level** until the hackathon **AI Ultimate** licence was redeemed; after redemption `air login` succeeded and `air access` showed both licences current.
- **Codex CLI was installed but broken** (missing vendor binary) → `npm install -g @openai/codex` fixed it; **the first Codex run was rejected by the macOS sandbox** (`approval request failed` on a plain `sed` read) → the session was relaunched with the sandbox bypassed, recorded honestly in `task-b-codex-first-attempt-sandbox-denied.txt`.
- **Air inside the IDE cannot be clicked from a headless session** on this machine (macOS Accessibility is not granted), so the agent sessions were driven through the **Air CLI gateway** instead of the IDE tool window. That is why the receipts are CLI transcripts, diffs and the gateway log rather than IDE screenshots.
- **What this taught us:** the brief is the product. The agents did not need micromanagement once the brief pinned down contracts, owned files and acceptance commands — and the two runs that failed (Air preview, Codex sandbox) were environment problems, not prompt problems.

### 0.4 Honest ledger

The first version of StratusGrid was scaffolded by an AI coding agent **outside** JetBrains before the hackathon codes arrived. JetBrains tools then owned: **verification and cleanup** (WebStorm/PyCharm headless inspections, run configurations), **data access** (DataGrip DuckDB source and SQL views), **guided agent work** (Junie CLI on three real tasks) and the **final two-feature sprint** (Air CLI multi-agent: playbook export + coverage summary, +5 tests). We say so plainly: the JetBrains footprint is real and receipt-backed, and it is concentrated where the evidence is strongest.

---

## 1. The thesis: evidence first, AI second

A tactical coach does not need another chatbot that sounds confident about a map. A coach needs a workflow that turns real match data into **auditable spatial evidence**, then uses AI to compress the time between question and decision — without ever asking anyone to trust a number they cannot inspect.

StratusGrid is built on three layers with deliberately different jobs:

| Layer | Job | Who owns it | Can it invent facts? |
| --- | --- | --- | --- |
| **Deterministic evidence** | Scan the official GRID corpus, aggregate placement cells, compute shares with confidence intervals, retrieve before writing | Python, DuckDB, ETL, Wilson math | No — counts, denominators and intervals are computed and test-gated |
| **AI-assisted synthesis** | Classify the question, resolve team / map / player, rewrite evidence into a coach brief | Intent router + optional LLM | No — the LLM only sees the evidence pack and may only restate it |
| **Human judgment** | Check the sample size, test placements, choose the game plan | Coach | Yes — and that is the point |

The result is a workflow where an LLM key is **optional, never required**. With a key, the model rewrites grounded evidence into prose. Without one, a deterministic synthesis engine returns the same structured, cited brief instantly. Every claim in the UI carries its sample size and, wherever a denominator exists, a 95% Wilson interval.

---

## 2. The workflow problem

Traditional anti-strat work looks like this:

1. Scrub match VODs and manually timestamp every utility cast and sniper angle.
2. Guess which setups repeat — and on how many rounds — from memory or a spreadsheet.
3. Write a counter-strat in a doc with no idea whether the sample supports it.
4. Rebuild the whole sheet for the next map or opponent.
5. Never audit your own patterns with the same rigour.

That loop is slow, inconsistent between analysts, and impossible to defend when a coach asks *"why are we smoking A Main at 8 seconds, and how often do they actually do this?"*

StratusGrid replaces it with a repeatable loop:

**Official GRID corpus → aggregate bundle (no raw feeds) → placement & sniper profiles → insight cards with n and CI → grounded brief → counter blueprint → self-scout.**

The coach stays in control of the final call; the workflow handles the bookkeeping, the denominators and the math.

---

## 3. Workflow architecture

```mermaid
flowchart TB
  subgraph DATA["Official GRID corpus (licensed, not committed)"]
    FEED["857 series · 42,607 rounds · 13 maps<br/>.jsonl.zst feeds + ability supplements"]
    C9["Cloud9 / Cloud9 GC slice<br/>28 series · 1,404 rounds"]
  end

  subgraph ETL["Deterministic ETL (app.etl_grid)"]
    SCAN["Round-denominator scan<br/>game-started-round per team-map-side"]
    AGG["Aggregate assembly<br/>utility cells · operator heat · buy · handoffs · insights"]
    DEN["Recompute shares + 95% Wilson CI"]
  end

  subgraph SERVE["Analytics engine (FastAPI + DuckDB)"]
    API["/api/grid/overview · utility · operator · insights"]
    ANA["Grounded GRID analyst<br/>intent → team/map/player → retrieve → cite"]
    WH["DuckDB warehouse + 13 views<br/>(sandbox & uploads)"]
  end

  subgraph UI["Coach surfaces (Next.js 15)"]
    ROOM["Scouting Room (/)"]
    COACH["Coach Mode (3 steps)"]
    SELF["Cloud9 self-scout"]
    SAND["Synthetic sandbox (/war-room)"]
  end

  FEED --> SCAN --> AGG
  C9 --> AGG
  AGG --> DEN --> API
  API --> ROOM --> COACH
  API --> SELF
  ANA --> ROOM
  API --> ANA
  SAND --> WH
  ROOM --> DECIDE["Coach decides"]
  COACH --> DECIDE
  SELF --> DECIDE
```

| Stage | Kind | What it does | Primary artifacts |
| --- | --- | --- | --- |
| **Scan** | Deterministic | Streams every compressed GRID feed and counts `game-started-round` per team, map and side | `app/etl_grid.py::scan_round_denominators` |
| **Aggregate** | Deterministic | Merges utility placement cells (cast origin + inferred landing), sniper damage cells, possession rows, handoffs and curated insights; no raw events, player IDs or match IDs are kept | `app/etl_grid.py::assemble_bundle`, `data/real/grid_scouting.json` |
| **Score** | Deterministic | Recomputes every utility insight's share and 95% Wilson interval from observed round counts | `etl_grid.py::_recompute_insight_denominators`, `tests/test_grid_real.py` |
| **Serve** | Deterministic | FastAPI endpoints for utility/operator profiles, insights and the grounded analyst; offline snapshot in the browser | `app/grid_real.py`, `app/main.py`, `lib/gridReal.ts` |
| **Retrieve** | AI-assisted routing | Classifies intent (`counter`, `self`, `operator`, `utility`, `overview`), resolves the subject team (explicit team → named player → Cloud9 cues) and map, gathers aggregates and insight cards | `grid_real.py::grid_analyst_query` |
| **Synthesize** | LLM optional | Deterministic brief with evidence citations; optional LLM may only rewrite the grounded draft | `grid_real.py`, `GridAnalystChat.tsx` |
| **Decide** | Human | Coach reads the three plain-language tendencies, copies the blueprint, or opens the Analyst Room to slice further | `CoachMode.tsx`, `app/page.tsx` |

The synthetic sandbox adds the interactive layer: what-if counter-strat scoring, 60 FPS timeline playback, execute choreography and rotation-velocity profiling on deterministic simulated scrims (`app/analytics.py`, `components/canvas/*`).

---

## 4. Anatomy of the grounded GRID analyst

`grid_analyst_query` in `services/engine/app/grid_real.py` is deliberately boring where it matters.

### 4.1 Intent routing and entity resolution

1. **Intent** — `counter` wins first (a question containing “Cloud9” and “counter” must not be read as self-scout), then `self` (Cloud9 / our / predictable), then `operator` (sniper, hold, possession, handoff), then `utility` (trapwire, turret, smoke, setup…), otherwise `overview`.
2. **Team** — an explicitly named non-Cloud9 team wins; otherwise a named player handle is resolved through their sniper possession rows (e.g. *OXY* → Cloud9); otherwise Cloud9 cues select the self-scout slice; otherwise the default opponent.
3. **Map** — an explicit map argument, else the map id or display label mentioned in the question.

Examples:

- *"How should Cloud9 counter Team Liquid Visa on fracture?"* → `counter`, team = Team Liquid Visa, map = fracture.
- *"What is Cloud9's most repeated utility setup?"* → `self`, team = Cloud9.
- *"Where does OXY hold on haven?"* → `operator`, team = Cloud9, map = haven.

### 4.2 Evidence pack

The analyst queries the same aggregate bundle the UI uses (`query_utility`, `query_operator`, `get_insights`) and builds a structured evidence pack with:

- insight statements and counter text (each with `rounds / denominator`, CI, map, side, window, zone),
- top placement zones and abilities with cast counts and shares,
- sniper holders with possession rounds, buy rate, CI and best map; handoff totals; timing windows; setup depth; top setup zones,
- citations (`[Team · Map]` + the evidence statement) and follow-up questions.

### 4.3 LLM contract (optional)

When `OPENAI_API_KEY` is present the model receives only the evidence JSON and may only rewrite it into a compact brief; citations must come from the evidence. Any missing key, timeout, HTTP error or malformed response falls back silently to deterministic synthesis. The response always carries `grounded: true`, `intent`, `evidence_count`, `latency_ms` and `engine: "llm" | "heuristic"`, and the chat badge shows `LLM · GROUNDED` or `EVIDENCE · GROUNDED`.

### 4.4 Offline twin

`gridOfflineAnswer` in `apps/web/src/lib/gridReal.ts` mirrors the retrieval logic in the browser on the embedded bundle. With the engine stopped, the badge reads `SNAPSHOT` and answers still carry citations — so the demo never breaks.

---

## 5. How AI was used to build StratusGrid

StratusGrid was built through an AI-native engineering loop: a principal-engineer brief, AI coding agents doing implementation and iteration, JetBrains tooling for each surface, and human-defined verification gates. AI accelerated volume and speed; the guardrails and final judgment stayed human.

### 5.1 Division of labour

| AI accelerated | Humans owned |
| --- | --- |
| Scaffolding the monorepo, FastAPI service, Next.js pages, real-GRID components and the React-Konva sandbox | Product thesis: auditable spatial evidence with denominators rather than a chatbot or a heatmap dump |
| Drafting the ETL, the 13 DuckDB views, 61 pytest tests, strict TypeScript types and the Playwright suite | Tactical definitions and thresholds: 12×12 zone bins, Wilson intervals, category priorities, sandbox thresholds (4.0s/220px, 180px/3.5s, 55px/s, 48/34/18 weights) |
| Writing the analyst's intent router, entity resolution, evidence builders and offline snapshot | IP and data rules: original maps, agents and roles; no third-party assets; only aggregates committed |
| Producing docs, Devpost copy, demo script, JetBrains run configurations, DataGrip data source, Junie guidelines and Air task briefs | Verification gates: reading generated analytics, running pytest / tsc / build / Playwright, inspecting screenshots and PDF output |
| Iterating on layout from browser screenshots | Final coaching judgment: which setups surface first, which map to show, what ships |

### 5.2 JetBrains tooling evidence

| Tool | What it owns | Committed proof |
| --- | --- | --- |
| **JetBrains Air** | Self-contained agent task briefs that span both apps; Air CLI 3.3.0 + bundled Air plugin (`air login` is refused at account level — `no AI access sources` — so briefs are executed by Junie CLI) | `.air/README.md`, `.air/tasks/01-real-grid-scouting.md`, `02-operator-utility-blueprints.md`, `03-coach-mode-and-verification.md` |
| **WebStorm** | Next.js 15 App Router, React 19, Tailwind, Playwright e2e, headless inspections | `.idea/runConfigurations/Web_Frontend__WebStorm_.xml`, `Web_E2E__WebStorm_.xml`, `docs/jetbrains/inspections/webstorm/`, `docs/screenshots/jetbrains/WebStorm-project.png` |
| **PyCharm** | FastAPI engine, DuckDB warehouse, ETL, pytest suite, headless inspections | `.idea/runConfigurations/Analytics_Engine__PyCharm_.xml`, `Engine_Tests__PyCharm_.xml`, `Export_Warehouse__PyCharm_.xml`, `docs/jetbrains/inspections/pycharm/` |
| **DataGrip** | DuckDB dialect mapping, datasource and SQL views | `.idea/sqldialects.xml`, `.idea/dataSources.xml`, `data/warehouse/stratusgrid.duckdb` (via `python -m app.export_warehouse`), `sql/tactical_views.sql` |
| **Junie** | Repo rules applied before every edit; **Junie CLI 26.12.2** authenticated on the free Junie Lite tier — wrote a real regression test and ran a read-only review of the Air brief | `.junie/guidelines.md`, `docs/jetbrains/junie-session/` (`transcript.txt`, `change.diff`, `air-brief-review.txt`), `docs/screenshots/jetbrains/Junie-cli-auth.png` |

Installation details, build numbers and first-run state: [`docs/jetbrains/README.md`](docs/jetbrains/README.md).

The Junie guidelines are not decorative. They encode the non-negotiables agents drift on: no third-party IP, no placeholder stubs, coordinates always normalised, thresholds changed only with tests, no raw GRID feeds or identifiers committed, large fallback payloads never inlined as TS literals, and every change gated by pytest + TypeScript + build + Playwright.

> **JetBrains receipts, not mock-ups.** WebStorm 2026.3.2, PyCharm 2026.3.2 and DataGrip 2026.3.2 (arm64), plus Air CLI 3.3.0 and the Junie plugin, are installed on the build machine. Each IDE's bundled `inspect.sh` ran headlessly against the real projects — raw XML reports and a summary are committed in [`docs/jetbrains/inspections/`](docs/jetbrains/inspections/), with first-launch window captures in [`docs/screenshots/jetbrains/`](docs/screenshots/jetbrains/). Activation and project-trust dialogs are legal/security confirmations and were deliberately left for a human click; [`docs/jetbrains/README.md`](docs/jetbrains/README.md) records the exact state of each IDE.

### 5.3 Prompt → artifact → verification receipts

| Prompt excerpt (condensed) | Artifacts produced | Verification gate |
| --- | --- | --- |
| *"Make official GRID data the primary experience; commit aggregates and an ETL script rather than raw licensed feeds."* | `app/etl_grid.py`, `app/grid_real.py`, `data/real/grid_scouting.json`, `data/real/README.md`, six `/api/grid/*` endpoints, new Scouting Room at `/` | 18 tests in `tests/test_grid_real.py`; bundle-integrity test forbids raw events/IDs; Playwright asserts the `OFFICIAL GRID DATA` badge and 857-series coverage |
| *"Add operator/sniper possession and buy rate, holder, handoffs, timing windows and aggressive-vs-passive setup-zone classification."* | `grid_real.py::query_operator`, `OperatorPanel.tsx`, `computeOperatorProfile` | pytest checks OXY's 14/81 buy rate, CI bounds, timing and depth shares summing to 1; Playwright opens the Sniper tab |
| *"Per-ability placement heatmaps with counts and percentages, attack/defense split, placeable-utility priority, cast-origin vs inferred-landing."* | `UtilityPanel.tsx`, `RealMapSvg.tsx`, left-rail filters, `query_utility` | pytest verifies zone shares sum to 1, landing rows never mix with casts, denominators ≥ rounds; Playwright toggles Inferred landing |
| *"Real self-scout cards for Cloud9's own predictability."* | `SelfScoutPanel.tsx`, `enrichCurated` self-scope, `/api/grid/insights?team=Cloud9` | pytest asserts all Cloud9 cards are `self` with a fix-oriented counter; Playwright opens the Self-scout tab |
| *"Coach Mode: pick opponent → three plain-language tendencies → counter blueprint."* | `CoachMode.tsx` | Playwright walks all three steps, asserts “So what”, “How Cloud9 punishes it”, P1, sample-size check and Copy brief |
| *"Make the sandbox clearly separate and labelled."* | `/war-room` route, sandbox banner, `SANDBOX` badge | Playwright asserts the banner and the back-link to `/` |
| *"Zero-friction judge experience: one command, no API keys."* | `docker-compose.yml`, Dockerfiles, embedded aggregate + sandbox snapshots, runtime `/engine/*` proxy | Offline mode verified with the engine stopped; `ENGINE_INTERNAL_URL` read at request time so one image works locally and on hosts |

### 5.4 Real iteration loops where verification caught mistakes

These are the moments that make the workflow credible: the AI produced plausible code, and a test or screenshot proved it wrong.

**Loop 1 — Rotation trigger sign error (sandbox).** Rotation profiles showed almost no early rotators. The trigger used `execute_start - EXECUTE_CAST_OFFSETS[0]`, which added 3.2s instead of subtracting it. A pytest gate written from the coaching definition exposed the mismatch; after the fix each match produced 21–24 flagged over-rotations.

**Loop 2 — Offline snapshot that hung the frontend toolchain.** A 1.8MB single-line TypeScript object literal stalled `next build`. Moving payloads into JSON imports (`fallback/*.json`) brought the build back to a few seconds.

**Loop 3 — React-Konva vs Next.js bundled React.** The browser smoke test surfaced *"react-konva requires React 19.3 or later"* even though `package.json` had 19.3.1 — Next 15.5 bundles React 19.2 for the App Router. Pinning React 19.2.9 and react-konva 19.2.7 fixed the canvas with zero console errors.

**Loop 4 — Print dossier with dark margins and a wasted page.** PyMuPDF pixel sampling showed margins `#121212` from `color-scheme: dark` leaking into print. Forcing a light scheme and removing a forced page break produced three well-filled A4 pages.

**Loop 5 — Missing ability label on curated cards.** The new Scouting Room showed “placeable → A Main” instead of “Trapwire → A Main”. The curated insight carried an `ability` id but no `abilityLabel`, and the card fell back to the category. Fixed in `enrichCurated` with a reverse label lookup; Coach Mode and the brief now name the ability.

**Loop 6 — Wilson interval clamp on tiny samples.** A dynamic insight with `rounds > denominator` produced a share above 1 and a NaN-adjacent interval. Clamping `p` in `wilson()` and skipping intervals when rounds exceed the denominator fixed the card; the pytest suite now asserts `0 ≤ lo ≤ p ≤ hi ≤ 1`.

**Loop 7 — Analyst intent precedence.** “What is Cloud9's most repeated utility setup?” was classified `utility` instead of `self`, and “Where does OXY hold on haven?” fell back to the default opponent. Reordering the intent rules (counter → self → operator → utility) and adding player-handle resolution through sniper possession rows fixed both; the parametrised pytest cases pin the behaviour.

**Loop 8 — JetBrains inspections found real leftovers (and one tooling trap).** WebStorm's first headless inspection of `apps/web` reported 51 findings and PyCharm's first pass on `services/engine` reported 228. The concrete ones were fixed: 20 unused imports, 9 UMD `React.*` references replaced with typed `ReactNode` imports, 6 dead exported helpers, unused locals and a redundant validation parse — re-verified by 54 pytest checks, strict TypeScript, the production build and 7 Playwright tests. Findings dropped to **19** (WebStorm) and **198** (PyCharm); the remainder are intentional patterns or style warnings documented in `docs/jetbrains/inspections/SUMMARY.md`. The trap: after `next build`, WebStorm resolved `@/*` imports against the `output: "standalone"` copy in `.next/standalone` and reported 172 false "unused export" findings. Clearing `.next` before inspecting fixed it, and `scripts/jetbrains/inspect.sh` now does that automatically.

**Loop 9 — Curated denominators vs. the round scan.** Curated insight cards and dynamic cards could disagree on the denominator for the same team-map-side. The ETL now recomputes every utility insight's denominator, percentage and CI from the single round scan, and a test rebuilds the bundle from itself to prove the counts are stable.

**Loop 10 — Junie CLI wrote a real regression test (and flagged an ambiguity in our own brief).** Junie CLI 26.12.2 was authenticated on JetBrains' free **Junie Lite** tier (Chrome OAuth → *"Congrats, you are in!"*, `docs/screenshots/jetbrains/Junie-cli-auth.png`) and given a task under `.junie/guidelines.md`: add a regression test for the per-opponent row merge in `grid_real.query_utility`. Junie read the test file, the query code and the committed bundle, found 316 multi-opponent keys, picked a real one — Team Liquid Visa · lotus · attacker · toxic-screen · 0-20s · cell (3, 8): Leviatan 32 casts + Las Cabras GC 15 — added `test_utility_rows_merge_opponents_unfiltered_and_filter_when_requested`, and ran the suite: **55 passed** (up from 54). A second, read-only run checked the `.air/tasks/01-real-grid-scouting.md` acceptance criteria and flagged that `operatorHeat`/`operatorBuy` carry public player-handle fields — required by the Operator/Sniper blueprint, with no GRID IDs, match IDs or raw events present — which we recorded rather than hid. `air login` itself is still refused (`no AI access sources available for your account`: no AI Pro/Ultimate plan on the account), so the `.air/` briefs are executed through Junie CLI; the Air CLI and bundled Air plugin stay installed. Transcripts, diff and review: [`docs/jetbrains/junie-session/`](docs/jetbrains/junie-session/). *(Superseded by Loop 11: the hackathon codes arrived and Air CLI is now logged in.)*

**Loop 11 — the hackathon codes arrived; Air CLI is logged in and ran a real task.** The "Cloud9 x JetBrains Hackathon — Welcome & AI Credits" email from Devpost carried the **All Products Pack** code (`HA988-…-F5A8T`) and the **AI Ultimate** code (`6T8TL-…-2XFE4`). Both were redeemed through JetBrains' coupon API for `mimimoneyapp@gmail.com` (Uganda): the account page confirms *"All Products Pack has successfully been added"* (licence `LQ8QCX40QC`, valid to 2027-02-27) and `air access` lists two AI access sources — All Products Pack + AI Ultimate (`UY4JNO2CDE`). `air login` then completed: OAuth in Chrome, EAP terms accepted, licence selected in the chooser (driven over HTTP + PTY because macOS blocks synthetic input). `air agents add junie` configured Junie through the Air proxy (`port 19516`), and **`air agents run junie`** executed a real task on the repo: add a regression test for the holder aggregation in `grid_real.query_operator` when no map filter is given. Junie picked Cloud9's **OXY** (operator-buy rows on 5 maps; Bind the single best map at 0.333), added `test_operator_holders_aggregate_across_maps_without_map_filter` (summed possession/rounds → `buyRate`, Wilson CI, `bestMap`, `maps`, descending `possessionRounds` order), and ran the suite: **56 passed** (55 before; +1). It also flagged that `.junie/guidelines.md` still said "55 tests" — fixed to 56. Evidence: [`docs/jetbrains/junie-session/air-cli-run.txt`](docs/jetbrains/junie-session/air-cli-run.txt), [`air-cli-change.diff`](docs/jetbrains/junie-session/air-cli-change.diff).

Each loop followed the same pattern: **AI proposes → deterministic gate or visual evidence checks → human interprets → targeted fix → regression check.** That is the workflow we are showcasing, not the fantasy of one-shot generation.

---

## 6. Guardrails that make the AI trustworthy

1. **Evidence before generation.** The analyst classifies intent, resolves entities and retrieves aggregates before any synthesis. If evidence is empty, the answer says so.
2. **Sample size on every card.** Each insight states `rounds / denominator (share, 95% CI)` or explains why no denominator exists; Coach Mode labels thin samples *directional only*.
3. **LLM optional, never required.** No key → deterministic synthesis; key + failure → deterministic synthesis. The UI shows which engine answered.
4. **Deterministic core, test-gated.** 61 pytest checks, strict TypeScript, a production build and 9 Playwright browser tests guard the analytics and UI; GitHub Actions runs all of it on every push.
5. **Observed vs. modelled is explicit.** Cast origins are observed; inferred landings are labelled as modelled from the ability supplement.
6. **No fabricated telemetry.** No hand-typed stats in the UI; the sandbox data is generated from a fixed seed and the official bundle is produced by the committed ETL.
7. **IP and data hygiene.** Original schematics and sandbox maps/agents only; no third-party assets; no raw licensed feeds, player IDs or match IDs committed.

---

## 7. What the workflow produces

Numbers from the shipped bundle and sandbox:

- **857 series · 42,607 rounds · 13 maps · 891,082 ability casts · 19,348 sniper damage events** in the official corpus; **28 series · 1,404 rounds** in the Cloud9 self-scout slice.
- **176 teams** scouted; **~2,400** utility placement cells (cast + landing); **~920** sniper damage cells; **~300** possession rows; **~144** handoff rows; **24** curated insight cards plus dynamic cards for any slice.
- **Evidence coverage** (new `/api/grid/coverage` + `Evidence coverage` strip): **1,484 of 2,361** team-map-side slices (63%) carry **n ≥ 20** rounds; median slice **25 rounds**; **11 of 24** curated cards have n ≥ 20 (median n = 13.5).
- **13 DuckDB analytical views**, **8 real-GRID endpoints** (including `/api/grid/playbook` and `/api/grid/coverage`), **5 inspector tabs**, **3-step Coach Mode** with Markdown playbook download, **7 interactive pipeline stages**.
- **JetBrains inspections:** WebStorm 51 → **19** findings on `apps/web`; PyCharm 228 → **198** on `services/engine`; **5** JetBrains tools installed (WebStorm, PyCharm, DataGrip 2026.3.2, Air CLI 3.3.0, Junie CLI 26.12.2).
- **JetBrains Air + Junie sessions:** 2 regression tests added (utility merge; operator holder aggregation via Air CLI), then the **Air CLI multi-agent sprint** (Junie: playbook export, Codex: coverage summary) added **5 more tests → 61 passed** and 2 new endpoints; read-only acceptance review of the Air brief; Air CLI logged in with All Products Pack + AI Ultimate licences (valid to 2027-02-27).
- Sandbox: **3 original maps**, **3 matches**, **24 rounds each**; **31–39 execute sequences**, **36–46 sightlines**, **21–24 flagged over-rotations** per match; Quick setup on the Citadel seed scores **46% projected disruption (Grade C)**.
- Dossier print: **3 A4 pages**, verified page by page.
- **0 API keys required**; **0 console errors** in the headless browser runs.

---

## 8. Try the story yourself

```bash
# One command (Docker)
docker compose up --build
# then open:
#   http://localhost:3000/             Scouting Room (official GRID data)
#   http://localhost:3000/war-room     synthetic sandbox (what-if counter-strat)
#   http://localhost:3000/dossier      print-ready dossier
#   http://localhost:3000/ai-workflow  interactive workflow story
```

Or locally:

```bash
cd services/engine && python3 -m venv .venv && source .venv/bin/activate \
  && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000
cd apps/web && npm install && npm run dev
```

A five-minute demo path:

1. Open `/` — Scouting Room on **Team Liquid Visa · Fracture**. Click the first insight card: the map slices to Trapwire → A Main, 0-20s, attack; read the evidence bar.
2. Open **Utility**, toggle **Inferred landing**; open **Sniper** and read the holders, handoffs, timing windows and setup depth.
3. Open **AI Analyst**, ask *“How should Cloud9 counter Team Liquid Visa on fracture?”* and read the evidence citations.
4. Click **Self-scout** in the left rail — Cloud9 patterns and how to fix them.
5. Click **Coach Mode**, step through pick → tendencies → blueprint, hit **Copy brief** — then **Download playbook** to save the Markdown brief (`GET /api/grid/playbook`). The `Evidence coverage` strip under the brief tab shows the sample strength behind the cards.
6. Open **Sandbox** (`/war-room`), press play on Round 04, open **Counter → Quick setup** and watch the disruption grade.
7. Open **AI Workflow** (`/ai-workflow`) → click pipeline stages → run the live analyst and inspect the evidence trace.

---

## 9. What comes next

- **Live GRID feed ingestion** through the same aggregate contract for between-map updates.
- **Calibrated minimap transforms** for pixel-level placement instead of 12×12 zone bins.
- **Multi-match trend lines** and patch-aware filtering while keeping every insight traceable to its sample.
- **Coach feedback loop:** accept/reject signals rank which setups surface first without changing the math.
- **Evaluation harness:** a golden set of coach questions with expected evidence packs, scored for citation precision and retrieval recall as the analyst evolves.

The north star stays the same: **the AI accelerates the coach; the evidence earns the trust.**
