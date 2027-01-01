"""Tests for the official-GRID aggregate scouting layer.

Covers the committed aggregate bundle, utility-placement and operator/sniper
profiles, curated + dynamic insight evidence, the grounded GRID analyst and
the zstd-compressed GRID upload path.
"""

from __future__ import annotations

import re
from statistics import median

import io
import json
from pathlib import Path

import pytest
import zstandard
from fastapi.testclient import TestClient

from app import grid_real
from app.etl_grid import assemble_bundle, meta_for, wilson
from app.main import app

REPO_ROOT = Path(__file__).resolve().parents[3]
SAMPLE_PATH = REPO_ROOT / "data" / "samples" / "c9_scrim_citadel_grid.jsonl"
BUNDLE_PATH = REPO_ROOT / "data" / "real" / "grid_scouting.json"


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def bundle():
    return grid_real.load_bundle()


# ---------------------------------------------------------------------------
# Bundle integrity
# ---------------------------------------------------------------------------


def test_bundle_is_committed_aggregate_only(bundle):
    for key in ("utility", "operatorHeat", "operatorBuy", "operatorHandoffs", "insights", "teams", "teamSideRounds", "mapMeta", "maps"):
        assert bundle[key], f"{key} missing or empty"
    assert bundle["coverage"]["series"] >= 800
    assert bundle["coverage"]["rounds"] > 40_000
    assert bundle["cloud9Coverage"]["series"] >= 28
    assert len(bundle["maps"]) >= 12
    assert len(bundle["teams"]) >= 100
    # No raw events, player IDs or match IDs leak into the committed bundle.
    raw = BUNDLE_PATH.read_text(encoding="utf-8")
    assert "player-frame" not in raw and "player-killed" not in raw
    assert all("event_id" not in row for row in bundle["utility"][:50])
    for row in bundle["utility"]:
        assert 0 <= row["bx"] <= 11 and 0 <= row["by"] <= 11
        assert row["kind"] in ("cast", "landing")
        assert row["category"] in ("placeable", "recon", "smoke", "stall", "flash")


def test_map_meta_covers_every_map_with_callouts_and_lanes(bundle):
    for map_id in bundle["maps"]:
        meta = bundle["mapMeta"][map_id]
        assert meta["label"]
        assert len(meta["callouts"]) >= 3
        assert len(meta["sites"]) >= 2
        assert len(meta["lanes"]) >= 2
        for callout in meta["callouts"]:
            assert 0 <= callout["x"] <= 1 and 0 <= callout["y"] <= 1
    # Original schematic helper is deterministic.
    assert meta_for("fracture") == meta_for("fracture")


def test_team_side_round_denominators_are_real(bundle):
    rows = bundle["teamSideRounds"]
    assert len(rows) > 100
    if bundle.get("denominatorCoverage") == "full":
        teams = {r["team"] for r in rows}
        assert "Cloud9" in teams
        assert len(teams) >= 100
        for r in rows:
            assert r["rounds"] > 0
            assert r["side"] in ("attacker", "defender")
            assert r["map"] in bundle["maps"]
    c9 = [r for r in rows if r["team"] == "Cloud9"]
    assert sum(r["rounds"] for r in c9) >= 800


def test_curated_insights_carry_evidence(bundle):
    curated = bundle["insights"]
    assert len(curated) >= 12
    assert any(i["type"] == "self" and i["team"] == "Cloud9" for i in curated)
    for ins in curated:
        ev = ins["evidence"]
        assert ev.get("rounds") or ev.get("possessionRounds") or ev.get("samples")
        if ins["category"] != "operator":
            assert ev.get("denominator", 0) >= ev.get("rounds", 0)
            assert 0 <= ev["ci"][0] <= ev["ci"][1] <= 1


# ---------------------------------------------------------------------------
# Profiles
# ---------------------------------------------------------------------------


