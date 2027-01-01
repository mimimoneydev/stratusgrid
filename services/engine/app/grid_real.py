"""Official GRID aggregate scouting service.

Loads the committed aggregate-only bundle built from the official GRID
hackathon starter corpus (857 series, 42,607 rounds) plus a dedicated Cloud9
slice (28 series, 1,404 rounds). No raw events, player IDs or match IDs are
redistributed — only counts, bins, zones and curated/deterministic insights.

This module powers the real-data GRID Scouting workspace:
  * Utility Placement & Ability Analysis (cast origin + inferred landing)
  * Operator Tendency & Sniper Profiler (possession, holders, handoffs, timing, depth)
  * Self-scouting and opponent insight cards with Wilson confidence intervals
  * Grounded real-data analyst (optional LLM rewrite, deterministic fallback)
"""

from __future__ import annotations

import json
import math
import os
import re
import time
from statistics import median
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from typing import Any

import httpx

REPO_ROOT = Path(__file__).resolve().parents[3]
GRID_BUNDLE_PATH = Path(os.getenv("STRATUSGRID_GRID_BUNDLE", str(REPO_ROOT / "data" / "real" / "grid_scouting.json")))

CATEGORY_ORDER = ["placeable", "recon", "smoke", "stall", "flash"]
CATEGORY_LABELS = {
    "placeable": "Placeable utility",
    "recon": "Recon",
    "smoke": "Smokes",
    "stall": "Reactive stall",
    "flash": "Flashes",
}
BUCKET_ORDER = ["0-20s", "20-40s", "40s+"]
SIDE_LABELS = {"attacker": "Attack", "defender": "Defense"}
TIMING_HINTS = {"0-20s": "8–12s", "20-40s": "22–28s", "40s+": "after 40s"}


# ---------------------------------------------------------------------------
# Small stats helpers
# ---------------------------------------------------------------------------


def wilson(successes: int, trials: int, z: float = 1.96) -> tuple[float, float]:
    if trials <= 0:
        return 0.0, 0.0
    p = max(0.0, min(1.0, successes / trials))
    denom = 1 + z * z / trials
    centre = (p + z * z / (2 * trials)) / denom
    margin = z * math.sqrt(p * (1 - p) / trials + z * z / (4 * trials * trials)) / denom
    return max(0.0, centre - margin), min(1.0, centre + margin)


def _pct(value: float) -> str:
    return f"{round(value * 100)}%"


def _round3(value: float) -> float:
    return round(float(value), 3)


# ---------------------------------------------------------------------------
# Bundle loading and enrichment
# ---------------------------------------------------------------------------


@lru_cache(maxsize=1)
def load_bundle() -> dict[str, Any]:
    raw = json.loads(GRID_BUNDLE_PATH.read_text(encoding="utf-8"))
    _enrich_bundle(raw)
    return raw


def reload_bundle() -> dict[str, Any]:
    load_bundle.cache_clear()
    return load_bundle()


def _enrich_bundle(bundle: dict[str, Any]) -> None:
    if bundle.get("_enriched"):
        return
    utility = bundle["utility"]
    label_to_ability: dict[str, str] = {}
    for row in utility:
        if row.get("abilityLabel"):
            label_to_ability.setdefault(row["abilityLabel"], row["ability"])
    # Agent lookup for utility groups (topAgent from the aggregate row).
    agent_lookup: dict[tuple[str, str, str, str], str] = {}
    for row in utility:
        agent = row.get("topAgent")
        if agent and agent != "unknown":
            agent_lookup.setdefault((row["team"], row["map"], row["ability"], row["category"]), agent)
    callouts = {m: meta.get("callouts", []) for m, meta in bundle.get("mapMeta", {}).items()}

    for ins in bundle.get("insights", []):
        team = ins.get("team", "")
        map_name = ins.get("map", "")
        title = ins.get("title", "")
        statement = ins.get("statement", "")
        ins["scope"] = "self" if team.startswith("Cloud9") else "opponent"
        ins["mapLabel"] = bundle.get("mapMeta", {}).get(map_name, {}).get("label", map_name.title())
        side_match = re.search(r"its (attacker|defender) rounds", statement) or re.search(r"of (attacker|defender) rounds", statement)
        ins["side"] = side_match.group(1) if side_match else None
        ability = None
        if "Sniper possession" in title:
            ability = "operator"
            ins["category"] = "operator"
            m = re.search(r"Sniper possession · ([^·]+) ·", title)
            ins["player"] = m.group(1).strip() if m else None
        elif "Sniper damage zone" in title:
            ability = "operator"
            ins["category"] = "operator"
        else:
            m = re.match(r"(.+?) tendency ·", title)
            if m:
                ability = label_to_ability.get(m.group(1).strip())
                if ability is None:
                    ability = m.group(1).strip().lower().replace(" ", "-")
        ins["ability"] = ability
        ins["agent"] = agent_lookup.get((team, map_name, ability or "", ins.get("category", ""))) if ability else None
        ins["heat"] = ins.get("heat") or []
        ins["evidence"] = ins.get("evidence") or {}
        ins["curated"] = True
        # Ensure numeric evidence fields have safe defaults for UI rendering.
        ev = ins["evidence"]
        ev.setdefault("rounds", 0)
        ev.setdefault("matches", 0)
        ev.setdefault("denominator", 0)
        ev.setdefault("ci", [0.0, 0.0])
        ins["zone"] = ins.get("zone") or _zone_for(callouts.get(map_name, []), ins["heat"][0]["bx"], ins["heat"][0]["by"]) if ins["heat"] else ins.get("zone") or "round start"

    bundle["teamSideRoundIndex"] = {
        (row["team"], row["map"], row["side"]): int(row["rounds"]) for row in bundle.get("teamSideRounds", [])
    }
    bundle["abilityLabels"] = {row["ability"]: row["abilityLabel"] for row in utility if row.get("ability")}
    bundle["_enriched"] = True


def _zone_for(callouts: list[dict[str, Any]], bx: int, by: int, bins: int = 12) -> str:
    if not callouts:
        return f"cell {bx},{by}"
    x = (bx + 0.5) / bins
    y = (by + 0.5) / bins
    best = min(callouts, key=lambda c: (c["x"] - x) ** 2 + (c["y"] - y) ** 2)
    return str(best["name"])


def _zone(bundle: dict[str, Any], map_name: str, bx: int, by: int) -> str:
    meta = bundle.get("mapMeta", {}).get(map_name, {})
    return _zone_for(meta.get("callouts", []), bx, by)


def _denominator(bundle: dict[str, Any], team: str, map_name: str, side: str | None) -> int | None:
    if not side:
        return None
    return bundle.get("teamSideRoundIndex", {}).get((team, map_name, side))


