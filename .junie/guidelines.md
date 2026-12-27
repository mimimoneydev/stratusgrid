# Junie project guidelines — StratusGrid

These guidelines are read by JetBrains Junie (and any AI coding agent) before changing the repository. They are deliberately strict: StratusGrid is a hackathon submission that must stay compliant, reproducible and judge-runnable at all times.

## 1. Product and IP boundaries

- The product is **StratusGrid**, a tactical 5v5 hero-shooter scouting suite. Never use third-party game trademarks, official map artwork, agent portraits, ability icons or licensed telemetry inside the repository, UI, docs or sample data.
- All maps (**Citadel**, **Harborline**, **Foundry**), agents (Cirrus, Halo, Sonar, Riptide, Bastion, Lattice, Ember, Rook), roles, weapon codenames and player handles are original to this project.
- Callouts such as `A-Site`, `A-Main`, `Mid`, `Heaven`, `Canal`, `Furnace` are generic architectural labels authored for our vector floorplans.
- Do not commit raw licensed GRID feeds or derived dumps. The only committed telemetry is:
  1. the deterministic sandbox sample produced by `python -m app.export_sample`, and
  2. the aggregate-only official bundle produced by `python -m app.etl_grid` (`data/real/grid_scouting.json`) — counts and zone bins only, never raw events, player IDs, match IDs or timestamps.

## 2. Repository layout and ownership

| Path | Owns | Primary IDE |
| --- | --- | --- |
| `apps/web/` | Next.js 15 App Router, React 19, Tailwind, React-Konva sandbox, real-GRID Scouting Room (`app/page.tsx`, `components/grid/*`), dossier, AI workflow page | WebStorm |
| `apps/web/e2e/` | Playwright browser smoke suite (`npm run test:e2e`) | WebStorm |
| `services/engine/app/` | FastAPI, DuckDB warehouse, deterministic generator, spatial analytics, grounded analyst, ingestion, real-GRID service (`grid_real.py`) and ETL (`etl_grid.py`) | PyCharm |
| `services/engine/sql/tactical_views.sql` | DataGrip-compatible DuckDB analytical views | DataGrip |
| `data/real/` | Aggregate-only official GRID bundle + provenance README | DataGrip |
| `data/samples/` | Committed GRID-style JSONL sample (Citadel, 24 rounds) | — |
| `.idea/`, `.junie/`, `.air/` | JetBrains run configurations, DataGrip data source, DuckDB dialect mapping, Junie rules, Air task briefs | all |

Keep the repository root clean. Generated caches (`node_modules`, `.next`, `.venv`, `.pytest_cache`, `__pycache__`) are git-ignored and must never be committed.

## 3. Real-GRID rules

- `/` is the **Scouting Room** on official GRID aggregates. `/war-room` is the **synthetic sandbox** and must always show its “Synthetic sandbox” banner and `SANDBOX` badge. Never mix synthetic rounds into the real bundle or vice versa.
- Every percentage in the real UI must come from an observed round denominator (`teamSideRounds`) and carry a 95% Wilson interval. If no denominator exists for a slice, show raw `n` and say so — never divide rounds by casts or invent a denominator.
- Curated insight denominators are recomputed from the single round scan in `app.etl_grid`; do not hand-edit `data/real/grid_scouting.json`. Rebuild with `python -m app.etl_grid` and copy to `apps/web/src/lib/fallback/grid-scouting.json`.
- Cast origins (`kind = "cast"`) are observed; inferred landings (`kind = "landing"`) are modelled from the ability supplement. They are separate layers and must be labelled “observed” vs “modelled” in the UI.
- Team resolution in `grid_analyst_query` is: explicit team name → named player handle (via sniper possession rows) → Cloud9 cues → default opponent. Intent precedence is `counter → self → operator → utility → overview`.
- `ENGINE_INTERNAL_URL` is read at request time by `apps/web/src/app/engine/[...path]/route.ts`; do not move the proxy back into build-time `rewrites`.