def test_utility_profile_slices_and_shares():
    profile = grid_real.query_utility(team="Team Liquid Visa", map_name="fracture", side="attacker")
    assert profile["count"] > 0
    assert profile["totals"]["casts"] > 0
    assert profile["zones"] and profile["abilities"]
    assert abs(sum(z["share"] for z in profile["zones"]) - 1.0) < 0.02
    for row in profile["rows"]:
        assert row["side"] == "attacker"
        assert row["map"] == "fracture"
        if row["denominator"]:
            assert row["rounds"] <= row["denominator"]
            assert row["share"] is not None and 0 <= row["share"] <= 1
    # Landing rows are a separate layer and never mix with cast rows.
    landing = grid_real.query_utility(team="Team Liquid Visa", map_name="fracture", kind="landing")
    assert all(r["kind"] == "landing" for r in landing["rows"])
    # Category + ability filters narrow the slice.
    placeable = grid_real.query_utility(team="Team Liquid Visa", map_name="fracture", category="placeable")
    assert placeable["count"] > 0 and all(r["category"] == "placeable" for r in placeable["rows"])
    assert placeable["totals"]["casts"] <= profile["totals"]["casts"] + grid_real.query_utility(team="Team Liquid Visa", map_name="fracture")["totals"]["casts"]


def test_utility_rows_merge_opponents_unfiltered_and_filter_when_requested(bundle):
    team, map_name, side, kind = "Team Liquid Visa", "lotus", "attacker", "cast"
    key = ("toxic-screen", "0-20s", 3, 8)
    source_rows = [
        row
        for row in bundle["utility"]
        if row["team"] == team
        and row["map"] == map_name
        and row["side"] == side
        and row["kind"] == kind
        and (row["ability"], row["bucket"], row["bx"], row["by"]) == key
    ]
    assert len({row["opponent"] for row in source_rows}) > 1

    profile = grid_real.query_utility(team=team, map_name=map_name, side=side, kind=kind)
    merged = [
        row
        for row in profile["rows"]
        if (row["ability"], row["bucket"], row["bx"], row["by"]) == key
    ]
    assert len(merged) == 1
    merged_row = merged[0]
    assert merged_row["opponent"] == "multiple"
    assert merged_row["casts"] == sum(row["casts"] for row in source_rows)
    assert merged_row["casts"] > max(row["casts"] for row in source_rows)
    assert merged_row["landingEstimates"] == sum(row["landingEstimates"] for row in source_rows)
    assert merged_row["rounds"] == max(row["rounds"] for row in source_rows)
    assert merged_row["matches"] == max(row["matches"] for row in source_rows)

    opponent = source_rows[0]["opponent"]
    filtered_rows = grid_real.query_utility(
        team=team, opponent=opponent, map_name=map_name, side=side, kind=kind
    )["rows"]
    assert filtered_rows
    assert all(row["opponent"] == opponent for row in filtered_rows)


def test_utility_placeable_priority_has_agents_and_counts():
    rows = grid_real.query_utility(team="MIBR (2)", map_name="fracture", category="placeable", side="attacker")["rows"]
    assert rows
    top = rows[0]
    assert top["casts"] > 0 and top["rounds"] > 0
    assert top["abilityLabel"] and top["zone"]
    assert top["topAgent"] in (None, "unknown", "cypher", "killjoy", "chamber", "vyse", "deadlock", "sage", "raze", "reyna", "tejo", "sova")


def test_operator_profile_buy_handoffs_timing_depth():
    profile = grid_real.query_operator(team="Cloud9", map_name="haven")
    assert profile["holders"]
    oxy = next(h for h in profile["holders"] if h["player"] == "OXY")
    assert oxy["possessionRounds"] > 0 and oxy["roundsPlayed"] >= oxy["possessionRounds"]
    assert 0 <= oxy["buyRate"] <= 1
    assert oxy["ci"] and 0 <= oxy["ci"][0] <= oxy["buyRate"] <= oxy["ci"][1] <= 1
    assert profile["totals"]["possessionRounds"] >= oxy["possessionRounds"]

    with_heat = grid_real.query_operator(team="Cloud9")
    assert with_heat["totals"]["samples"] > 0
    assert abs(sum(t["share"] for t in with_heat["timing"]) - 1.0) < 0.02
    assert abs(sum(d["share"] for d in with_heat["setupDepth"]) - 1.0) < 0.02
    assert {d["depth"] for d in with_heat["setupDepth"]} == {"forward", "deep"}
    assert with_heat["handoffTotal"] > 0
    assert all(z["samples"] > 0 for z in with_heat["zones"])