# ---------------------------------------------------------------------------
# Overview & filters
# ---------------------------------------------------------------------------


def get_overview() -> dict[str, Any]:
    b = load_bundle()
    utility = b["utility"]
    op_heat = b["operatorHeat"]
    op_buy = b["operatorBuy"]
    teams = b.get("teams", [])
    abilities = sorted(
        {(r["ability"], r["abilityLabel"], r["category"]) for r in utility if r.get("kind") == "cast"},
        key=lambda x: (CATEGORY_ORDER.index(x[2]) if x[2] in CATEGORY_ORDER else 99, x[1]),
    )
    agents = sorted({r.get("topAgent") for r in utility if r.get("topAgent") and r.get("topAgent") != "unknown"})
    players = sorted({r["player"] for r in op_buy if r.get("player")})
    maps = [
        {
            "id": mid,
            "label": b["mapMeta"].get(mid, {}).get("label", mid.title()),
            "bounds": bounds,
            "meta": b["mapMeta"].get(mid, {}),
        }
        for mid, bounds in sorted(b.get("maps", {}).items(), key=lambda kv: b["mapMeta"].get(kv[0], {}).get("label", kv[0]))
    ]
    return {
        "generatedAt": b.get("generatedAt"),
        "assembledAt": b.get("assembledAt"),
        "source": b.get("source"),
        "selection": b.get("selection"),
        "note": b.get("note"),
        "coverage": b.get("coverage"),
        "cloud9Coverage": b.get("cloud9Coverage"),
        "denominatorCoverage": b.get("denominatorCoverage"),
        "maps": maps,
        "teams": teams,
        "categories": [
            {"id": cid, "label": CATEGORY_LABELS[cid], "abilityCount": len({a for a, _, c in abilities if c == cid})}
            for cid in CATEGORY_ORDER
        ],
        "abilities": [{"id": a, "label": label, "category": c} for a, label, c in abilities],
        "agents": agents,
        "players": players,
        "buckets": BUCKET_ORDER,
        "counts": {
            "utilityRows": len(utility),
            "castRows": sum(1 for r in utility if r.get("kind") == "cast"),
            "landingRows": sum(1 for r in utility if r.get("kind") == "landing"),
            "operatorHeatRows": len(op_heat),
            "operatorBuyRows": len(op_buy),
            "handoffRows": len(b.get("operatorHandoffs", [])),
            "insights": len(b.get("insights", [])),
            "teamSideRounds": len(b.get("teamSideRounds", [])),
            "teams": len(teams),
        },
    }


def get_scouting_bundle() -> dict[str, Any]:
    b = load_bundle()
    return {k: v for k, v in b.items() if not k.startswith("_") and k != "teamSideRoundIndex"}


# ---------------------------------------------------------------------------
# Utility placement query
# ---------------------------------------------------------------------------


def query_utility(
    team: str | None = None,
    opponent: str | None = None,
    map_name: str | None = None,
    side: str | None = None,
    category: str | None = None,
    ability: str | None = None,
    bucket: str | None = None,
    agent: str | None = None,
    kind: str = "cast",
) -> dict[str, Any]:
    b = load_bundle()
    rows = [
        r
        for r in b["utility"]
        if r.get("kind") == kind
        and (not team or r["team"] == team)
        and (not opponent or r["opponent"] == opponent)
        and (not map_name or r["map"] == map_name)
        and (not side or r["side"] == side)
        and (not category or r["category"] == category)
        and (not ability or r["ability"] == ability)
        and (not bucket or r["bucket"] == bucket)
        and (not agent or r.get("topAgent") == agent)
    ]
    if not opponent:
        # Rows are stored per opponent. Without an opponent filter, merge them into
        # team-level rows: casts and landing estimates add up, rounds and matches
        # take the maximum (distinct rounds are not additive across opponents).
        merged: dict[tuple, dict[str, Any]] = {}
        for r in rows:
            key = (r["map"], r["side"], r["ability"], r["bucket"], r["bx"], r["by"])
            cur = merged.get(key)
            if cur is None:
                merged[key] = dict(r)
                continue
            cur["casts"] += r["casts"]
            cur["rounds"] = max(cur["rounds"], r["rounds"])
            cur["matches"] = max(cur["matches"], r["matches"])
            cur["landingEstimates"] = cur.get("landingEstimates", 0) + r.get("landingEstimates", 0)
            if cur.get("opponent") != r.get("opponent"):
                cur["opponent"] = "multiple"
            if not cur.get("topAgent") and r.get("topAgent"):
                cur["topAgent"] = r["topAgent"]
        rows = list(merged.values())
    else:
        rows = [dict(r) for r in rows]
    # Enrich with zone, callout, denominator, share, CI.
    for r in rows:
        r["zone"] = _zone(b, r["map"], r["bx"], r["by"])
        denom = _denominator(b, r["team"], r["map"], r["side"])
        r["denominator"] = denom
        if denom and denom > 0:
            low, high = wilson(r["rounds"], denom)
            r["share"] = _round3(r["rounds"] / denom)
            r["ci"] = [_round3(low), _round3(high)]
        else:
            r["share"] = None
            r["ci"] = None
    rows.sort(key=lambda r: (-r["casts"], -r["rounds"], r["zone"]))
    # Zone aggregation (sum casts; rounds are not additive across bins, so use best row rounds per zone).
    zones: dict[str, dict[str, Any]] = {}
    for r in rows:
        z = zones.setdefault(r["zone"], {"zone": r["zone"], "casts": 0, "rounds": 0, "matches": 0, "rows": 0, "weighted_bx": 0.0, "weighted_by": 0.0, "abilities": Counter()})
        z["casts"] += r["casts"]
        z["rounds"] = max(z["rounds"], r["rounds"])
        z["matches"] = max(z["matches"], r["matches"])
        z["rows"] += 1
        z["weighted_bx"] += r["bx"] * r["casts"]
        z["weighted_by"] += r["by"] * r["casts"]
        z["abilities"][r["abilityLabel"]] += r["casts"]
    zone_rows = []
    total_casts = sum(r["casts"] for r in rows) or 1
    for z in zones.values():
        z["share"] = _round3(z["casts"] / total_casts)
        z["bx"] = round(z["weighted_bx"] / z["casts"], 2) if z["casts"] else 0
        z["by"] = round(z["weighted_by"] / z["casts"], 2) if z["casts"] else 0
        z["topAbility"] = z["abilities"].most_common(1)[0][0] if z["abilities"] else None
        z["abilities"] = dict(z["abilities"])
        zone_rows.append(z)
    zone_rows.sort(key=lambda z: (-z["casts"], z["zone"]))

    # Ability summary within the current slice.
    ability_summary: dict[str, dict[str, Any]] = {}
    for r in rows:
        a = ability_summary.setdefault(r["ability"], {"ability": r["ability"], "abilityLabel": r["abilityLabel"], "category": r["category"], "casts": 0, "rounds": 0, "matches": 0, "topAgent": r.get("topAgent"), "landingEstimates": 0})
        a["casts"] += r["casts"]
        a["rounds"] = max(a["rounds"], r["rounds"])
        a["matches"] = max(a["matches"], r["matches"])
        a["landingEstimates"] += r.get("landingEstimates", 0)
    ability_rows = sorted(ability_summary.values(), key=lambda a: (-a["casts"], a["abilityLabel"]))
    for a in ability_rows:
        a["share"] = _round3(a["casts"] / total_casts)

    return {
        "kind": kind,
        "count": len(rows),
        "rows": rows,
        "zones": zone_rows,
        "abilities": ability_rows,
        "totals": {
            "casts": sum(r["casts"] for r in rows),
            "roundsWithCast": max((r["rounds"] for r in rows), default=0),
            "matches": max((r["matches"] for r in rows), default=0),
            "landingEstimates": sum(r.get("landingEstimates", 0) for r in rows if kind == "cast"),
        },
        "filters": {"team": team, "opponent": opponent, "map": map_name, "side": side, "category": category, "ability": ability, "bucket": bucket, "agent": agent, "kind": kind},
        "note": b.get("note"),
    }


