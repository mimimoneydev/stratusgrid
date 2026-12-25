"""Reproducible ETL for the committed official-GRID aggregate bundle.

The bundle in ``data/real/grid_scouting.json`` (mirrored to
``apps/web/src/lib/fallback/grid-scouting.json``) contains **aggregate counts
only** — no raw GRID events, player IDs or match IDs — so it can be committed
and bundled into the offline frontend without redistributing licensed feeds.

Two inputs feed the bundle:

1. **Round denominators + team directory** scanned from the official GRID
   hackathon starter corpus (``--starter-dir``). One pass over ``val/series.csv``
   opens each ``.jsonl.zst`` feed and counts ``game-started-round`` events per
   ``(team, map, side)``, which gives every percentage a real round denominator.
2. **Aggregate slices** (``--aggregates``) produced by the extraction pipeline:
   ``utility`` (cast-origin and inferred-landing cells), ``operatorHeat``
   (sniper damage zones), ``operatorBuy`` (sniper possession), ``operatorHandoffs``
   and curated ``insights``. Pass the corpus-wide slice plus a Cloud9-specific
   slice; rows are merged by natural key, with later files winning.

Usage (from ``services/engine``)::

    python -m app.etl_grid \
        --starter-dir ../../../stl-hackathon-2026-grid-starter-full \
        --aggregates ../../code/demo/aggregates.json /tmp/c9_aggs.json \
        --output ../../data/real/grid_scouting.json

Pass ``--denominators-cache`` to reuse a previous round scan and skip the
(slow) decompression pass. ``--team-filter Cloud9`` restricts the scan to one
team's series for quick iterations (the bundle records
``denominatorCoverage = "cloud9_subset"`` in that case).
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

# Original schematic anchors (normalised 0..1 on the 1000x1000 floorplan) for
# every map that appears in the corpus. These are our own generic callouts,
# not official map artwork or Riot Games assets.
CALLOUTS: dict[str, list[tuple[str, float, float]]] = {
    "ascent": [("A Site", 0.18, 0.22), ("A Main", 0.10, 0.42), ("Mid", 0.48, 0.50), ("Cat", 0.62, 0.34), ("B Main", 0.82, 0.30), ("B Site", 0.78, 0.68), ("Defender Spawn", 0.48, 0.84)],
    "bind": [("A Site", 0.20, 0.26), ("A Short", 0.10, 0.48), ("A Bath", 0.18, 0.70), ("Teleporter", 0.48, 0.52), ("B Site", 0.78, 0.28), ("B Long", 0.90, 0.52), ("Hookah", 0.72, 0.72)],
    "haven": [("A Site", 0.14, 0.20), ("A Long", 0.08, 0.48), ("A Link", 0.30, 0.42), ("Mid", 0.48, 0.52), ("B Site", 0.52, 0.24), ("B Window", 0.64, 0.40), ("C Site", 0.82, 0.70), ("C Long", 0.92, 0.48)],
    "icebox": [("A Site", 0.18, 0.18), ("A Lobby", 0.12, 0.44), ("A Yellow", 0.32, 0.34), ("Mid", 0.50, 0.52), ("B Site", 0.80, 0.24), ("B Long", 0.92, 0.42), ("Kit Bay", 0.70, 0.70)],
    "lotus": [("A Site", 0.16, 0.24), ("A Main", 0.08, 0.44), ("A Tree", 0.34, 0.38), ("Mid", 0.48, 0.52), ("B Site", 0.80, 0.22), ("B Main", 0.92, 0.44), ("C Site", 0.66, 0.76), ("River", 0.44, 0.72)],
    "pearl": [("A Site", 0.18, 0.20), ("A Main", 0.08, 0.42), ("A Art", 0.30, 0.38), ("Mid", 0.50, 0.52), ("B Site", 0.80, 0.24), ("B Main", 0.92, 0.44), ("Flower", 0.68, 0.72), ("Defender Spawn", 0.48, 0.84)],
    "split": [("A Site", 0.18, 0.22), ("A Ramps", 0.10, 0.46), ("A Tower", 0.34, 0.36), ("Mid", 0.48, 0.50), ("B Site", 0.80, 0.24), ("B Alley", 0.92, 0.48), ("Vent", 0.64, 0.70)],
    "fracture": [("A Site", 0.16, 0.20), ("A Main", 0.08, 0.44), ("A Drop", 0.32, 0.36), ("Mid", 0.50, 0.52), ("B Site", 0.82, 0.22), ("B Main", 0.92, 0.46), ("Arcade", 0.64, 0.72)],
    "sunset": [("A Site", 0.18, 0.22), ("A Main", 0.08, 0.44), ("A Back", 0.32, 0.34), ("Mid", 0.50, 0.52), ("B Site", 0.80, 0.24), ("B Main", 0.92, 0.46), ("Market", 0.64, 0.72)],
    "abyss": [("A Site", 0.18, 0.22), ("A Main", 0.08, 0.46), ("A Front", 0.34, 0.36), ("Mid", 0.50, 0.52), ("B Site", 0.80, 0.24), ("B Main", 0.92, 0.46), ("Chasm", 0.62, 0.74)],
    "breeze": [("A Site", 0.16, 0.20), ("A Hall", 0.08, 0.44), ("A Short", 0.32, 0.38), ("Mid", 0.50, 0.52), ("B Site", 0.82, 0.22), ("B Long", 0.92, 0.44), ("Back", 0.66, 0.74)],
    "corrode": [("A Site", 0.18, 0.24), ("A Entry", 0.08, 0.46), ("Mid", 0.50, 0.52), ("B Site", 0.80, 0.24), ("B Entry", 0.92, 0.46), ("Lower", 0.48, 0.78)],
    "summit": [("A Site", 0.18, 0.20), ("A Path", 0.08, 0.44), ("Mid", 0.50, 0.52), ("B Site", 0.80, 0.24), ("B Path", 0.92, 0.46), ("Upper", 0.48, 0.78)],
}

DISPLAY = {
    "split": "Split",
    "pearl": "Pearl",
    "lotus": "Lotus",
    "bind": "Bind",
    "haven": "Haven",
    "fracture": "Fracture",
    "abyss": "Abyss",
    "icebox": "Icebox",
    "ascent": "Ascent",
    "sunset": "Sunset",
    "corrode": "Corrode",
    "breeze": "Breeze",
    "summit": "Summit",
}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def wilson(successes: int, trials: int, z: float = 1.96) -> tuple[float, float]:
    if trials <= 0:
        return (0.0, 0.0)
    p = max(0.0, min(1.0, successes / trials))
    denom = 1 + z * z / trials
    centre = (p + z * z / (2 * trials)) / denom
    margin = z * ((p * (1 - p) / trials + z * z / (4 * trials * trials)) ** 0.5) / denom
    return (max(0.0, centre - margin), min(1.0, centre + margin))


def _team_name(raw: str) -> str:
    return re.sub(r"\s*\(\d+\)$", "", (raw or "").strip())


def meta_for(map_id: str) -> dict[str, Any]:
    anchors = CALLOUTS.get(map_id, [("A Site", 0.2, 0.3), ("Mid", 0.5, 0.5), ("B Site", 0.8, 0.3)])
    callouts = [{"name": n, "x": x, "y": y} for n, x, y in anchors]
    sites = [
        {"label": n, "x": max(0.02, min(0.84, x - 0.075)), "y": max(0.02, min(0.82, y - 0.065)), "w": 0.15, "h": 0.13}
        for n, x, y in anchors
        if "site" in n.lower()
    ]
    if not sites:
        sites = [
            {"label": "A Site", "x": 0.16, "y": 0.22, "w": 0.15, "h": 0.13},
            {"label": "B Site", "x": 0.70, "y": 0.22, "w": 0.15, "h": 0.13},
        ]
    mid = next(((x, y) for n, x, y in anchors if n.lower() == "mid"), (0.5, 0.5))
    lanes: list[list[list[float]]] = []
    for s in sites:
        cx, cy = s["x"] + s["w"] / 2, s["y"] + s["h"] / 2
        lanes.append([[0.5, 0.86], [mid[0], mid[1]], [cx, cy]])
    for n, x, y in anchors:
        if "spawn" in n.lower() or "site" in n.lower():
            continue
        lanes.append([[0.5, 0.86], [mid[0], mid[1]], [x, y]])
    return {
        "id": map_id,
        "label": DISPLAY.get(map_id, map_id.title()),
        "callouts": callouts,
        "sites": sites,
        "lanes": lanes,
        "spawn": {"x": 0.5, "y": 0.86},
    }


def merge_rows(rows: list[dict[str, Any]], key_fn) -> list[dict[str, Any]]:
    merged: dict[Any, dict[str, Any]] = {}
    for row in rows:
        merged[key_fn(row)] = row
    return list(merged.values())


# ---------------------------------------------------------------------------
# Pass 1: round denominators + team directory from the official starter corpus
# ---------------------------------------------------------------------------


def scan_round_denominators(starter_dir: Path, team_filter: str | None = None, progress: bool = True) -> dict[str, Any]:
    """Count rounds per (team, map, side) across the official starter corpus."""
    import zstandard  # imported lazily: only needed for the corpus scan

    series_csv = starter_dir / "val" / "series.csv"
    if not series_csv.exists():
        raise SystemExit(f"series.csv not found under {starter_dir}/val")
    rows = list(csv.DictReader(series_csv.open(encoding="utf-8")))
    if team_filter:
        needle = team_filter.lower()
        rows = [r for r in rows if needle in r.get("teams", "").lower()]

    side_rounds: Counter[tuple[str, str, str]] = Counter()
    team_maps: dict[str, set[str]] = defaultdict(set)
    team_matches: Counter[str] = Counter()
    team_opponents: dict[str, Counter[str]] = defaultdict(Counter)
    map_bounds: dict[str, Any] = {}
    rounds_total = 0
    t0 = time.time()

    for idx, s in enumerate(rows, 1):
        path = starter_dir / s["file"]
        if not path.exists():
            continue
        active: dict[str, dict[str, tuple[str, str]]] = {}
        invalid: set[str] = set()
        seen_teams: set[str] = set()
        try:
            with zstandard.open(str(path), "rt", encoding="utf-8") as fh:
                for line in fh:
                    if not line.strip():
                        continue
                    envelope = json.loads(line)
                    for e in envelope.get("events", []):
                        kind = e.get("type", "")
                        actor = e.get("actor") or {}
                        game_id = str(actor.get("id", "")) if actor.get("type") == "game" else ""
                        if "!started-game" in kind and game_id:
                            invalid.add(game_id)
                            active.pop(game_id, None)
                            continue
                        if kind == "game-started-round" and game_id and game_id not in invalid:
                            state = actor.get("state") or {}
                            game_map = state.get("map") or {}
                            m = str(game_map.get("name", "unknown")).lower()
                            if m not in map_bounds and game_map.get("bounds"):
                                map_bounds[m] = game_map["bounds"]
                            teams: dict[str, tuple[str, str]] = {}
                            for t in state.get("teams", []):
                                name = t.get("name", "unknown")
                                side = t.get("side", "unknown")
                                teams[str(t.get("id"))] = (name, side)
                                side_rounds[(name, m, side)] += 1
                                team_maps[name].add(m)
                                seen_teams.add(name)
                            active[game_id] = teams
                            rounds_total += 1
                            continue
                        if kind == "game-ended-round" and game_id in active:
                            active.pop(game_id, None)
        except Exception as exc:  # pragma: no cover - corrupt feed tolerance
            print(f"warn: skipping {s.get('series_id')}: {exc}", file=sys.stderr)
        for t in seen_teams:
            team_matches[t] += 1
            for o in seen_teams:
                if o != t:
                    team_opponents[t][o] += 1
        if progress and idx % 100 == 0:
            print(f"  scanned {idx}/{len(rows)} series · {rounds_total} rounds · {time.time() - t0:.0f}s", flush=True)

    return {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "series": len(rows),
        "rounds": rounds_total,
        "mapBounds": map_bounds,
        "teamSideRounds": [
            {"team": t, "map": m, "side": side, "rounds": n}
            for (t, m, side), n in sorted(side_rounds.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
        "teams": [
            {
                "team": t,
                "matches": team_matches[t],
                "maps": sorted(team_maps[t]),
                "opponents": [{"opponent": o, "matches": n} for o, n in team_opponents[t].most_common(16)],
            }
            for t in sorted(team_matches, key=lambda x: -team_matches[x])
        ],
    }


# ---------------------------------------------------------------------------
# Pass 2: assemble the bundle
# ---------------------------------------------------------------------------


def _recompute_insight_denominators(insights: list[dict[str, Any]], denom_index: dict[tuple[str, str, str], int]) -> int:
    """Replace curated utility-insight denominators with observed round counts."""
    updated = 0
    for ins in insights:
        if ins.get("category") == "operator":
            continue
        m = re.search(r"(?:its|of) (attacker|defender) rounds", ins.get("statement", ""))
        if not m:
            continue
        side = m.group(1)
        ev = ins.get("evidence") or {}
        rounds = int(ev.get("rounds") or 0)
        denom = denom_index.get((ins["team"], ins["map"], side))
        if not denom or rounds <= 0 or rounds > denom:
            continue
        low, high = wilson(rounds, denom)
        share = round(rounds / denom, 3)
        ev["denominator"] = denom
        ev["ci"] = [round(low, 3), round(high, 3)]
        ins["evidence"] = ev
        statement = re.sub(r"in \d+(?:\.\d+)?% of its", f"in {share * 100:.0f}% of its", ins["statement"])
        statement = re.sub(r"95% CI \d+(?:\.\d+)?%–\d+(?:\.\d+)?%", f"95% CI {low * 100:.0f}%–{high * 100:.0f}%", statement)
        ins["statement"] = statement
        updated += 1
    return updated


def assemble_bundle(
    aggregate_paths: list[Path],
    round_scan: dict[str, Any],
    coverage: dict[str, Any] | None = None,
    cloud9_coverage: dict[str, Any] | None = None,
    denominator_coverage: str = "full",
) -> dict[str, Any]:
    slices = [json.loads(p.read_text(encoding="utf-8")) for p in aggregate_paths]
    base, extra = slices[0], slices[1:]
    c9_slice = next((s for s in extra if (s.get("coverage") or {}).get("series", 999) <= 40), None)

    utility = merge_rows(
        [r for s in slices for r in s.get("utility", [])],
        lambda r: (r["kind"], r["team"], r["opponent"], r["map"], r["side"], r["ability"], r["bucket"], r["bx"], r["by"]),
    )
    utility.sort(key=lambda r: (-r["casts"], -r["rounds"]))
    op_heat = merge_rows(
        [r for s in slices for r in s.get("operatorHeat", [])],
        lambda r: (r["team"], r["opponent"], r["player"], r["map"], r["side"], r["bucket"], r["bx"], r["by"]),
    )
    op_heat.sort(key=lambda r: (-r["samples"], -r["rounds"]))
    op_buy = merge_rows(
        [r for s in slices for r in s.get("operatorBuy", [])],
        lambda r: (r["team"], r["player"], r["map"], r["side"]),
    )
    op_buy.sort(key=lambda r: -r["possessionRounds"])
    handoff_map: dict[tuple[str, str], int] = {}
    for s in slices:
        for r in s.get("operatorHandoffs", []):
            key = (r["team"], r["map"])
            handoff_map[key] = max(handoff_map.get(key, 0), r["changes"])
    op_hand = [{"team": t, "map": m, "changes": c} for (t, m), c in sorted(handoff_map.items(), key=lambda kv: -kv[1])]
    insights = merge_rows([r for s in slices for r in s.get("insights", [])], lambda r: r["id"])
    insights.sort(key=lambda r: (0 if r.get("type") == "self" else 1, 0 if "Cloud9" in r.get("team", "") else 1))
    insights = insights[:32]

    denom_index = {(r["team"], r["map"], r["side"]): r["rounds"] for r in round_scan.get("teamSideRounds", [])}
    updated = _recompute_insight_denominators(insights, denom_index)

    # Team directory: round-scan teams first, then anything referenced by the slices.
    team_matches: dict[str, int] = defaultdict(int)
    team_maps: dict[str, set[str]] = defaultdict(set)
    team_opps: dict[str, Counter[str]] = defaultdict(Counter)
    team_weight: Counter[str] = Counter()
    for t in round_scan.get("teams", []):
        team_matches[t["team"]] = max(team_matches[t["team"]], t.get("matches", 0))
        team_maps[t["team"]].update(t.get("maps", []))
        for o in t.get("opponents", []):
            team_opps[t["team"]][o["opponent"]] += o.get("matches", 1)
    for r in utility:
        if r["kind"] != "cast":
            continue
        for t, o in ((r["team"], r["opponent"]), (r["opponent"], r["team"])):
            if not t or t == "unknown":
                continue
            team_matches[t] = max(team_matches[t], r.get("matches", 0))
            team_maps[t].add(r["map"])
            team_opps[t][o] += r.get("casts", 0)
            team_weight[t] += r.get("casts", 0)
    for r in op_heat:
        for t, o in ((r["team"], r["opponent"]), (r["opponent"], r["team"])):
            if not t or t == "unknown":
                continue
            team_matches[t] = max(team_matches[t], r.get("matches", 0))
            team_maps[t].add(r["map"])
            team_opps[t][o] += r.get("samples", 0)
            team_weight[t] += r.get("samples", 0)
    for r in op_buy:
        team_maps[r["team"]].add(r["map"])
        team_weight[r["team"]] += r.get("possessionRounds", 0)

    teams = []
    for t in set(list(team_matches) + list(team_maps) + list(team_opps)):
        if t in ("unknown", "", None):
            continue
        teams.append(
            {
                "team": t,
                "matches": team_matches[t],
                "maps": sorted(team_maps[t]),
                "opponents": [{"opponent": o, "matches": n} for o, n in team_opps[t].most_common(16)],
                "weight": team_weight[t],
            }
        )

    def sort_key(t: dict[str, Any]):
        if t["team"] == "Cloud9":
            return (0, 0, 0, 0)
        if t["team"] == "Cloud9 GC":
            return (0, 1, 0, 0)
        return (1, -t["matches"], -t["weight"], t["team"])

    teams.sort(key=sort_key)
    for t in teams:
        t.pop("weight", None)

    maps = dict(base.get("maps", {}))
    for m, bounds in round_scan.get("mapBounds", {}).items():
        maps.setdefault(m, bounds)

    bundle = {
        "generatedAt": base.get("generatedAt"),
        "assembledAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "source": "Official GRID esports data (hackathon starter) — aggregate counts only",
        "selection": "All VALORANT series in the official GRID starter corpus, with a dedicated Cloud9 self-scout slice",
        "coverage": coverage or base.get("coverage"),
        "cloud9Coverage": cloud9_coverage or (c9_slice or {}).get("coverage") or base.get("coverage"),
        "denominatorCoverage": denominator_coverage,
        "maps": maps,
        "mapMeta": {m: meta_for(m) for m in maps},
        "utility": utility,
        "operatorHeat": op_heat,
        "operatorBuy": op_buy,
        "operatorHandoffs": op_hand,
        "insights": insights,
        "teamSideRounds": round_scan.get("teamSideRounds", []),
        "teams": teams,
        "note": (
            (base.get("note") or "")
            + " Cloud9 slice rebuilt over all Cloud9 series. No raw GRID events, player IDs or match IDs are redistributed; "
            "only aggregate counts and zone bins are committed."
        ),
        "_etl": {
            "aggregateFiles": [p.name for p in aggregate_paths],
            "roundScan": {"series": round_scan.get("series"), "rounds": round_scan.get("rounds"), "teamSideRows": len(round_scan.get("teamSideRounds", []))},
            "insightDenominatorsUpdated": updated,
        },
    }
    return bundle


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the committed official-GRID aggregate bundle.")
    parser.add_argument("--starter-dir", type=Path, help="Official GRID starter corpus root (contains val/series.csv).")
    parser.add_argument("--aggregates", type=Path, nargs="+", required=True, help="Aggregate slice JSON files (first = corpus-wide, optional Cloud9 slice).")
    parser.add_argument("--output", type=Path, required=True, help="Destination bundle path.")
    parser.add_argument("--denominators-cache", type=Path, help="JSON file with a previous round scan (or where to write one).")
    parser.add_argument("--team-filter", default=None, help="Only scan series containing this team (fast subset scan).")
    args = parser.parse_args(argv)

    if args.denominators_cache and args.denominators_cache.exists() and not args.starter_dir:
        round_scan = json.loads(args.denominators_cache.read_text(encoding="utf-8"))
        print(f"Round scan: cache {args.denominators_cache} ({round_scan.get('series')} series, {round_scan.get('rounds')} rounds)")
    else:
        if not args.starter_dir:
            parser.error("--starter-dir is required unless --denominators-cache already exists")
        print(f"Scanning round denominators from {args.starter_dir} …")
        round_scan = scan_round_denominators(args.starter_dir, team_filter=args.team_filter)
        if args.denominators_cache:
            args.denominators_cache.write_text(json.dumps(round_scan, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"Round scan: {round_scan['series']} series, {round_scan['rounds']} rounds, {len(round_scan['teamSideRounds'])} team-map-side rows")

    denom_cov = "cloud9_subset" if args.team_filter else "full"
    bundle = assemble_bundle(args.aggregates, round_scan, denominator_coverage=denom_cov)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(bundle, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(
        f"Wrote {args.output} ({args.output.stat().st_size / 1024:.0f} KB) · utility {len(bundle['utility'])} · "
        f"operatorHeat {len(bundle['operatorHeat'])} · operatorBuy {len(bundle['operatorBuy'])} · "
        f"insights {len(bundle['insights'])} · teams {len(bundle['teams'])} · denominators {denom_cov} "
        f"(insights updated: {bundle['_etl']['insightDenominatorsUpdated']})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