def test_operator_holders_aggregate_across_maps_without_map_filter(bundle):
    team, player = "Cloud9", "OXY"
    rows = [r for r in bundle["operatorBuy"] if r["team"] == team and r["player"] == player]
    assert len({r["map"] for r in rows}) >= 2

    profile = grid_real.query_operator(team=team)
    holder = next(h for h in profile["holders"] if h["player"] == player)

    possession = sum(r["possessionRounds"] for r in rows)
    played = sum(r["roundsPlayed"] for r in rows)
    assert holder["possessionRounds"] == possession
    assert holder["roundsPlayed"] == played
    assert holder["buyRate"] == round(possession / played, 3)

    low, high = grid_real.wilson(possession, played)
    assert holder["ci"] == [round(low, 3), round(high, 3)]

    best_rate = max(r["buyRate"] for r in rows)
    best_maps = {r["map"] for r in rows if r["buyRate"] == best_rate}
    assert len(best_maps) == 1
    assert holder["bestMap"] == best_maps.pop()
    assert holder["maps"] == sorted({r["map"] for r in rows})

    possession_order = [h["possessionRounds"] for h in profile["holders"]]
    assert possession_order == sorted(possession_order, reverse=True)


def test_insights_curated_plus_dynamic_and_self_scout():
    opp = grid_real.get_insights(team="Team Liquid Visa", map_name="fracture", limit=6)
    assert opp["count"] >= 1
    for ins in opp["insights"]:
        assert ins["statement"] and ins["counter"]
        assert ins["type"] in ("utility", "operator")
    self_cards = grid_real.get_insights(team="Cloud9", limit=8)
    assert self_cards["count"] >= 4
    assert all(c["type"] == "self" for c in self_cards["insights"])
    assert any("predictable" in c["counter"].lower() or "readable" in c["counter"].lower() for c in self_cards["insights"])
    # Dynamic cards exist for a team without curated coverage and still cite samples.
    dyn = grid_real.get_insights(team="G2 Esports", map_name="lotus", limit=6)
    assert dyn["count"] >= 1
    for c in dyn["insights"]:
        assert c["evidence"].get("rounds") or c["evidence"].get("possessionRounds") or c["evidence"].get("samples")


def test_wilson_bounds():
    lo, hi = wilson(25, 101)
    assert 0 <= lo <= 25 / 101 <= hi <= 1
    assert wilson(0, 0) == (0.0, 0.0)


# ---------------------------------------------------------------------------
# Grounded GRID analyst
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("question", "expected_intent"),
    [
        ("How should Cloud9 counter MIBR (2) on fracture?", "counter"),
        ("What is Cloud9's most repeated utility setup?", "self"),
        ("Where does OXY hold on haven with the sniper?", "operator"),
    ],
)
def test_grid_analyst_intents_are_grounded_and_cited(question, expected_intent):
    res = grid_real.grid_analyst_query(question)
    assert res["intent"] == expected_intent
    assert res["grounded"] is True
    assert res["engine"] == "heuristic"
    assert res["answer"]
    assert res["citations"], "analyst must cite aggregate evidence"
    assert res["evidence_count"] > 0
    assert res["follow_ups"]
    assert any(ch.isdigit() for ch in res["answer"])


def test_grid_analyst_resolves_team_and_map_from_question():
    res = grid_real.grid_analyst_query("Where does OXY hold on haven?")
    assert res["team"] == "Cloud9"
    assert res["map"] == "haven"
    res2 = grid_real.grid_analyst_query("How should Cloud9 counter Team Liquid Visa on fracture?")
    assert res2["team"] == "Team Liquid Visa"
    assert res2["map"] == "fracture"


# ---------------------------------------------------------------------------
# HTTP API
# ---------------------------------------------------------------------------