# ---------------------------------------------------------------------------
# Operator / sniper profiler
# ---------------------------------------------------------------------------


def query_operator(
    team: str | None = None,
    opponent: str | None = None,
    map_name: str | None = None,
    side: str | None = None,
    player: str | None = None,
    bucket: str | None = None,
) -> dict[str, Any]:
    b = load_bundle()
    heat = [
        dict(r)
        for r in b["operatorHeat"]
        if (not team or r["team"] == team)
        and (not opponent or r["opponent"] == opponent)
        and (not map_name or r["map"] == map_name)
        and (not side or r["side"] == side)
        and (not player or r["player"] == player)
        and (not bucket or r["bucket"] == bucket)
    ]
    for r in heat:
        r["zone"] = _zone(b, r["map"], r["bx"], r["by"])
        r["depth"] = "forward" if r["by"] >= 6 else "deep"

    buy = [
        dict(r)
        for r in b["operatorBuy"]
        if (not team or r["team"] == team)
        and (not map_name or r["map"] == map_name)
        and (not side or r["side"] == side)
        and (not player or r["player"] == player)
    ]
    for r in buy:
        low, high = wilson(r["possessionRounds"], r["roundsPlayed"])
        r["ci"] = [_round3(low), _round3(high)]
        r["shareLabel"] = _pct(r["buyRate"])

    handoffs = [
        dict(r)
        for r in b.get("operatorHandoffs", [])
        if (not team or r["team"] == team) and (not map_name or r["map"] == map_name)
    ]

    # If a map is selected, holders can also be ranked by heat evidence (players with damage events).
    player_samples = Counter()
    player_rounds: dict[str, int] = defaultdict(int)
    player_matches: dict[str, int] = defaultdict(int)
    for r in heat:
        player_samples[r["player"]] += r["samples"]
        player_rounds[r["player"]] = max(player_rounds[r["player"]], r["rounds"])
        player_matches[r["player"]] = max(player_matches[r["player"]], r["matches"])
    buy_by_player: dict[str, dict[str, Any]] = {}
    for r in buy:
        cur = buy_by_player.setdefault(r["player"], {"player": r["player"], "possessionRounds": 0, "roundsPlayed": 0, "maps": set(), "sides": set(), "bestMap": r["map"], "bestBuyRate": 0.0})
        cur["possessionRounds"] += r["possessionRounds"]
        cur["roundsPlayed"] += r["roundsPlayed"]
        cur["maps"].add(r["map"])
        cur["sides"].add(r["side"])
        if r["buyRate"] > cur["bestBuyRate"]:
            cur["bestBuyRate"] = r["buyRate"]
            cur["bestMap"] = r["map"]
    holders = []
    for p in sorted(set(list(buy_by_player) + list(player_samples)), key=lambda x: (-buy_by_player.get(x, {}).get("possessionRounds", 0), -player_samples.get(x, 0))):
        row = buy_by_player.get(p)
        if row:
            low, high = wilson(row["possessionRounds"], row["roundsPlayed"])
            holders.append({
                "player": p,
                "possessionRounds": row["possessionRounds"],
                "roundsPlayed": row["roundsPlayed"],
                "buyRate": _round3(row["possessionRounds"] / row["roundsPlayed"]) if row["roundsPlayed"] else 0.0,
                "ci": [_round3(low), _round3(high)],
                "bestMap": row["bestMap"],
                "bestMapBuyRate": _round3(row["bestBuyRate"]),
                "maps": sorted(row["maps"]),
                "sides": sorted(row["sides"]),
                "damageSamples": player_samples.get(p, 0),
                "damageRounds": player_rounds.get(p, 0),
                "damageMatches": player_matches.get(p, 0),
            })
        else:
            holders.append({
                "player": p,
                "possessionRounds": 0,
                "roundsPlayed": 0,
                "buyRate": None,
                "ci": None,
                "bestMap": None,
                "bestMapBuyRate": None,
                "maps": [],
                "sides": [],
                "damageSamples": player_samples.get(p, 0),
                "damageRounds": player_rounds.get(p, 0),
                "damageMatches": player_matches.get(p, 0),
            })

    # Timing distribution.
    timing_samples = Counter()
    timing_rounds: dict[str, int] = defaultdict(int)
    for r in heat:
        timing_samples[r["bucket"]] += r["samples"]
        timing_rounds[r["bucket"]] = max(timing_rounds[r["bucket"]], r["rounds"])
    total_samples = sum(timing_samples.values()) or 1
    timing = [
        {"bucket": bk, "samples": timing_samples.get(bk, 0), "rounds": timing_rounds.get(bk, 0), "share": _round3(timing_samples.get(bk, 0) / total_samples)}
        for bk in BUCKET_ORDER
    ]

    # Setup depth: forward = lower half of the normalized map (toward attacker side), deep = upper half.
    depth_samples = Counter()
    depth_rounds: dict[str, int] = defaultdict(int)
    for r in heat:
        depth_samples[r["depth"]] += r["samples"]
        depth_rounds[r["depth"]] = max(depth_rounds[r["depth"]], r["rounds"])
    setup_depth = [
        {"depth": d, "label": "Forward setup" if d == "forward" else "Deep / passive setup", "samples": depth_samples.get(d, 0), "rounds": depth_rounds.get(d, 0), "share": _round3(depth_samples.get(d, 0) / total_samples)}
        for d in ("forward", "deep")
    ]

    # Top zones.
    zones: dict[str, dict[str, Any]] = {}
    for r in heat:
        z = zones.setdefault(r["zone"], {"zone": r["zone"], "samples": 0, "rounds": 0, "matches": 0, "bx": 0.0, "by": 0.0, "players": Counter()})
        z["samples"] += r["samples"]
        z["rounds"] = max(z["rounds"], r["rounds"])
        z["matches"] = max(z["matches"], r["matches"])
        z["bx"] += r["bx"] * r["samples"]
        z["by"] += r["by"] * r["samples"]
        z["players"][r["player"]] += r["samples"]
    zone_rows = []
    for z in zones.values():
        if z["samples"]:
            z["bx"] = round(z["bx"] / z["samples"], 2)
            z["by"] = round(z["by"] / z["samples"], 2)
        low, high = wilson(z["samples"], total_samples)
        z["share"] = _round3(z["samples"] / total_samples)
        z["ci"] = [_round3(low), _round3(high)]
        z["topPlayer"] = z["players"].most_common(1)[0][0] if z["players"] else None
        z["players"] = dict(z["players"])
        zone_rows.append(z)
    zone_rows.sort(key=lambda z: (-z["samples"], z["zone"]))

    # Handoff rate per team/map.
    handoff_total = sum(h["changes"] for h in handoffs)
    handoff_rows = sorted(handoffs, key=lambda h: -h["changes"])

    return {
        "heat": sorted(heat, key=lambda r: (-r["samples"], -r["rounds"])),
        "buy": sorted(buy, key=lambda r: (-r["possessionRounds"], -r["buyRate"])),
        "holders": holders[:16],
        "handoffs": handoff_rows,
        "handoffTotal": handoff_total,
        "timing": timing,
        "setupDepth": setup_depth,
        "zones": zone_rows,
        "totals": {
            "samples": sum(r["samples"] for r in heat),
            "rounds": max((r["rounds"] for r in heat), default=0),
            "matches": max((r["matches"] for r in heat), default=0),
            "possessionRounds": sum(r["possessionRounds"] for r in buy),
            "roundsPlayed": sum(r["roundsPlayed"] for r in buy),
            "holders": len({r["player"] for r in buy}),
        },
        "filters": {"team": team, "opponent": opponent, "map": map_name, "side": side, "player": player, "bucket": bucket},
    }


