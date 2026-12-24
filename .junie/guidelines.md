# Junie project guidelines — StratusGrid

These guidelines are read by JetBrains Junie (and any AI coding agent) before changing the repository. They are deliberately strict: StratusGrid is a hackathon submission that must stay compliant, reproducible and judge-runnable at all times.

## 1. Product and IP boundaries

- The product is **StratusGrid**, a tactical 5v5 hero-shooter scouting suite. Never use third-party game trademarks, official map artwork, agent portraits, ability icons or licensed telemetry inside the repository, UI, docs or sample data.
- All maps (**Citadel**, **Harborline**, **Foundry**), agents (Cirrus, Halo, Sonar, Riptide, Bastion, Lattice, Ember, Rook), roles, weapon codenames and player handles are original to this project.
- Callouts such as `A-Site`, `A-Main`, `Mid`, `Heaven`, `Canal`, `Furnace` are generic architectural labels authored for our vector floorplans.
- Do not commit raw licensed GRID feeds or derived dumps. The only committed telemetry is the deterministic sample produced by `python -m app.export_sample`.

## 2. Repository layout and ownership

| Path | Owns | Primary IDE |
| --- | --- | --- |
| `apps/web/` | Next.js 15 App Router, React 19, Tailwind, React-Konva war room, dossier, AI workflow page | WebStorm |
| `services/engine/app/` | FastAPI, DuckDB warehouse, deterministic generator, spatial analytics, grounded analyst, ingestion | PyCharm |
| `services/engine/sql/tactical_views.sql` | DataGrip-compatible DuckDB analytical views | DataGrip |
| `data/samples/` | Committed GRID-style JSONL sample (Citadel, 24 rounds) | — |
| `.idea/`, `.junie/` | JetBrains run configurations, DuckDB dialect mapping, Junie rules | all |

Keep the repository root clean. Generated caches (`node_modules`, `.next`, `.venv`, `.pytest_cache`, `__pycache__`) are git-ignored and must never be committed.

## 3. Coordinate and telemetry contract

- Every coordinate that reaches analytics or the UI is normalised onto `[0, 1000] × [0, 1000]`. Raw world coordinates are converted with the map's affine `raw_bounds` in `app/ingest.py`.
- Elevation is derived from raw `z`: `z ≥ 80` → `Elevated/Heaven`, `z ≤ -60` → `Lower/Underpass`, otherwise `Ground`.
- `x` grows to the right and `y` grows downward. Attackers spawn near the bottom (y ≈ 900–930); defenders near the top (y ≈ 40–90).
- Never change a map's site, callout or route coordinates in `maps.py` without regenerating:
  1. `python -m app.export_sample`
  2. `python -m app.export_fallback`
  3. `pytest`
- The frontend mirrors backend models in `apps/web/src/lib/types.ts`. If a Pydantic model changes, update the TypeScript interface and the fallback JSON in the same change.

## 4. Analytics rules (deterministic, test-gated)

These thresholds are product decisions, not magic numbers. Do not tune them in an LLM or ad-hoc script; change the constant, update the tests and explain why.

- **Utility Execute Sequences:** chain casts by the same team in the same round when `|Δt| ≤ 4.0s` and Euclidean distance `≤ 220px` (connected components). Clusters need at least two casts. Sequence names are `callout short + utility label`, joined with ` -> `.
- **Trade spacing:** a kill is `traded` when a surviving teammate of the victim was within `180px` of the victim at the moment of death and killed the original killer within `3.5s`. Traded kills score `100`; untraded kills receive `0–50` from nearest-teammate spacing.
- **Sightlines:** every first-duel kill and every `Long-Range Sniper` kill is a sightline vector. `sightline_kind` is `first_duel`, `sniper`, or `both`.
- **Rotation velocity:** measure each defender's displacement over the `6.0s` window starting at `max(first opposite-site attacker utility/contact, 5.8s setup settle)`. Flag `over_rotated` when average speed `≥ 55 px/s` and the defender is anchored on the site opposite the hit. The sniper (idx 3) always anchors the hit site and is reported as `Sniper Anchor`; idx 4 is the disciplined off-site Heaven anchor.
- **Counter-strat:** score = `0.48 × execute_disruption + 0.34 × sightline_denial + 0.18 × round_coverage`. Utility type factors: execute `{smoke 1.0, flash 0.90, wall 0.86, incendiary 0.74}`, sightline `{smoke 1.0, wall 1.0, flash 0.56, incendiary 0.36}`. Default target is opponent attack rounds; `round_ids` intersect that set and fall back to all target rounds if empty.
- **Win probability:** pre-round probability from score difference, side and buy differential; post-round probability from a first-to-13 series DP with neutral future rounds (12–12 = 0.5).
- DuckDB is the source of truth for round, economy, player, site and first-duel aggregates. If you add a metric to the UI or the analyst, add a view or query first.