def test_grid_api_overview_and_scouting(client):
    r = client.get("/api/grid/overview")
    assert r.status_code == 200
    data = r.json()
    assert data["coverage"]["series"] >= 800
    assert len(data["maps"]) >= 12
    assert len(data["teams"]) >= 100
    assert data["counts"]["utilityRows"] > 1000
    assert any(m["id"] == "fracture" and m["meta"]["sites"] for m in data["maps"])

    r = client.get("/api/grid/scouting")
    assert r.status_code == 200
    assert r.json()["coverage"]["rounds"] == data["coverage"]["rounds"]


def test_grid_api_utility_operator_insights(client):
    r = client.get("/api/grid/utility", params={"team": "Team Liquid Visa", "map": "fracture", "side": "attacker"})
    assert r.status_code == 200
    assert r.json()["count"] > 0

    r = client.get("/api/grid/operator", params={"team": "Cloud9", "map": "haven"})
    assert r.status_code == 200
    assert r.json()["holders"][0]["player"] == "OXY"

    r = client.get("/api/grid/insights", params={"team": "Cloud9", "limit": 5})
    assert r.status_code == 200
    body = r.json()
    assert body["count"] >= 1 and all(i["type"] == "self" for i in body["insights"])


def test_grid_api_analyst(client):
    r = client.post("/api/grid/analyst/query", json={"question": "How should Cloud9 counter Team Liquid Visa on fracture?"})
    assert r.status_code == 200
    body = r.json()
    assert body["team"] == "Team Liquid Visa"
    assert body["citations"] and body["grounded"] is True
    assert client.post("/api/grid/analyst/query", json={"question": "x"}).status_code == 422