# ---------------------------------------------------------------------------
# Insights (curated + deterministic fallback)
# ---------------------------------------------------------------------------


def _counter_text(category: str, zone: str, bucket: str, side: str | None, agent: str | None, handoff: int = 0, self_scout: bool = False) -> str:
    timing = TIMING_HINTS.get(bucket, "the utility window")
    sentinel = (agent or "").lower() in {"cypher", "killjoy", "chamber", "vyse", "deadlock", "sage"}
    if self_scout:
        if category == "operator":
            return f"Cloud9's sniper pattern through {zone} is readable. Expect a smoke and double flash at {timing}; vary the angle or hold a late rotate instead of repeating the setup."
        return f"Cloud9's {agent or 'utility'} pattern at {zone} is predictable. Opponents can burn it with flash or recon at {timing}; vary the timing or add a fake before the next match."
    if category == "placeable":
        if sentinel:
            return f"The {agent or 'Sentinel'} setup favours {zone}. Cloud9 should burn it with a flash or recon at {timing}, then cross as a two-player pair; never send a lone player into the cleared line."
        if side == "defender":
            return f"They anchor {zone} early on defense. Delay the hit until {timing}, clear the utility first, then execute with a two-player trade toward site."
        return f"They place utility into {zone} on attack. Hold an off-angle, smoke the line once it is spent, and rotate only after the first contact is confirmed."
    if category == "operator":
        if handoff > 2:
            return f"The sniper role shifts between holders ({handoff} handoffs). Do not target one player: smoke {zone} early, double-flash at {timing}, and force repeated repositioning."
        if side == "attacker":
            return f"Their sniper favours {zone} while attacking. Smoke {zone} at round start, double-flash at {timing}, and deny the opening pick before committing to site."
        return f"Their sniper favours {zone} on defense. Smoke the angle at {timing}, double-flash, and avoid dry peeks into the established line."
    if category == "recon":
        return f"Do not repeat the same cross into {zone}; smoke the info line at {timing} or rotate after the first ping."
    if category == "smoke":
        return f"Either fight before the smoke settles at {timing} or force a late rotate through {zone}."
    if category == "flash":
        return f"Pre-aim the flash line from {zone}, play off sound cues, and keep a trade partner within flash range."
    return f"Delay {timing} by five seconds, burn the stall in {zone} with utility, then re-clear."