## 4. Coordinate and telemetry contract

- Every coordinate that reaches analytics or the UI is normalised onto `[0, 1000] × [0, 1000]`. Raw world coordinates are converted with the map's affine `raw_bounds` in `app/ingest.py`.
- Elevation is derived from raw `z`: `z ≥ 80` → `Elevated/Heaven`, `z ≤ -60` → `Lower/Underpass`, otherwise `Ground`.
- `x` grows to the right and `y` grows downward. Attackers spawn near the bottom (y ≈ 900–930); defenders near the top (y ≈ 40–90).
- Never change a map's site, callout or route coordinates in `maps.py` without regenerating:
  1. `python -m app.export_sample`
  2. `python -m app.export_fallback`
  3. `pytest`
- The frontend mirrors backend models in `apps/web/src/lib/types.ts`. If a Pydantic model changes, update the TypeScript interface and the fallback JSON in the same change.

## 5. Sandbox analytics rules (deterministic, test-gated)

These thresholds are product decisions, not magic numbers. Do not tune them in an LLM or ad-hoc script; change the constant, update the tests and explain why.

- **Utility Execute Sequences:** chain casts by the same team in the same round when `|Δt| ≤ 4.0s` and Euclidean distance `≤ 220px` (connected components). Clusters need at least two casts. Sequence names are `callout short + utility label`, joined with ` -> `.
- **Trade spacing:** a kill is `traded` when a surviving teammate of the victim was within `180px` of the victim at the moment of death and killed the original killer within `3.5s`. Traded kills score `100`; untraded kills receive `0–50` from nearest-teammate spacing.
- **Sightlines:** every first-duel kill and every `Long-Range Sniper` kill is a sightline vector. `sightline_kind` is `first_duel`, `sniper`, or `both`.
- **Rotation velocity:** measure each defender's displacement over the `6.0s` window starting at `max(first opposite-site attacker utility/contact, 5.8s setup settle)`. Flag `over_rotated` when average speed `≥ 55 px/s` and the defender is anchored on the site opposite the hit. The sniper (idx 3) always anchors the hit site and is reported as `Sniper Anchor`; idx 4 is the disciplined off-site Heaven anchor.
- **Counter-strat:** score = `0.48 × execute_disruption + 0.34 × sightline_denial + 0.18 × round_coverage`. Utility type factors: execute `{smoke 1.0, flash 0.90, wall 0.86, incendiary 0.74}`, sightline `{smoke 1.0, wall 1.0, flash 0.56, incendiary 0.36}`. Default target is opponent attack rounds; `round_ids` intersect that set and fall back to all target rounds if empty.
- **Win probability:** pre-round probability from score difference, side and buy differential; post-round probability from a first-to-13 series DP with neutral future rounds (12–12 = 0.5).
- DuckDB is the source of truth for round, economy, player, site and first-duel aggregates. If you add a metric to the UI or the analyst, add a view or query first.

## 6. AI analyst rules

- Retrieval comes before generation. `GroundedAnalyst` must classify intent and gather DuckDB evidence even when an LLM is configured.
- The LLM receives only the evidence JSON (facts, citations, draft) and may only rewrite it. It must cite rounds as `[Round N]` using rounds present in the evidence.
- `OPENAI_API_KEY` is optional. Any missing key, timeout, HTTP error or malformed response must fall back silently to the deterministic synthesis engine.
- Every `AnalystResponse` must include non-empty `citations` whenever evidence exists, `grounded=true`, `engine` (`llm` or `heuristic`), `intent`, `evidence_count` and `latency_ms`.
- Never add a code path that invents rounds, players or statistics. If evidence is thin, say so in the answer.

## 7. Frontend rules

