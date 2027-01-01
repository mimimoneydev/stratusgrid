# Task 05 — Evidence coverage & sample-size summary (JetBrains Air session B)

**Goal.** Make the strength of the evidence visible at a glance: a deterministic coverage summary of the official GRID aggregates — engine function + endpoint, a compact strip in the Scouting Room brief tab, and tests on both sides.

**Read first.** `.junie/guidelines.md` (especially §3 real-GRID rules: every percentage needs an observed round denominator; never invent a denominator) and `.air/README.md` ("Rules every Air task follows").

**Owns (touch only these files)**
- `services/engine/app/grid_real.py` — append `coverage_summary()` at the end; do not refactor existing functions
- `services/engine/app/main.py` — append `GET /api/grid/coverage`
- `services/engine/tests/test_grid_real.py` — append pytest cases
- `apps/web/src/lib/gridReal.ts` — append `computeCoverageSummary()`
- `apps/web/src/components/grid/CoverageSummary.tsx` — new component
- `apps/web/src/app/page.tsx` — render `<CoverageSummary />` in the `brief` tab (just above the hint card at the bottom of that tab) and add its import
- `apps/web/e2e/scouting.spec.ts` — append one Playwright test (**write it, do not run it** — ports 3000/8000 are shared with a parallel Air session)

## Engine contract — `coverage_summary() -> dict[str, Any]`

Append to `services/engine/app/grid_real.py`, built from `load_bundle()` only. Expected values for the committed bundle are pinned in the tests below.

```python
{
    "threshold": 20,
    "slices": {            # one slice per bundle["teamSideRounds"] row (team, map, side, rounds)
        "total": 2361,
        "withN20": 1484,
        "shareN20": 0.629,  # round(withN20 / total, 3)
        "medianRounds": 25,
        "minRounds": 1,
        "maxRounds": 241,
    },
    "insights": {          # one entry per card in bundle["insights"]; n = evidence.rounds if present else evidence.roundsPlayed if present else 0
        "total": 24,
        "withN20": 11,
        "shareN20": 0.458,  # round(withN20 / total, 3)
        "medianN": 13.5,
    },
    "teams": {             # bundle["teams"] rows; withInsightN20 = distinct teams with at least one insight whose n >= 20
        "total": 176,
        "withInsightN20": 7,
    },
}
```

- Deterministic (same input → same output). Use `statistics.median`; round shares to 3 dp; medians may be int or float.
- Do not hard-code the numbers — compute them from the bundle (the tests recompute independently and compare).

## Endpoint — `services/engine/app/main.py`

Add `coverage_summary as grid_coverage_summary` to the existing `grid_real` import block and append after `/api/grid/insights`:

```python
@app.get("/api/grid/coverage")
def grid_coverage() -> dict[str, Any]:
    return grid_coverage_summary()
```

## Web

- **`apps/web/src/lib/gridReal.ts`** (append): `export function computeCoverageSummary()` returning the same object shape computed from `GRID_BUNDLE` (`teamSideRounds`, `insights`, `teams`). Pure function, no network.
- **`apps/web/src/components/grid/CoverageSummary.tsx`** (new, `"use client"`): a compact strip matching the existing cards (`rounded-xl border border-edge/70 bg-[#070D19]/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-slate-500`). It shows a `label-caps` heading `Evidence coverage` and the sentence:
  `1,484 of 2,361 team-map-side slices (63%) have n ≥ 20 · median 25 rounds · 11 of 24 curated cards carry n ≥ 20`
  (numbers from `computeCoverageSummary()`, formatted with `toLocaleString("en-US")` and integer percent). Add `data-testid="coverage-summary"`.
- **`apps/web/src/app/page.tsx`**: import and render `<CoverageSummary />` in the `tab === "brief"` block, directly above the existing hint card (`Click a card to slice the map…`).

## Tests

`services/engine/tests/test_grid_real.py` (append):
- `test_coverage_summary_matches_bundle` — recompute the expected numbers from `load_bundle()` inside the test (slice count, `n >= 20` counts, shares rounded to 3 dp, medians, team counts) and assert equality with `coverage_summary()`.
- `test_coverage_summary_is_deterministic_and_bounded` — two calls equal; `0 <= shareN20 <= 1` for both blocks; `minRounds <= medianRounds <= maxRounds`; `threshold == 20`.

`apps/web/e2e/scouting.spec.ts` (append): in the `Official GRID Scouting Room` describe, a test that opens `/` with `trackErrors(page)`, expects `page.getByTestId("coverage-summary")` visible and containing `/Evidence coverage/i` and `/1,484 of 2,361/`, and asserts `errors` is empty.

## Acceptance (run these and report the output)

```bash
cd services/engine && .venv/bin/pytest -q        # all pass: 56 existing + new
cd apps/web && npx tsc --noEmit                   # exit 0
```

- Do **not** run Playwright (`npm run test:e2e`) and do not start dev servers — a parallel Air session shares ports 3000/8000.
- Do **not** commit. Do **not** edit `data/real/grid_scouting.json`. Do **not** touch files outside the owned list.
- Final message: list changed files, the exact test/tsc output, and anything you could not do.