def _dynamic_insights(team: str, map_name: str | None, limit: int = 6) -> list[dict[str, Any]]:
    b = load_bundle()
    out: list[dict[str, Any]] = []
    is_self = team.startswith("Cloud9")
    # --- utility cards ---
    cast_rows = [r for r in b["utility"] if r["kind"] == "cast" and r["team"] == team and (not map_name or r["map"] == map_name)]
    grouped: dict[tuple, dict[str, Any]] = {}
    for r in cast_rows:
        zone = _zone(b, r["map"], r["bx"], r["by"])
        key = (r["map"], r["side"], r["ability"], r["category"], r["bucket"], zone)
        g = grouped.setdefault(key, {"map": r["map"], "side": r["side"], "ability": r["ability"], "abilityLabel": r["abilityLabel"], "category": r["category"], "bucket": r["bucket"], "zone": zone, "casts": 0, "rounds": 0, "matches": 0, "topAgent": r.get("topAgent"), "bx": 0.0, "by": 0.0})
        g["casts"] += r["casts"]
        g["rounds"] = max(g["rounds"], r["rounds"])
        g["matches"] = max(g["matches"], r["matches"])
        g["bx"] += r["bx"] * r["casts"]
        g["by"] += r["by"] * r["casts"]
    grouped_rows = []
    for g in grouped.values():
        g["bx"] = round(g["bx"] / max(1, g["casts"]), 2)
        g["by"] = round(g["by"] / max(1, g["casts"]), 2)
        grouped_rows.append(g)
    priority = {"placeable": 4, "operator": 3, "recon": 2, "stall": 2, "smoke": 1, "flash": 1}
    grouped_rows.sort(key=lambda g: (-priority.get(g["category"], 1), -g["casts"], -g["rounds"]))
    for g in grouped_rows[: max(1, limit - 2)]:
        denom = _denominator(b, team, g["map"], g["side"])
        if denom and denom > 0 and g["rounds"] <= denom:
            low, high = wilson(g["rounds"], denom)
            share_txt = f" in {_pct(g['rounds'] / denom)} of its {g['side']} rounds"
            ci = [_round3(low), _round3(high)]
            pct_txt = f"; 95% CI {_pct(low)}–{_pct(high)}"
            denominator = denom
        else:
            share_txt = ""
            ci = [0.0, 0.0]
            pct_txt = ""
            denominator = 0
        label = b["abilityLabels"].get(g["ability"], g["abilityLabel"])
        out.append({
            "id": f"dyn-utility-{team}-{g['map']}-{g['ability']}-{g['bucket']}-{g['zone']}".replace(" ", "_"),
            "type": "self" if is_self else "utility",
            "scope": "self" if is_self else "opponent",
            "team": team,
            "opponent": "multiple",
            "map": g["map"],
            "mapLabel": b["mapMeta"].get(g["map"], {}).get("label", g["map"].title()),
            "title": f"{label} tendency · {g['map']} · {g['bucket']}",
            "statement": f"{team} casts {label} toward {g['zone']} on {g['map']} during {g['bucket']}{share_txt} (n={g['rounds']} rounds across {g['matches']} matches{pct_txt}).",
            "evidence": {"casts": g["casts"], "rounds": g["rounds"], "matches": g["matches"], "denominator": denominator, "ci": ci},
            "counter": _counter_text(g["category"], g["zone"], g["bucket"], g["side"], g.get("topAgent"), self_scout=is_self),
            "zone": g["zone"],
            "bucket": g["bucket"],
            "category": g["category"],
            "ability": g["ability"],
            "abilityLabel": label,
            "side": g["side"],
            "agent": g.get("topAgent"),
            "heat": [{"bx": int(round(g["bx"])), "by": int(round(g["by"])), "weight": g["casts"]}],
            "curated": False,
        })
    # --- operator possession cards ---
    buys = [r for r in b["operatorBuy"] if r["team"] == team and (not map_name or r["map"] == map_name)]
    buys.sort(key=lambda r: (-r["possessionRounds"], -r["buyRate"]))
    for r in buys[:2]:
        low, high = wilson(r["possessionRounds"], r["roundsPlayed"])
        out.append({
            "id": f"dyn-buy-{team}-{r['player']}-{r['map']}-{r['side']}".replace(" ", "_"),
            "type": "self" if is_self else "operator",
            "scope": "self" if is_self else "opponent",
            "team": team,
            "opponent": "multiple",
            "map": r["map"],
            "mapLabel": b["mapMeta"].get(r["map"], {}).get("label", r["map"].title()),
            "title": f"Sniper possession · {r['player']} · {r['map']}",
            "statement": f"{r['player']} started {_pct(r['buyRate'])} of {r['side']} rounds on {r['map']} with a high-impact sniper (n={r['possessionRounds']}/{r['roundsPlayed']} rounds; 95% CI {_pct(low)}–{_pct(high)}).",
            "evidence": {"possessionRounds": r["possessionRounds"], "roundsPlayed": r["roundsPlayed"], "ci": [_round3(low), _round3(high)]},
            "counter": _counter_text("operator", "the opening angle", "0-20s", r["side"], None, self_scout=is_self),
            "zone": "round start",
            "bucket": "all",
            "category": "operator",
            "ability": "operator",
            "abilityLabel": "Sniper possession",
            "side": r["side"],
            "player": r["player"],
            "heat": [],
            "curated": False,
        })
    return out[:limit]


def get_insights(team: str | None = None, map_name: str | None = None, scope: str | None = None, limit: int = 8) -> dict[str, Any]:
    b = load_bundle()
    curated = list(b.get("insights", []))
    rows = [
        ins
        for ins in curated
        if (not team or ins.get("team") == team)
        and (not map_name or ins.get("map") == map_name)
        and (not scope or ins.get("scope") == scope)
    ]
    # If the selected team/map lacks enough curated cards, generate deterministic ones from aggregate rows.
    if team and len(rows) < min(4, limit):
        def sig(card: dict[str, Any]) -> tuple:
            return (card.get("team"), card.get("map"), card.get("ability"), card.get("bucket"), card.get("zone"), card.get("side"), card.get("category"), card.get("player"))

        existing_ids = {r["id"] for r in rows}
        existing_sigs = {sig(r) for r in rows}
        for card in _dynamic_insights(team, map_name, limit=limit):
            if card["id"] in existing_ids or sig(card) in existing_sigs:
                continue
            existing_ids.add(card["id"])
            existing_sigs.add(sig(card))
            rows.append(card)
    # If no team filter, return curated top cards (opponent first) plus Cloud9 self-scout cards.
    rows.sort(key=lambda r: (0 if r.get("type") == "self" and scope == "self" else 1, 0 if r.get("type") == "self" else 1, -(r.get("evidence", {}).get("rounds", 0) or 0)))
    return {"count": len(rows), "insights": rows[:limit], "filters": {"team": team, "map": map_name, "scope": scope}}


# ---------------------------------------------------------------------------
# Real-data grounded analyst
# ---------------------------------------------------------------------------


def _grid_citations(insights: list[dict[str, Any]], max_n: int = 4) -> list[dict[str, Any]]:
    cites: list[dict[str, Any]] = []
    for ins in insights:
        ev = ins.get("evidence", {})
        if ins.get("category") == "operator" and ev.get("possessionRounds") is not None:
            detail = f"{ins.get('player') or ins['team']} · {ins['mapLabel']} · {ev['possessionRounds']}/{ev['roundsPlayed']} rounds ({_pct(ev['possessionRounds'] / max(1, ev['roundsPlayed']))}), 95% CI {_pct(ev.get('ci', [0, 0])[0])}–{_pct(ev.get('ci', [0, 0])[1])}"
        else:
            denom = ev.get("denominator") or 0
            pct = f" = {_pct(ev.get('rounds', 0) / denom)}" if denom else ""
            ci = ev.get("ci") or [0, 0]
            detail = f"{ins['team']} · {ins['mapLabel']} · {ins.get('zone', '')} · {ev.get('rounds', 0)} rounds across {ev.get('matches', 0)} matches{pct}; 95% CI {_pct(ci[0])}–{_pct(ci[1])}"
        cites.append({"label": f"[{ins['team']} · {ins['mapLabel']}]", "detail": detail, "kind": ins.get("category", "utility")})
    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    for c in cites:
        if c["label"] + c["detail"] in seen:
            continue
        seen.add(c["label"] + c["detail"])
        unique.append(c)
    return unique[:max_n]


