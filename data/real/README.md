# Official GRID aggregate bundle

`grid_scouting.json` is the committed, aggregate-only output of `python -m app.etl_grid`. It powers the Scouting Room (`/`), the Coach Mode flow, the self-scout panel and the grounded GRID analyst — both through the FastAPI engine and offline in the browser (`apps/web/src/lib/fallback/grid-scouting.json`).

## Why aggregates only

Raw GRID feeds are licensed and may not be redistributed. The bundle therefore contains **no event payloads, player IDs, match IDs or timestamps** — only counts per zone bin and derived shares. `services/engine/tests/test_grid_real.py` enforces this.

## Contents

| Key | Rows (approx.) | Meaning |
| --- | --- | --- |
| `coverage` | — | Corpus coverage: series, maps, rounds, ability casts, operator damage events |
| `cloud9Coverage` | — | Coverage of the dedicated Cloud9 / Cloud9 GC slice |
| `maps`, `mapMeta` | 13 | Raw coordinate bounds plus our original schematic (callouts, sites, lanes, spawn) |
| `utility` | ~2,400 | Placement cells: `kind` (`cast` = observed origin, `landing` = inferred from ability supplement), team, opponent, map, side, ability, category, timing bucket, 12×12 cell, casts, rounds, matches, landing estimates, dominant agent |
| `operatorHeat` | ~920 | Sniper damage cells: player, map, side, timing bucket, cell, samples, rounds, matches |
| `operatorBuy` | ~300 | Sniper possession: player, map, side, possession rounds, rounds played, buy rate |
| `operatorHandoffs` | ~144 | Sniper holder changes per team-map |
| `insights` | 24 | Curated tendency cards (opponent + Cloud9 self-scout) with evidence and counter text |
| `teamSideRounds` | 2,361 | Observed round denominators per team-map-side (from `game-started-round` events) |
| `teams` | 176 | Team directory: series played, maps, opponents |
| `_etl` | — | Provenance: input slice names, round-scan summary, count of recomputed insight denominators |

The frontend adds dynamic insight cards on top of the curated ones for any team, map and filter slice (`apps/web/src/lib/gridReal.ts`).

## Rebuild

From `services/engine` (expects the official starter corpus and the aggregate slices produced by the extraction pipeline):

```bash
python -m app.etl_grid \
  --starter-dir /path/to/stl-hackathon-2026-grid-starter-full \
  --aggregates /path/to/aggregates.json /path/to/c9_aggregates.json \
  --output ../../data/real/grid_scouting.json \
  --denominators-cache ../../data/real/.round_scan_cache.json
cp ../../data/real/grid_scouting.json ../../apps/web/src/lib/fallback/grid-scouting.json
```

- The round-denominator scan streams every `.jsonl.zst` feed and takes ~15 minutes for all 857 series; pass `--denominators-cache` to reuse a previous scan (the cache is git-ignored).
- `--team-filter Cloud9` restricts the scan to Cloud9 series for a quick subset rebuild. The bundle then records `denominatorCoverage: "cloud9_subset"` and the UI degrades to raw `n` for other teams.
- A full rebuild recomputes every utility insight's percentage and 95% Wilson interval from the observed round counts.

## Licence

GRID data is used under the hackathon's data terms. StratusGrid is an independent hackathon project, not affiliated with or endorsed by Riot Games, Cloud9, GRID or JetBrains.