- The war room is a 60 FPS dark command centre: `#060A12` obsidian background, glass panels `#0D1424/90`, 1px `#1E293B` edges; Cloud9 cyan `#00AEEF` for the focus team, crimson `#F43F5E` for opponents, emerald `#10B981` for trades/holds, amber `#F59E0B` for utility and spike timers.
- Use `JetBrains Mono` for clocks, coordinates, economy, KAST and speed metrics; `Inter` for headings and prose. Keep tabular numerals on.
- All map geometry comes from the backend `MapDefinition`; never hardcode a map inside a React component. The floorplan SVG/Konva layers are data-driven.
- React-Konva must be imported through a client component with `ssr: false` (see `app/war-room/page.tsx`). Konva shapes that draw text must use the same `JetBrains Mono` / `Inter` stack.
- Real-GRID map geometry comes from `mapMeta` in the bundle (`RealMapSvg.tsx`); sandbox geometry comes from the backend `MapDefinition`. Never hardcode a map inside a React component.
- Keep the offline path working: `apps/web/src/lib/fallbackData.ts` + `fallback/*.json` must contain all three matches and preset analyst answers. If you change the payload schema, regenerate with `python -m app.export_fallback`.
- Do not put a 1MB+ object literal in a `.ts` file — Tailwind/TS tooling chokes on it. Keep large fallback payloads as JSON imports.

## 8. Verification gates

Run these before claiming a change is done:

```bash
# Backend
cd services/engine
.venv/bin/pytest -q                      # 54 tests (36 sandbox + 18 real GRID), all green

# Frontend
cd apps/web
npx tsc --noEmit                         # strict TypeScript
npm run build                            # Next.js production build
npm run test:e2e                         # 7 Playwright browser tests (starts engine + web if needed)

# Data consistency (only if maps / generator / bundle / analyst changed)
cd services/engine
.venv/bin/python -m app.export_sample        # sandbox JSONL sample
.venv/bin/python -m app.export_fallback      # sandbox offline snapshot
.venv/bin/python -m app.etl_grid ...         # real-GRID aggregate bundle (needs starter corpus)
.venv/bin/python -m app.export_warehouse     # DuckDB file for DataGrip

# JetBrains headless inspections (WebStorm + PyCharm installed; clears apps/web/.next first)
scripts/jetbrains/inspect.sh                 # → docs/jetbrains/inspections/{SUMMARY.md,summary.json}
```

Do not run WebStorm's inspector on a tree that still contains `apps/web/.next/standalone`: the standalone copy of `package.json` + `node_modules` makes WebStorm resolve `@/*` imports against the copy and report false "unused export" findings. The helper script clears build output first.

Browser smoke checks (Playwright covers 1–7; manual for the rest):

1. `/` shows the `OFFICIAL GRID DATA` badge, 857-series coverage and insight cards with a `Sample` line.
2. Left rail side/window/category/ability filters change the map KPIs; clicking an insight card slices the map to its hot cell.
3. Utility tab: placeable priority, zone table, cast-origin vs inferred-landing toggle; Sniper tab: holders, handoffs, timing, depth; Self-scout tab: Cloud9 cards.
4. AI Analyst tab returns a grounded answer with evidence citations.
5. Coach Mode: pick matchup → three tendencies → counter blueprint → Copy brief.
6. `/war-room` shows the sandbox banner; playback advances the round clock; Counter → Quick setup updates the score.
7. `/dossier` prints to 3 A4 pages with white margins; `/ai-workflow` returns a cited answer or a labelled snapshot.

## 9. Style for changes

- No placeholder stubs, no `TODO`, no dead routes. Every button either works or is clearly disabled with a reason.
- Prefer small pure helpers in `lib/` and `app/` over giant components; keep sandbox analytics in `analytics.py`, real-GRID aggregation in `grid_real.py`/`etl_grid.py` and AI orchestration in `ai_analyst.py`.
- Use ASCII straight quotes in code and config; use natural typographic quotes only in docs/UI prose.
- Update `README.md` / `AI_SHOWCASE.md` when you change commands, endpoints, thresholds or the demo flow.