def _grid_llm_rewrite(question: str, evidence: dict[str, Any]) -> str | None:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        return None
    base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    system = (
        "You are StratusGrid's grounded VALORANT scouting analyst for Cloud9 coaches. "
        "Use ONLY the EVIDENCE JSON. Never invent teams, players, maps, rounds, or statistics. "
        "Always include the sample size (rounds/matches) and confidence interval when citing a tendency. "
        "Return a compact markdown brief: bold headline, 3–5 bullets, and one bold Coaching action. Max 190 words."
    )
    try:
        res = httpx.post(
            f"{base_url}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={"model": model, "temperature": 0.2, "max_tokens": 420, "messages": [{"role": "system", "content": system}, {"role": "user", "content": json.dumps({"question": question, "evidence": evidence}, default=str)[:12000]}]},
            timeout=12.0,
        )
        res.raise_for_status()
        text = res.json()["choices"][0]["message"]["content"].strip()
        return text or None
    except Exception:
        return None


def grid_analyst_query(question: str, team: str | None = None, map_name: str | None = None) -> dict[str, Any]:
    started = time.perf_counter()
    b = load_bundle()
    q = question.lower()
    map_hint = map_name
    if not map_hint:
        for mid in b.get("mapMeta", {}):
            if mid in q:
                map_hint = mid
                break
    intent = "overview"
    # Order matters: an explicit counter question about Cloud9 must not be read as
    # a self-scout question just because it contains "Cloud9".
    if any(k in q for k in ["counter", "how do we", "how should cloud9", "how should we", "beat", "stop", "play against", "exploit", "punish", "what if"]):
        intent = "counter"
    elif any(k in q for k in ["self", "cloud9", "predictable", "our ", "ourselves"]):
        intent = "self"
    elif any(k in q for k in ["operator", "sniper", "awp", "possession", "handoff", "hold", "setup depth"]):
        intent = "operator"
    elif any(k in q for k in ["trapwire", "turret", "alarm", "placeable", "utility", "setup", "smoke", "recon", "flash", "stall"]):
        intent = "utility"

    # Resolve the subject team: an explicitly named non-Cloud9 team wins; then a
    # named sniper / player (resolved through their buy rows); then "our / Cloud9"
    # cues. A counter question about Cloud9 targets the opponent being countered.
    named_teams = sorted(
        [t["team"] for t in b.get("teams", []) if len(t["team"]) >= 4],
        key=len,
        reverse=True,
    )
    mentioned = next((t for t in named_teams if t.lower() in q and not t.startswith("Cloud9")), None)
    target = team or mentioned
    if target is None:
        # Player lookup: most-possessed team for a player handle named in the question.
        player_team: dict[str, tuple[int, str]] = {}
        for row in b.get("operatorBuy", []):
            name = str(row.get("player", "")).lower()
            if len(name) < 3:
                continue
            best = player_team.get(name)
            if best is None or row.get("possessionRounds", 0) > best[0]:
                player_team[name] = (int(row.get("possessionRounds", 0)), row["team"])
        for name, (_poss, t) in sorted(player_team.items(), key=lambda kv: -kv[1][0]):
            if re.search(rf"\b{re.escape(name)}\b", q):
                target = t
                break
    if target is None:
        if ("cloud9" in q or "our " in q or "self" in q) and intent in ("operator", "utility", "self"):
            target = "Cloud9"
        else:
            target = "MIBR (2)"
    if intent == "counter" and target == "Cloud9":
        target = team if team and not team.startswith("Cloud9") else "MIBR (2)"
    # A named Cloud9 player with a non-counter question is a self-scout request.
    if intent == "self" and not target.startswith("Cloud9") and ("cloud9" in q or "our " in q) and not mentioned:
        target = "Cloud9"
    # If a map was named in the question and no explicit map was supplied, use it.
    if not map_hint:
        for mid, meta in b.get("mapMeta", {}).items():
            if mid in q or str(meta.get("label", "")).lower() in q:
                map_hint = mid
                break

    insight_res = get_insights(team=target, map_name=map_hint, limit=6)
    insights = insight_res["insights"]
    util = query_utility(team=target, map_name=map_hint, kind="cast")
    op = query_operator(team=target, map_name=map_hint)
    label = b["mapMeta"].get(map_hint, {}).get("label", map_hint.title()) if map_hint else "all maps"
    is_self = target.startswith("Cloud9")
    lines: list[str] = []
    facts: dict[str, Any] = {"team": target, "map": map_hint, "intent": intent}

    if intent == "operator":
        lines.append(f"**Sniper / Operator profile — {target} · {label}**")
        if op["holders"]:
            h = op["holders"][0]
            if h["possessionRounds"]:
                lines.append(f"- **Primary holder:** {h['player']} started **{h['possessionRounds']}/{h['roundsPlayed']}** rounds with a sniper (**{_pct(h['buyRate'])}**, 95% CI {_pct(h['ci'][0])}–{_pct(h['ci'][1])}); best map {h['bestMap']} at {_pct(h['bestMapBuyRate'])}.")
            else:
                lines.append(f"- **Primary damage threat:** {h['player']} recorded **{h['damageSamples']}** sniper damage events across {h['damageRounds']} rounds and {h['damageMatches']} matches.")
            if len(op["holders"]) > 1:
                others = ", ".join(f"{x['player']} ({x['possessionRounds']} rounds)" for x in op["holders"][1:3] if x["possessionRounds"])
                if others:
                    lines.append(f"- **Possession depth:** {others}. Handoffs: **{op['handoffTotal']}** recorded changes across {len(op['handoffs'])} team-map rows.")
        if op["totals"]["samples"]:
            top = op["zones"][0] if op["zones"] else None
            depth = {d["depth"]: d for d in op["setupDepth"]}
            lines.append(f"- **Setup locations:** {op['totals']['samples']} sniper damage events across {op['totals']['rounds']} rounds and {op['totals']['matches']} matches. Forward setup **{_pct(depth['forward']['share'])}** vs deep/passive **{_pct(depth['deep']['share'])}** (derived from heat-bin depth)." + (f" Top zone: **{top['zone']}** ({top['samples']} samples, {_pct(top['share'])})." if top else ""))
            timing_txt = ", ".join(f"{t['bucket']} {_pct(t['share'])}" for t in op["timing"] if t["samples"])
            lines.append(f"- **Timing windows:** {timing_txt}.")
        else:
            lines.append(f"- No sniper damage heat samples matched {target} on {label} in this slice. Try clearing the map or side filter.")
        lines.append("**Coaching action:** " + (op["holders"][0]["player"] + " is the primary sniper threat — " if op["holders"] and op["holders"][0]["possessionRounds"] else "") + _counter_text("operator", op["zones"][0]["zone"] if op["zones"] else "the main angle", "0-20s", op["filters"].get("side"), None, op["handoffTotal"], self_scout=is_self))
        facts["operator"] = {"holders": op["holders"][:4], "timing": op["timing"], "setupDepth": op["setupDepth"], "zones": op["zones"][:4], "handoffs": op["handoffTotal"]}
    elif intent in ("utility", "counter", "self"):
        lines.append(f"**{'Self-scout' if is_self else 'Opponent scouting'} — {target} · {label}**")
        if insights:
            for ins in insights[:3]:
                lines.append(f"- {ins['statement']}")
            top = insights[0]
            lines.append(f"**Coaching action:** {top['counter']}")
        elif util["zones"]:
            z = util["zones"][0]
            lines.append(f"- Top placement zone: **{z['zone']}** — {z['casts']} casts across {z['rounds']} rounds and {z['matches']} matches ({_pct(z['share'])} of casts in this slice).")
            lines.append(f"**Coaching action:** {_counter_text(util['rows'][0]['category'], z['zone'], util['rows'][0]['bucket'], util['rows'][0]['side'], util['rows'][0].get('topAgent'), self_scout=is_self)}")
        else:
            lines.append(f"- No tracked utility rows matched {target} on {label} with the current filters. Try another map or clear the side/category filter.")
        facts["utility"] = {"totals": util["totals"], "topZones": util["zones"][:4], "topAbilities": util["abilities"][:4]}
    else:
        lines.append(f"**Scouting brief — {target} · {label}**")
        if insights:
            for ins in insights[:2]:
                lines.append(f"- {ins['statement']}")
        if op["holders"] and op["holders"][0]["possessionRounds"]:
            h = op["holders"][0]
            lines.append(f"- **Sniper possession:** {h['player']} — {h['possessionRounds']}/{h['roundsPlayed']} rounds ({_pct(h['buyRate'])}); {op['handoffTotal']} handoff(s) recorded.")
        if op["zones"]:
            depth = {d["depth"]: d for d in op["setupDepth"]}
            lines.append(f"- **Sniper setup:** {op['zones'][0]['zone']} leads with {op['zones'][0]['samples']} damage events; forward **{_pct(depth['forward']['share'])}** vs deep **{_pct(depth['deep']['share'])}**.")
        if insights:
            lines.append(f"**Coaching action:** {insights[0]['counter']}")
        facts["utility"] = {"totals": util["totals"], "topZones": util["zones"][:3]}
        facts["operator"] = {"holders": op["holders"][:3], "zones": op["zones"][:3], "handoffs": op["handoffTotal"]}

    # Evidence-only LLM rewrite (optional).
    evidence = {"intent": intent, "team": target, "map": map_hint, "insights": insights[:4], "utility": facts.get("utility"), "operator": facts.get("operator")}
    draft = "\n".join(lines)
    answer = draft
    engine = "heuristic"
    rewritten = _grid_llm_rewrite(question, evidence)
    if rewritten:
        answer = rewritten
        engine = "llm"
    citations = _grid_citations(insights, 4)
    follow_ups = [
        f"What is {target}'s most repeated utility setup on {label}?",
        f"Where does {target}'s sniper hold and when?",
        f"How should Cloud9 counter {target} on {label}?",
        "Show me Cloud9's own predictable patterns.",
    ]
    elapsed = round((time.perf_counter() - started) * 1000, 1)
    return {
        "team": target,
        "map": map_hint,
        "question": question,
        "answer": answer,
        "citations": citations,
        "follow_ups": follow_ups,
        "engine": engine,
        "intent": intent,
        "grounded": True,
        "evidence_count": len(insights) + len(util["rows"]) + len(op["heat"]),
        "latency_ms": elapsed,
    }




