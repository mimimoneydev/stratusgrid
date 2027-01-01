# Task 04 — Exportable counter-strat playbook (JetBrains Air session A)

**Goal.** Turn the Coach Mode counter blueprint into a portable artefact a coach can keep: a downloadable Markdown playbook — engine function + endpoint, pure client-side builder + download button, and tests on both sides.

**Read first.** `.junie/guidelines.md` (especially §3 real-GRID rules: every percentage needs an observed round denominator and a 95% Wilson interval; no raw identifiers) and `.air/README.md` ("Rules every Air task follows").

**Owns (touch only these files)**
- `services/engine/app/grid_real.py` — append `build_playbook(...)` at the end; do not refactor existing functions
- `services/engine/app/main.py` — append `GET /api/grid/playbook`
- `services/engine/tests/test_grid_real.py` — append pytest cases
- `apps/web/src/lib/playbook.ts` — new file with `buildPlaybookMarkdown(team, mapId)`
- `apps/web/src/components/grid/CoachMode.tsx` — add the download button in Step 3
- `apps/web/e2e/scouting.spec.ts` — append one Playwright test (**write it, do not run it** — ports 3000/8000 are shared with a parallel Air session)

## Engine contract — `build_playbook(team: str, map_name: str | None = None) -> dict[str, Any]`

Append to `services/engine/app/grid_real.py`. Deterministic, JSON-serialisable, built only from existing helpers (`get_overview`, `get_insights`, `query_operator`, `load_bundle`):

- `title`: `"StratusGrid counter-strat playbook — Cloud9 vs <team> · <mapLabel|all maps>"` (map label from `load_bundle()["mapMeta"][map_name]["label"]`, fallback `map_name.title()`)
- `team`, `map` (id or `None`), `mapLabel`
- `source`: `{"series": int, "rounds": int, "maps": int, "generatedAt": str | None}` from `get_overview()["coverage"]` / `generatedAt`
- `tendencies`: up to 3 items from `get_insights(team, map_name, limit=3)["insights"]`, each:
  - `rank` (1..3), `label` (`"<abilityLabel or category> → <zone>"`), `abilityLabel`, `zone`, `bucket`, `side`, `category`
  - `evidenceLine` — same wording as the UI (`apps/web/src/components/grid/InsightCard.tsx::evidenceLine`):
    - utility cards with a denominator: `"<rounds> of <denominator> <side> rounds (<pct>%, 95% CI <lo>%–<hi>%)"` (omit the side word when `side` is null)
    - operator cards: `"<possessionRounds> of <roundsPlayed> rounds (<pct>%)"` plus `, 95% CI <lo>%–<hi>%` when `ci` exists
  - `soWhat` — one plain-language sentence (mirror the logic in `InsightCard.tsx::soWhat`)
  - `action` — the card's `counter` text
  - `n` — the sample size used above (denominator for utility cards, `roundsPlayed` for operator cards)
- `sniper`: top holder from `query_operator(team=team, map_name=map_name)["holders"]` — the row with the largest `possessionRounds` among rows with `roundsPlayed > 0`: `{"holder": player, "possessionRounds": int, "roundsPlayed": int, "buyRatePct": int, "ci": [lo, hi] | None}`; `None` when there is no such row
- `actions`: `[{"priority": "P1" | "P2" | "P3", "text": "<action>"}]`, one per tendency in rank order
- `markdown`: the full playbook as Markdown, exactly this structure (no date stamp — must be deterministic):

```markdown
# StratusGrid counter-strat playbook
**Cloud9 vs <team> · <mapLabel|all maps>**
Source: official GRID hackathon corpus — <series> series · <rounds> rounds · <maps> maps. Every share carries an observed round denominator and a 95% Wilson interval.

## Tendencies to punish
### P1 · <label>
- Evidence: <evidenceLine>
- So what: <soWhat>
- Action: <action>
### P2 · <label>
...
## Sniper check
- <holder>: buys the Operator in <possessionRounds> of <roundsPlayed> rounds (<buyRatePct>%<, 95% CI lo–hi>)
## Check before you use it
- Sample: n = <n> rounds for the first tendency — denominator from the official round scan.
- Synthetic sandbox numbers are never mixed into this playbook.
```

When there are no tendencies: keep the header + `## Tendencies to punish` followed by `No scouting tendencies for this team and map in the committed aggregates.`, skip the sniper section if `sniper` is `None`, and keep the closing section.

## Endpoint — `services/engine/app/main.py`

Add `build_playbook as grid_build_playbook` to the existing `grid_real` import block and append after `/api/grid/insights`:

```python
@app.get("/api/grid/playbook")
def grid_playbook(team: str, map: str | None = None) -> dict[str, Any]:
    return grid_build_playbook(team=team, map_name=map)
```

## Web

- **`apps/web/src/lib/playbook.ts`** (new): `export function buildPlaybookMarkdown(team: string, mapId: string | null): string` — pure client-side, from the embedded bundle, using `getGridInsights`, `computeOperatorProfile`, `GRID_OVERVIEW`, `mapLabel`, `teamDisplay` from `@/lib/gridReal` and `evidenceLine`, `soWhat` from `@/components/grid/InsightCard`. Same sections as the engine markdown. No network calls (snapshot mode must work).
- **`apps/web/src/components/grid/CoachMode.tsx`**: in the Step 3 header next to the `Copy brief` button add a `Download playbook` button (`type="button"`, `className="btn h-8 text-[11px]"`) that builds the markdown, downloads it as `stratusgrid-playbook-<team-slug>-<map|all-maps>.md` via `Blob` (`text/markdown`) + object URL (revoke afterwards). Do not change the existing Copy brief behaviour.

## Tests

`services/engine/tests/test_grid_real.py` (append):
- `test_playbook_team_map_has_ranked_tendencies_evidence_and_markdown` — `build_playbook("Team Liquid Visa", "fracture")`: 1–3 tendencies, ranks are 1..n, every `evidenceLine` contains `%` and `CI`, `actions` priorities are `P1..`, `markdown` contains `# StratusGrid counter-strat playbook`, `## Tendencies to punish`, `Evidence:`, `## Check before you use it`, and `95% CI`.
- `test_playbook_is_deterministic` — two consecutive calls return equal dicts.
- `test_playbook_unknown_team_returns_empty_tendencies` — `build_playbook("No Such Team")` does not raise, `tendencies == []`, markdown still contains the title and `No scouting tendencies`.

`apps/web/e2e/scouting.spec.ts` (append): in the `Coach Mode guided flow` describe, a test that opens `/`, enters Coach Mode, clicks `Build scouting brief`, advances to Step 3 (`Step 3 · Counter blueprint`), clicks `Download playbook`, awaits `page.waitForEvent("download")`, asserts the suggested filename matches `/^stratusgrid-playbook-.*\.md$/`, reads the downloaded file (`fs.readFileSync(await download.path(), "utf8")`) and asserts it contains `# StratusGrid counter-strat playbook` and `Evidence:`.

## Acceptance (run these and report the output)

```bash
cd services/engine && .venv/bin/pytest -q        # all pass: 56 existing + new
cd apps/web && npx tsc --noEmit                   # exit 0
```

- Do **not** run Playwright (`npm run test:e2e`) and do not start dev servers — a parallel Air session shares ports 3000/8000.
- Do **not** commit. Do **not** edit `data/real/grid_scouting.json`. Do **not** touch files outside the owned list.
- Final message: list changed files, the exact test/tsc output, and anything you could not do.