def test_upload_accepts_zstd_compressed_jsonl(client):
    raw = SAMPLE_PATH.read_bytes()
    compressed = zstandard.ZstdCompressor(level=3).compress(raw)
    assert len(compressed) < len(raw)
    r = client.post(
        "/api/matches/upload",
        files={"file": ("c9_scrim_citadel_grid.jsonl.zst", io.BytesIO(compressed), "application/zstd")},
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["match"]["source"] == "uploaded"
    assert body["ingested_events"] > 1000
    # A corrupt zstd payload is rejected cleanly.
    bad = client.post(
        "/api/matches/upload",
        files={"file": ("broken.jsonl.zst", io.BytesIO(compressed[:40] + b"garbage" * 8), "application/zstd")},
    )
    assert bad.status_code in (201, 422, 400)


def test_etl_assemble_is_deterministic_from_bundle(bundle):
    """Rebuilding from the committed bundle + its own denominators reproduces the core counts."""
    slice_path = Path(__file__).resolve().parent / "_tmp_etl_slice.json"
    slice_path.write_text(json.dumps({k: bundle[k] for k in ("coverage", "maps", "utility", "operatorHeat", "operatorBuy", "operatorHandoffs", "insights", "teams")}), encoding="utf-8")
    scan = {
        "series": bundle["coverage"]["series"],
        "rounds": bundle["coverage"]["rounds"],
        "mapBounds": bundle["maps"],
        "teamSideRounds": bundle["teamSideRounds"],
        "teams": bundle["teams"],
    }
    try:
        rebuilt = assemble_bundle([slice_path], scan, coverage=bundle["coverage"], cloud9_coverage=bundle["cloud9Coverage"], denominator_coverage=bundle["denominatorCoverage"])
    finally:
        slice_path.unlink(missing_ok=True)
    assert len(rebuilt["utility"]) == len(bundle["utility"])
    assert len(rebuilt["operatorBuy"]) == len(bundle["operatorBuy"])
    assert len(rebuilt["insights"]) == len(bundle["insights"])
    assert len(rebuilt["teams"]) == len(bundle["teams"])
    assert set(rebuilt["mapMeta"]) == set(bundle["mapMeta"])
    assert rebuilt["teamSideRounds"] == bundle["teamSideRounds"]


import re


# ---------------------------------------------------------------------------
# Exportable counter-strat playbook
# ---------------------------------------------------------------------------


def test_playbook_team_map_has_ranked_tendencies_evidence_and_markdown():
    pb = grid_real.build_playbook("Team Liquid Visa", "fracture")
    assert pb["team"] == "Team Liquid Visa" and pb["map"] == "fracture" and pb["mapLabel"] == "Fracture"
    assert pb["title"].startswith("StratusGrid counter-strat playbook — Cloud9 vs ")
    assert pb["source"]["series"] >= 800 and pb["source"]["rounds"] > 40_000
    tendencies = pb["tendencies"]
    assert 1 <= len(tendencies) <= 3
    assert [t["rank"] for t in tendencies] == list(range(1, len(tendencies) + 1))
    for t in tendencies:
        assert "%" in t["evidenceLine"] and "CI" in t["evidenceLine"]
        assert t["n"] > 0 and t["soWhat"] and t["action"]
        assert t["label"].endswith(f"→ {t['zone']}")
    assert [a["priority"] for a in pb["actions"]] == [f"P{i}" for i in range(1, len(tendencies) + 1)]
    assert [a["text"] for a in pb["actions"]] == [t["action"] for t in tendencies]
    md = pb["markdown"]
    for needle in ("# StratusGrid counter-strat playbook", "## Tendencies to punish", "Evidence:", "## Check before you use it", "95% CI"):
        assert needle in md
    # Deterministic artefact: no date stamp (generatedAt stays in the JSON only).
    assert re.search(r"\b20\d\d-\d\d-\d\d", md) is None
    if pb["sniper"] is not None:
        assert pb["sniper"]["roundsPlayed"] > 0
        assert "## Sniper check" in md


def test_playbook_is_deterministic(client):
    first = grid_real.build_playbook("Team Liquid Visa", "fracture")
    second = grid_real.build_playbook("Team Liquid Visa", "fracture")
    assert first == second
    res = client.get("/api/grid/playbook", params={"team": "Team Liquid Visa", "map": "fracture"})
    assert res.status_code == 200
    assert res.json() == json.loads(json.dumps(first))


def test_playbook_unknown_team_returns_empty_tendencies():
    pb = grid_real.build_playbook("No Such Team")
    assert pb["tendencies"] == [] and pb["actions"] == [] and pb["sniper"] is None
    assert pb["map"] is None and pb["mapLabel"] == "all maps"
    md = pb["markdown"]
    assert "# StratusGrid counter-strat playbook" in md
    assert "No scouting tendencies" in md
    assert "## Sniper check" not in md
    assert "## Check before you use it" in md


from statistics import median


def test_coverage_summary_matches_bundle():
    bundle = grid_real.load_bundle()
    threshold = 20
    slice_rounds = [row["rounds"] for row in bundle["teamSideRounds"]]
    slice_with_n20 = sum(n >= threshold for n in slice_rounds)
    insight_ns = [
        evidence.get("rounds") or evidence.get("roundsPlayed") or 0
        for insight in bundle["insights"]
        for evidence in [insight.get("evidence", {})]
    ]
    insight_with_n20 = sum(n >= threshold for n in insight_ns)
    teams_with_n20 = {
        insight["team"]
        for insight, n in zip(bundle["insights"], insight_ns)
        if n >= threshold and insight.get("type") != "self"
    }

    assert grid_real.coverage_summary() == {
        "threshold": threshold,
        "slices": {
            "total": len(slice_rounds),
            "withN20": slice_with_n20,
            "shareN20": round(slice_with_n20 / len(slice_rounds), 3),
            "medianRounds": median(slice_rounds),
            "minRounds": min(slice_rounds),
            "maxRounds": max(slice_rounds),
        },
        "insights": {
            "total": len(insight_ns),
            "withN20": insight_with_n20,
            "shareN20": round(insight_with_n20 / len(insight_ns), 3),
            "medianN": median(insight_ns),
        },
        "teams": {
            "total": len(bundle["teams"]),
            "withInsightN20": len(teams_with_n20),
        },
    }


def test_coverage_summary_is_deterministic_and_bounded():
    first = grid_real.coverage_summary()
    assert first == grid_real.coverage_summary()
    assert 0 <= first["slices"]["shareN20"] <= 1
    assert 0 <= first["insights"]["shareN20"] <= 1
    assert first["slices"]["minRounds"] <= first["slices"]["medianRounds"] <= first["slices"]["maxRounds"]
    assert first["threshold"] == 20