# ---------------------------------------------------------------------------
# Exportable counter-strat playbook
# ---------------------------------------------------------------------------


def _ui_pct(value: float) -> str:
    """Half-up percentage, mirroring the web ``pct`` helper (``toFixed(0)``)."""
    return f"{math.floor(value * 100 + 0.5)}%"


def _team_display(team: str) -> str:
    return re.sub(r"\s*\(\d+\)$", "", team)


def _playbook_evidence(ins: dict[str, Any]) -> tuple[str, int]:
    """Evidence line + sample size, same wording as ``InsightCard.tsx::evidenceLine``."""
    ev = ins.get("evidence") or {}
    if ins.get("category") == "operator" and ev.get("possessionRounds") is not None and ev.get("roundsPlayed"):
        share = ev["possessionRounds"] / ev["roundsPlayed"]
        ci = ev.get("ci")
        ci_txt = f", 95% CI {_ui_pct(ci[0])}–{_ui_pct(ci[1])}" if ci and len(ci) == 2 else ""
        return f"{ev['possessionRounds']} of {ev['roundsPlayed']} rounds ({_ui_pct(share)}{ci_txt})", int(ev["roundsPlayed"])
    denom = ev.get("denominator") or 0
    rounds = ev.get("rounds") or 0
    if denom and rounds and rounds <= denom:
        share = _round3(rounds / denom)
        ci = ev.get("ci")
        ci = ci if ci and len(ci) == 2 and ci[1] > 0 else None
        side = ins.get("side")
        side_txt = f"{SIDE_LABELS.get(side, side).lower()} " if side else ""
        ci_txt = f", 95% CI {_ui_pct(ci[0])}–{_ui_pct(ci[1])}" if ci else ""
        return f"{rounds} of {denom} {side_txt}rounds ({_ui_pct(share)}{ci_txt})", int(denom)
    raw_n = next((ev[k] for k in ("rounds", "possessionRounds", "samples", "casts") if ev.get(k) is not None), 0)
    return f"n={raw_n} rounds · {ev.get('matches') or 0} matches · no round denominator in this slice", int(raw_n)


def _playbook_ability_label(bundle: dict[str, Any], ins: dict[str, Any]) -> str | None:
    """Ability label as the web enrichment resolves it (curated cards carry only the ability id)."""
    ability = ins.get("ability")
    if not ability:
        return ins.get("abilityLabel")
    return bundle.get("abilityLabels", {}).get(ability) or ins.get("abilityLabel") or ability.replace("-", " ")


def _playbook_so_what(ins: dict[str, Any]) -> str:
    """Plain-language sentence, mirroring ``InsightCard.tsx::soWhat``."""
    zone = ins.get("zone") or "the key angle"
    agent_raw = ins.get("agent")
    agent = agent_raw[:1].upper() + agent_raw[1:] if agent_raw else None
    bucket = ins.get("bucket")
    timing = "early in the round" if bucket == "0-20s" else "mid-round" if bucket == "20-40s" else "late in the round"
    side = "on attack" if ins.get("side") == "attacker" else "on defense" if ins.get("side") == "defender" else ""
    side_txt = f" {side}" if side else ""
    category = ins.get("category")
    if category == "operator":
        return f"Their sniper owns {zone} {timing}{side_txt}. Whoever holds it gets the first long angle for free."
    if category == "placeable":
        owner = f"{agent}'s" if agent else "Pre-placed"
        return f"{owner} setup anchors {zone} {timing}{side_txt}. You will walk into it unless it is cleared first."
    if category == "smoke":
        return f"Smoke lands on {zone} {timing}{side_txt} to cut the cross or block the plant."
    if category == "flash":
        return f"A flash comes out of {zone} {timing}{side_txt} to win the first peek."
    if category == "recon":
        return f"Recon sweeps {zone} {timing}{side_txt} to find your stack before the hit."
    return f"Stall utility drops on {zone} {timing}{side_txt} to slow your push."