## 5. AI analyst rules

- Retrieval comes before generation. `GroundedAnalyst` must classify intent and gather DuckDB evidence even when an LLM is configured.
- The LLM receives only the evidence JSON (facts, citations, draft) and may only rewrite it. It must cite rounds as `[Round N]` using rounds present in the evidence.
- `OPENAI_API_KEY` is optional. Any missing key, timeout, HTTP error or malformed response must fall back silently to the deterministic synthesis engine.
- Every `AnalystResponse` must include non-empty `citations` whenever evidence exists, `grounded=true`, `engine` (`llm` or `heuristic`), `intent`, `evidence_count` and `latency_ms`.
- Never add a code path that invents rounds, players or statistics. If evidence is thin, say so in the answer.

## 6. Frontend rules

- The war room is a 60 FPS dark command centre: `#060A12` obsidian background, glass panels `#0D1424/90`, 1px `#1E293B` edges; Cloud9 cyan `#00AEEF` for the focus team, crimson `#F43F5E` for opponents, emerald `#10B981` for trades/holds, amber `#F59E0B` for utility and spike timers.
- Use `JetBrains Mono` for clocks, coordinates, economy, KAST and speed metrics; `Inter` for headings and prose. Keep tabular numerals on.
- All map geometry comes from the backend `MapDefinition`; never hardcode a map inside a React component. The floorplan SVG/Konva layers are data-driven.
- React-Konva must be imported through a client component with `ssr: false` (see `app/page.tsx`). Konva shapes that draw text must use the same `JetBrains Mono` / `Inter` stack.
- Keep the offline path working: `apps/web/src/lib/fallbackData.ts` + `fallback/*.json` must contain all three matches and preset analyst answers. If you change the payload schema, regenerate with `python -m app.export_fallback`.
- Do not put a 1MB+ object literal in a `.ts` file — Tailwind/TS tooling chokes on it. Keep large fallback payloads as JSON imports.

## 7. Verification gates

Run these before claiming a change is done:

```bash
# Backend
cd services/engine
.venv/bin/pytest -q                      # 36 tests, all green

# Frontend
cd apps/web
npx tsc --noEmit                         # strict TypeScript
npm run build                            # Next.js production build

# Sample + fallback consistency (only if maps/generator/analyst changed)
cd services/engine
.venv/bin/python -m app.export_sample
.venv/bin/python -m app.export_fallback
```

Browser smoke checks (headless Playwright or manual):

1. `/` loads with three matches, no console errors, playback advances the round clock.
2. Layer chips toggle Map / Heat / Duels / Utility / Counter.
3. Counter tab → Quick setup places a smoke + flash, score updates, engine sync badge appears when the API is running.
4. Upload modal → “Load bundled scrim sample” ingests the JSONL and selects the uploaded match.
5. AI tab → a suggested question returns a cited brief; clicking a citation jumps to that round/time.
6. `/dossier` prints to 3 A4 pages with white margins and no clipped sections.
7. `/ai-workflow` live analyst returns a cited answer (or a clearly labelled snapshot when the engine is off).

## 8. Style for changes

- No placeholder stubs, no `TODO`, no dead routes. Every button either works or is clearly disabled with a reason.
- Prefer small pure helpers in `lib/` and `app/` over giant components; keep backend analytics in `analytics.py` and AI orchestration in `ai_analyst.py`.
- Use ASCII straight quotes in code and config; use natural typographic quotes only in docs/UI prose.
- Update `README.md` / `AI_SHOWCASE.md` when you change commands, endpoints, thresholds or the demo flow.
