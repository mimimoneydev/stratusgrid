# Task 01 — Make official GRID data the primary experience

**Goal.** Replace the fictional-data landing page with a Scouting Room built on the committed official-GRID aggregate bundle, and keep the synthetic war room as a clearly labelled sandbox.

**Owns**
- `data/real/grid_scouting.json`, `apps/web/src/lib/fallback/grid-scouting.json`
- `services/engine/app/grid_real.py`, `services/engine/app/etl_grid.py`
- `apps/web/src/lib/gridTypes.ts`, `apps/web/src/lib/gridReal.ts`, `apps/web/src/components/grid/*`
- `apps/web/src/app/page.tsx`, `apps/web/src/app/war-room/page.tsx`

**Steps**
1. Run `python -m app.etl_grid` against the official starter corpus and the pipeline aggregate slices; commit the aggregate-only bundle and the ETL script.
2. Expose `/api/grid/overview`, `/api/grid/scouting`, `/api/grid/utility`, `/api/grid/operator`, `/api/grid/insights`, `/api/grid/analyst/query`.
3. Build the Scouting Room at `/`: team/map/side/window/category/ability filters, original schematic heatmap (`RealMapSvg`), brief cards with sample sizes and 95% Wilson intervals, utility-placement panel, sniper profiler, self-scout panel and the grounded GRID analyst.
4. Move the synthetic React-Konva war room to `/war-room` behind a “Synthetic sandbox” banner that links back to `/`.
5. Accept `.jsonl.zst` uploads transparently (decompress server-side with a safety cap).

**Acceptance**
- `pytest -q` green (including `tests/test_grid_real.py`).
- `/` shows `OFFICIAL GRID DATA` provenance, 857-series coverage and real Cloud9 / opponent cards.
- No raw GRID events or identifiers exist in `data/real/grid_scouting.json`.
- `npx tsc --noEmit` and `npx playwright test` green.