def build_playbook(team: str, map_name: str | None = None) -> dict[str, Any]:
    """Deterministic Markdown counter-strat playbook for one opponent (and optional map).

    Built only from the committed aggregates: the top three Coach Mode tendencies
    (same ranking as the Step 3 blueprint), the primary sniper holder and the
    corpus coverage. No date stamp, so repeated calls are byte-identical.
    """
    b = load_bundle()
    overview = get_overview()
    coverage = overview.get("coverage") or {}
    map_label = b.get("mapMeta", {}).get(map_name, {}).get("label", map_name.title()) if map_name else "all maps"
    display = _team_display(team)
    matchup = f"Cloud9 vs {display} · {map_label}"

    # Coach Mode ranks get_insights(limit=6) and shows the top three; mirror that exactly.
    cards = get_insights(team=team, map_name=map_name, limit=6)["insights"][:3]
    tendencies: list[dict[str, Any]] = []
    for rank, ins in enumerate(cards, start=1):
        evidence_line, n = _playbook_evidence(ins)
        ability_label = _playbook_ability_label(b, ins)
        tendencies.append({
            "rank": rank,
            "label": f"{ability_label or ins.get('category')} → {ins.get('zone')}",
            "abilityLabel": ability_label,
            "zone": ins.get("zone"),
            "bucket": ins.get("bucket"),
            "side": ins.get("side"),
            "category": ins.get("category"),
            "evidenceLine": evidence_line,
            "soWhat": _playbook_so_what(ins),
            "action": ins.get("counter", ""),
            "n": n,
        })

    holders = [h for h in query_operator(team=team, map_name=map_name)["holders"] if h.get("roundsPlayed", 0) > 0]
    sniper: dict[str, Any] | None = None
    if holders:
        top = max(holders, key=lambda h: h["possessionRounds"])
        sniper = {
            "holder": top["player"],
            "possessionRounds": int(top["possessionRounds"]),
            "roundsPlayed": int(top["roundsPlayed"]),
            "buyRatePct": int(math.floor(top["possessionRounds"] / top["roundsPlayed"] * 100 + 0.5)),
            "ci": list(top["ci"]) if top.get("ci") else None,
        }

    actions = [{"priority": f"P{t['rank']}", "text": t["action"]} for t in tendencies]

    lines = [
        "# StratusGrid counter-strat playbook",
        f"**{matchup}**",
        f"Source: official GRID hackathon corpus — {coverage.get('series', 0)} series · {coverage.get('rounds', 0):,} rounds · {coverage.get('maps', 0)} maps. Every share carries an observed round denominator and a 95% Wilson interval.",
        "",
        "## Tendencies to punish",
    ]
    if tendencies:
        for t in tendencies:
            lines += [
                f"### P{t['rank']} · {t['label']}",
                f"- Evidence: {t['evidenceLine']}",
                f"- So what: {t['soWhat']}",
                f"- Action: {t['action']}",
            ]
    else:
        lines.append("No scouting tendencies for this team and map in the committed aggregates.")
    if sniper:
        ci_txt = f", 95% CI {_ui_pct(sniper['ci'][0])}–{_ui_pct(sniper['ci'][1])}" if sniper["ci"] else ""
        lines += [
            "## Sniper check",
            f"- {sniper['holder']}: buys the Operator in {sniper['possessionRounds']} of {sniper['roundsPlayed']} rounds ({sniper['buyRatePct']}%{ci_txt})",
        ]
    lines.append("## Check before you use it")
    if tendencies and tendencies[0]["evidenceLine"].startswith("n="):
        lines.append(f"- Sample: n = {tendencies[0]['n']} rounds for the first tendency — raw count, no round denominator in this slice.")
    elif tendencies:
        lines.append(f"- Sample: n = {tendencies[0]['n']} rounds for the first tendency — denominator from the official round scan.")
    else:
        lines.append("- Sample: no tendency in this slice, so there is no round denominator to check.")
    lines.append("- Synthetic sandbox numbers are never mixed into this playbook.")

    return {
        "title": f"StratusGrid counter-strat playbook — {matchup}",
        "team": team,
        "map": map_name,
        "mapLabel": map_label,
        "source": {
            "series": int(coverage.get("series", 0) or 0),
            "rounds": int(coverage.get("rounds", 0) or 0),
            "maps": int(coverage.get("maps", 0) or 0),
            "generatedAt": overview.get("generatedAt"),
        },
        "tendencies": tendencies,
        "sniper": sniper,
        "actions": actions,
        "markdown": "\n".join(lines) + "\n",
    }


from statistics import median


def coverage_summary() -> dict[str, Any]:
    bundle = load_bundle()
    threshold = 20

    slice_rounds = [int(row["rounds"]) for row in bundle.get("teamSideRounds", [])]
    slice_count = len(slice_rounds)
    slices_with_n20 = sum(rounds >= threshold for rounds in slice_rounds)

    insights = bundle.get("insights", [])
    insight_ns = [
        int(evidence.get("rounds") or evidence.get("roundsPlayed") or 0)
        for insight in insights
        for evidence in [insight.get("evidence", {})]
    ]
    insights_with_n20 = sum(n >= threshold for n in insight_ns)
    teams_with_n20 = {
        insight["team"]
        for insight, n in zip(insights, insight_ns)
        if n >= threshold and insight.get("type") != "self"
    }

    return {
        "threshold": threshold,
        "slices": {
            "total": slice_count,
            "withN20": slices_with_n20,
            "shareN20": round(slices_with_n20 / slice_count, 3) if slice_count else 0.0,
            "medianRounds": median(slice_rounds) if slice_rounds else 0,
            "minRounds": min(slice_rounds) if slice_rounds else 0,
            "maxRounds": max(slice_rounds) if slice_rounds else 0,
        },
        "insights": {
            "total": len(insight_ns),
            "withN20": insights_with_n20,
            "shareN20": round(insights_with_n20 / len(insight_ns), 3) if insight_ns else 0.0,
            "medianN": median(insight_ns) if insight_ns else 0,
        },
        "teams": {
            "total": len(bundle.get("teams", [])),
            "withInsightN20": len(teams_with_n20),
        },
    }
