"""Comprehensive test suite for the StratusGrid analytics engine.

Covers coordinate normalisation, deterministic generation, utility clustering,
trade-spacing/sightlines, rotation velocity profiling, counter-strat scoring,
the grounded analyst, GRID JSONL uploads and the HTTP API surface.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.ai_analyst import GroundedAnalyst
from app.analytics import (
    TelemetryWarehouse,
    evaluate_counter_strat,
    segment_circle_fraction,
)
from app.generator import MATCH_SPECS, generate_match_events
from app.ingest import IngestError, compile_jsonl, compile_records
from app.main import app
from app.maps import get_map
from app.models import (
    AnalystQueryRequest,
    CounterStratRequest,
    CounterUtility,
    elevation_from_z,
    normalize_axis,
    normalize_point,
)

REPO_ROOT = Path(__file__).resolve().parents[3]
SAMPLE_PATH = REPO_ROOT / "data" / "samples" / "c9_scrim_citadel_grid.jsonl"


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def citadel_compiled():
    spec = MATCH_SPECS[0]
    return compile_records(generate_match_events(spec), match_id_override=spec["id"])


@pytest.fixture(scope="session")
def citadel(citadel_compiled):
    return citadel_compiled.payload


@pytest.fixture(scope="session")
def warehouse(citadel_compiled):
    return citadel_compiled.warehouse


@pytest.fixture(scope="session")
def analyst(warehouse):
    return GroundedAnalyst(warehouse)


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


# ---------------------------------------------------------------------------
# Normalisation
# ---------------------------------------------------------------------------


def test_affine_normalisation_clamps_and_scales():
    bounds = {"min_x": -1000, "max_x": 1000, "min_y": 0, "max_y": 2000}
    assert normalize_axis(-1000, bounds["min_x"], bounds["max_x"]) == 0.0
    assert normalize_axis(1000, bounds["min_x"], bounds["max_x"]) == 1000.0
    assert normalize_axis(0, bounds["min_x"], bounds["max_x"]) == 500.0
    assert normalize_axis(99999, bounds["min_x"], bounds["max_x"]) == 1000.0
    pt = normalize_point(0, 2000, bounds, z=140)
    assert pt == {"x": 500.0, "y": 1000.0, "elevation": "Elevated/Heaven"}
    assert normalize_point(-1000, 0, bounds, z=-110)["elevation"] == "Lower/Underpass"
    assert normalize_point(-1000, 0, bounds, z=0)["elevation"] == "Ground"


def test_elevation_thresholds():
    assert elevation_from_z(None) == "Ground"
    assert elevation_from_z(140) == "Elevated/Heaven"
    assert elevation_from_z(-110) == "Lower/Underpass"
    assert elevation_from_z(12) == "Ground"


# ---------------------------------------------------------------------------
# Generator & maps
# ---------------------------------------------------------------------------


def test_three_original_maps_and_matches_exist():
    assert {m.id for m in (get_map("citadel"), get_map("harborline"), get_map("foundry"))} == {"citadel", "harborline", "foundry"}
    assert len(MATCH_SPECS) == 3
    for map_id in ("citadel", "harborline", "foundry"):
        m = get_map(map_id)
        assert len(m.sites) == 2
        assert m.raw_bounds.max_x > m.raw_bounds.min_x
        assert len(m.callouts) >= 10
        assert len(m.walls) >= 6
        assert len(m.cover) >= 10
    assert len(get_map("foundry").teleporters) == 2
    assert get_map("harborline").layout == "2-site split"
    assert get_map("citadel").layout == "3-lane mid-control"


def test_generator_is_deterministic():
    spec = MATCH_SPECS[1]
    a = generate_match_events(spec)
    b = generate_match_events(spec)
    assert len(a) == len(b)
    assert a[:50] == b[:50]
    assert a[-1]["type"] == "match-ended"
    assert a[0]["type"] == "match-started"


@pytest.mark.parametrize("index", [0, 1, 2])
def test_each_match_is_24_rounds_and_13_11(index):
    spec = MATCH_SPECS[index]
    events = generate_match_events(spec)
    compiled = compile_records(events, match_id_override=spec["id"], source="simulated")
    p = compiled.payload
    assert len(p.rounds) == 24
    assert (p.match.score_c9, p.match.score_opp) == (13, 11)
    assert p.rounds[-1].c9_won is True
    assert p.map.id == spec["map_id"]
    assert p.match.source == "simulated"
    assert len(p.match.players) == 10
    assert sum(1 for r in p.rounds if r.c9_side == "attack") == 12
    assert sum(1 for r in p.rounds if r.c9_side == "defense") == 12
    # Every round has a first duel and both buy tiers are valid.
    assert all(r.first_blood_killer_id for r in p.rounds)
    assert all(r.buy_tier_c9 in ("Pistol", "Eco", "Force", "Bonus", "Full Buy") for r in p.rounds)
    # Planted rounds always end after the plant.
    for r in p.rounds:
        if r.planted:
            assert r.plant_time is not None
            assert r.round_end_time > r.plant_time
    # Economy diversity across a match.
    tiers = {r.buy_tier_c9 for r in p.rounds}
    assert {"Pistol", "Eco", "Force", "Full Buy"} <= tiers
    # Win probability is a valid probability path ending at 1.0.
    assert all(0.0 <= r.win_prob_pre <= 1.0 and 0.0 <= r.win_prob_post <= 1.0 for r in p.rounds)
    assert p.rounds[-1].win_prob_post == 1.0
    assert p.rounds[0].score_c9 + p.rounds[0].score_opp == 1


# ---------------------------------------------------------------------------
# Utility combo choreography
# ---------------------------------------------------------------------------


def test_utility_sequences_are_clustered_within_4s_and_220px(citadel):
    seqs = citadel.sequences
    assert len(seqs) > 15
    assert any(s.side == "attack" and s.phase == "execute" and s.size >= 4 for s in seqs)
    assert any(s.phase == "fake" for s in seqs), "generator should produce fake utility clusters"
    assert any(s.phase == "retake" for s in seqs), "generator should produce defender retake clusters"
    for s in seqs:
        assert s.size >= 2
        assert s.start_t <= s.end_t
        assert s.end_t - s.start_t <= 4.0 + 1e-6
        assert s.name.count(" -> ") == s.size - 1
        assert len(s.cast_ids) == s.size
        assert s.phase in ("execute", "fake", "retake", "setup")
        # Connectivity: the cast graph (4.0s window, 220px radius) is a single component.
        seen = {0}
        stack = [0]
        while stack:
            i = stack.pop()
            for j, c in enumerate(s.casts):
                if j in seen:
                    continue
                p = s.casts[i]
                if abs(c.t - p.t) <= 4.0 + 1e-6 and math.hypot(c.x - p.x, c.y - p.y) <= 220.0 + 1e-6:
                    seen.add(j)
                    stack.append(j)
        assert len(seen) == s.size
    # Named execute sequences read like callout + utility.
    names = [s.name for s in seqs if s.side == "attack" and s.phase == "execute"]
    assert any("Recon" in n and "Smoke" in n and "Flash" in n for n in names)


def test_execute_sequence_round_links_are_consistent(citadel):
    for r in citadel.rounds:
        expected = [s.id for s in citadel.sequences if s.round == r.round]
        assert r.execute_sequence_ids == expected
        assert r.utility_casts == sum(1 for c in citadel.utility_casts if c.round == r.round)


# ---------------------------------------------------------------------------
# Sightlines, trades, sniper kills
# ---------------------------------------------------------------------------


def test_sightlines_cover_first_duels_and_sniper_kills(citadel):
    assert len(citadel.sightlines) > 10
    first_duels = [k for k in citadel.kills if k.first_duel]
    assert len(first_duels) == 24
    for k in citadel.sightlines:
        assert k.sightline_kind in ("first_duel", "sniper", "both")
        assert k.first_duel or k.weapon_category == "Long-Range Sniper"
        assert k.distance == pytest.approx(math.hypot(k.killer_x - k.victim_x, k.killer_y - k.victim_y), abs=0.15)
    assert any(k.sightline_kind == "sniper" for k in citadel.sightlines)
    assert any(k.sightline_kind == "both" for k in citadel.sightlines)
    assert any(k.weapon_category == "Long-Range Sniper" for k in citadel.kills)
    assert sum(1 for k in citadel.kills if k.weapon_category == "Long-Range Sniper") == citadel.summary.sniper_kills


def test_trade_spacing_is_geometrically_grounded(citadel):
    by_round: dict[int, list] = {}
    for k in citadel.kills:
        by_round.setdefault(k.round, []).append(k)
    traded = [k for k in citadel.kills if k.traded]
    assert len(traded) > 5
    for k in traded:
        assert k.trade_spacing_score == 100.0
        assert k.trade_time is not None and k.trade_killer_id is not None
        assert 0 < k.trade_time - k.t <= 3.5 + 1e-6
        trade_kill = next(
            (k2 for k2 in by_round[k.round] if k2.t == k.trade_time and k2.killer_id == k.trade_killer_id and k2.victim_id == k.killer_id),
            None,
        )
        assert trade_kill is not None, "trade must map to a real follow-up kill on the original killer"
        # Teammate was within 180px of the victim at the moment of death.
        traj = citadel.trajectories[str(k.round)]
        victim_pos = _traj_pos(traj[k.victim_id], k.t)
        mate_pos = _traj_pos(traj[k.trade_killer_id], k.t)
        assert math.hypot(victim_pos[0] - mate_pos[0], victim_pos[1] - mate_pos[1]) <= 180.0 + 1e-6
    untraded = [k for k in citadel.kills if not k.traded]
    assert all(0.0 <= k.trade_spacing_score <= 50.0 for k in untraded)
    assert all(k.nearest_teammate_distance is None or k.nearest_teammate_distance >= 0 for k in citadel.kills)


def _traj_pos(traj, t: float) -> tuple[float, float]:
    xs, ys = traj.xs, traj.ys
    if t <= 0:
        return xs[0], ys[0]
    last = len(xs) - 1
    if t >= last:
        return xs[last], ys[last]
    i = int(t)
    u = t - i
    return xs[i] + (xs[i + 1] - xs[i]) * u, ys[i] + (ys[i + 1] - ys[i]) * u


# ---------------------------------------------------------------------------
# Rotation velocity & anchor profiler
# ---------------------------------------------------------------------------


def test_rotation_profiles_flag_early_rotators_and_disciplined_anchors(citadel):
    rotation = citadel.rotation
    assert rotation.threshold_px_s == 55.0
    assert rotation.window_s == 6.0
    assert len(rotation.profiles) == 10
    over_events = [e for e in rotation.events if e.over_rotated]
    assert len(over_events) >= 8
    for e in over_events:
        assert e.avg_speed_px_s >= 55.0
        assert e.anchor_site in ("A", "B")
        assert e.anchor_site != e.hit_site, "only defenders anchored on the opposite site can over-rotate"
        assert e.displacement_px > 100
    early = [p for p in rotation.profiles if p.label == "Early Rotator"]
    assert early, "expected at least one Early Rotator profile"
    assert all(p.over_rotation_rate >= 0.5 and p.avg_speed_px_s >= 55.0 for p in early)
    disciplined = [p for p in rotation.profiles if p.label == "Disciplined Anchor" and p.rounds_evaluated > 0]
    assert disciplined
    assert all(p.over_rotation_count == 0 for p in disciplined)
    assert all(p.avg_speed_px_s < 10 for p in disciplined)
    snipers = [p for p in rotation.profiles if p.label == "Sniper Anchor"]
    assert len(snipers) == 2 and all(p.rounds_evaluated == 0 for p in snipers)
    # Every event references a real defender of the defending team.
    for e in rotation.events:
        rnd = next(r for r in citadel.rounds if r.round == e.round)
        assert e.team_id == rnd.defense_team_id


# ---------------------------------------------------------------------------
# DuckDB warehouse & summary
# ---------------------------------------------------------------------------


def test_duckdb_views_and_aggregates(warehouse):
    views = {r["view_name"] for r in warehouse.rows("SELECT view_name FROM duckdb_views() WHERE NOT internal")}
    assert {
        "v_round_economy",
        "v_buy_tier_performance",
        "v_first_duels",
        "v_first_duel_summary",
        "v_sniper_kills",
        "v_utility_casts",
        "v_utility_type_summary",
        "v_execute_sequences",
        "v_site_pressure",
        "v_player_impact",
        "v_rotation_events",
        "v_rotation_profiles",
    } <= views
    assert warehouse.scalar("SELECT COUNT(*) FROM v_round_economy") == 24
    assert warehouse.scalar("SELECT COUNT(*) FROM v_first_duels") == 24
    assert warehouse.scalar("SELECT COUNT(*) FROM v_player_impact") == 10
    assert warehouse.scalar("SELECT SUM(rounds_played) FROM v_buy_tier_performance") == 24
    site_rows = warehouse.rows("SELECT site, rounds_played, attack_wins FROM v_site_pressure")
    assert sum(r["rounds_played"] for r in site_rows) == 24
    assert all(r["attack_wins"] >= 0 for r in site_rows)


def test_summary_consistency(citadel):
    s = citadel.summary
    assert s.rounds == 24
    assert (s.c9_score, s.opp_score) == (13, 11)
    assert s.total_kills == len(citadel.kills)
    assert s.total_utility_casts == len(citadel.utility_casts)
    assert s.first_duels == 24
    assert s.c9_first_duel_wins + sum(1 for k in citadel.kills if k.first_duel and k.killer_team_id != "c9") == 24
    assert s.sniper_kills == s.c9_sniper_kills + s.opp_sniper_kills
    assert len(s.player_stats) == 10
    assert sum(p.kills for p in s.player_stats) == len(citadel.kills)
    assert sum(p.deaths for p in s.player_stats) == len(citadel.kills)
    assert 0.0 <= s.plant_rate <= 1.0
    assert {x.site for x in s.site_split} == {"A", "B"}


# ---------------------------------------------------------------------------
# Counter-strat evaluator
# ---------------------------------------------------------------------------


def test_segment_circle_fraction_exact_cases():
    assert segment_circle_fraction((0, 0), (10, 0), 5, 0, 100) == pytest.approx(1.0)
    assert segment_circle_fraction((0, 0), (10, 0), 100, 100, 5) == pytest.approx(0.0)
    assert segment_circle_fraction((0, 0), (100, 0), 50, 0, 10) == pytest.approx(0.2)
    assert segment_circle_fraction((0, 0), (100, 0), 0, 0, 10) == pytest.approx(0.1)


def test_counter_strat_no_utility_is_zero(citadel):
    res = evaluate_counter_strat(citadel, CounterStratRequest(match_id=citadel.match.id, utilities=[]))
    assert res.score == 0.0 and res.grade == "F"
    assert res.breakdown == {"execute_disruption": 0.0, "sightline_denial": 0.0, "round_coverage": 0.0}
    assert res.affected_sequences == []
    assert res.recommendations
    assert res.evaluated_rounds == [r.round for r in citadel.rounds if r.attack_team_id == citadel.match.opponent_team_id]


def test_counter_strat_rewards_relevant_placement(citadel):
    good = evaluate_counter_strat(
        citadel,
        CounterStratRequest(
            match_id=citadel.match.id,
            utilities=[
                CounterUtility(id="smoke-a", type="smoke", x=190, y=470, radius=130),
                CounterUtility(id="flash-a", type="flash", x=200, y=380, radius=110),
            ],
        ),
    )
    bad = evaluate_counter_strat(
        citadel,
        CounterStratRequest(
            match_id=citadel.match.id,
            utilities=[CounterUtility(id="smoke-corner", type="smoke", x=960, y=960, radius=80)],
        ),
    )
    assert 0.0 <= bad.score < good.score <= 100.0
    assert good.grade in ("S", "A", "B", "C", "D")
    assert good.breakdown["execute_disruption"] > 30.0
    assert good.breakdown["sightline_denial"] > 20.0
    assert good.affected_sequences and good.blocked_sightlines
    assert good.total_target_sequences >= len(good.affected_sequences)
    assert good.total_target_sightlines >= len(good.blocked_sightlines)
    assert len(good.utilities) == 2
    assert sum(u.rounds_covered for u in good.utilities) >= 1
    for hit in good.affected_sequences:
        assert 0.0 <= hit.path_coverage <= 1.0
        assert hit.weight > 0
        assert hit.sequence_id.startswith("seq-")
    for b in good.blocked_sightlines:
        assert b.blocked_fraction >= 0.25
        assert b.weapon_category == "Long-Range Sniper" or b.weapon
    assert 0.0 <= good.breakdown["round_coverage"] <= 100.0
    assert good.recommendations
    # Determinism.
    again = evaluate_counter_strat(
        citadel,
        CounterStratRequest(
            match_id=citadel.match.id,
            utilities=[
                CounterUtility(id="smoke-a", type="smoke", x=190, y=470, radius=130),
                CounterUtility(id="flash-a", type="flash", x=200, y=380, radius=110),
            ],
        ),
    )
    assert again.score == good.score
    assert [h.sequence_id for h in again.affected_sequences] == [h.sequence_id for h in good.affected_sequences]


def test_counter_strat_respects_round_and_site_filters(citadel):
    res = evaluate_counter_strat(
        citadel,
        CounterStratRequest(
            match_id=citadel.match.id,
            utilities=[CounterUtility(type="smoke", x=190, y=470, radius=130)],
            round_ids=[13, 14, 15],
            site="A",
        ),
    )
    assert set(res.evaluated_rounds) <= {13, 14, 15}
    assert all(h.site == "A" for h in res.affected_sequences)
    # Unrelated round ids fall back to the full target set rather than returning empty.
    fallback = evaluate_counter_strat(
        citadel,
        CounterStratRequest(match_id=citadel.match.id, utilities=[CounterUtility(type="smoke", x=190, y=470, radius=130)], round_ids=[1, 2, 3]),
    )
    assert len(fallback.evaluated_rounds) == 12


# ---------------------------------------------------------------------------
# Grounded AI analyst
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "question,expected_intent",
    [
        ("Give me the full match brief", "overview"),
        ("What are their execute tendencies on A?", "utility"),
        ("Who wins the opening duels and where is the sniper?", "sightline"),
        ("How do their defenders rotate after first utility?", "rotation"),
        ("Build a counter-strat for their main execute", "counter"),
        ("How is our economy by buy tier?", "economy"),
        ("What is their post-plant retake setup?", "plant"),
        ("Who is the best player on the server?", "player"),
        ("Which site do they prefer?", "site"),
    ],
)
def test_analyst_intents_are_grounded_and_cited(analyst, citadel, question, expected_intent, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    res = analyst.query(AnalystQueryRequest(match_id=citadel.match.id, question=question))
    assert res.intent == expected_intent
    assert res.engine == "heuristic"
    assert res.grounded is True
    assert len(res.answer) > 80
    assert "**" in res.answer
    assert res.citations, "every analyst answer must carry round citations"
    assert res.evidence_count > 0
    valid_rounds = {r.round for r in citadel.rounds}
    for c in res.citations:
        assert c.round in valid_rounds
        assert c.label == f"Round {c.round}"
        assert c.detail
    assert res.follow_ups
    assert res.latency_ms >= 0.0


def test_analyst_round_filter_and_match_specifics(analyst, citadel):
    res = analyst.query(AnalystQueryRequest(match_id=citadel.match.id, question="How do their defenders rotate?", round_ids=[13, 14, 15, 16]))
    assert res.intent == "rotation"
    assert all(13 <= c.round <= 16 for c in res.citations)
    assert "Nebula" in res.answer or "Vortex" in res.answer or "Glyph" in res.answer


# ---------------------------------------------------------------------------
# Ingestion: native sample + GRID envelope adapter
# ---------------------------------------------------------------------------


def test_bundled_sample_jsonl_is_valid_grid_style():
    assert SAMPLE_PATH.exists(), "run `python -m app.export_sample` to regenerate the bundled sample"
    lines = SAMPLE_PATH.read_text(encoding="utf-8").splitlines()
    assert len(lines) > 20000
    first = json.loads(lines[0])
    assert first["type"] == "match-started"
    assert first["map_id"] == "citadel"
    assert len(first["players"]) == 10
    types = {json.loads(line)["type"] for line in lines}
    assert {"match-started", "round-started", "player-frame", "ability-used", "player-killed", "spike-planted", "round-ended"} <= types


def test_upload_compilation_matches_generated_payload(citadel):
    compiled = compile_jsonl(SAMPLE_PATH.read_bytes())
    p = compiled.payload
    assert p.match.id == citadel.match.id
    assert len(p.rounds) == 24
    assert (p.match.score_c9, p.match.score_opp) == (13, 11)
    assert len(p.kills) == len(citadel.kills)
    assert len(p.utility_casts) == len(citadel.utility_casts)
    assert [s.name for s in p.sequences] == [s.name for s in citadel.sequences]
    assert [r.round for r in p.rounds] == [r.round for r in citadel.rounds]
    assert p.match.source == "uploaded" or p.match.source == "simulated"
    assert compiled.normalized_frames > 20000


def test_invalid_jsonl_raises_ingest_error():
    with pytest.raises(IngestError):
        compile_jsonl(b"not json at all")
    with pytest.raises(IngestError):
        compile_jsonl(b'{"type":"unknown-event"}\n')
    with pytest.raises(IngestError):
        compile_jsonl(b'{"type":"match-started","map_id":"citadel"}\n')


def test_best_effort_real_grid_envelope_adapter():
    """Synthetic GRID envelopes (game-started-round / player-used-ability / player-killed-player / team-won-round)."""

    def env(occurred, events):
        return {"occurredAt": occurred, "seriesId": "999001", "sequenceNumber": 1, "events": events}

    def clock(seconds):
        return {"games": [{"clock": {"currentSeconds": seconds}}]}

    teams = [
        {"id": "10", "name": "Cloud9", "side": "attacker", "players": [{"id": "p1", "name": "Alpha"}, {"id": "p2", "name": "Bravo"}, {"id": "p3", "name": "Charlie"}, {"id": "p4", "name": "Delta"}, {"id": "p5", "name": "Echo"}]},
        {"id": "20", "name": "Rivals", "side": "defender", "players": [{"id": "q1", "name": "Foxtrot"}, {"id": "q2", "name": "Golf"}, {"id": "q3", "name": "Hotel"}, {"id": "q4", "name": "India"}, {"id": "q5", "name": "Juliet"}]},
    ]
    map_state = {"name": "imported-test-map", "bounds": {"min": {"x": 0, "y": 0}, "max": {"x": 2000, "y": 2000}}}
    envelopes = [
        env("2026-01-01T00:00:00Z", [{"type": "game-started-round", "actor": {"state": {"map": map_state, "teams": teams}}}]),
        env("2026-01-01T00:00:10Z", [{"type": "player-used-ability", "id": "a1", "actor": {"id": "p2", "state": {"teamId": "10", "side": "attacker", "game": {"position": {"x": 900, "y": 600}}}}, "target": {"id": "cloudbank", "state": {"name": "cloudbank"}}, "seriesState": clock(90)}]),
        env("2026-01-01T00:00:12Z", [{"type": "player-used-ability", "id": "a2", "actor": {"id": "p3", "state": {"teamId": "10", "side": "attacker", "game": {"position": {"x": 1000, "y": 620}}}}, "target": {"id": "blindside", "state": {"name": "blindside"}}, "seriesState": clock(88)}]),
        env("2026-01-01T00:00:20Z", [{"type": "player-killed-player", "id": "k1", "actor": {"id": "p1", "state": {"teamId": "10", "side": "attacker", "game": {"position": {"x": 1200, "y": 400}}, "round": {"firstKill": True}}}, "target": {"id": "q1", "state": {"teamId": "20", "side": "defender", "game": {"position": {"x": 1250, "y": 380}}}}, "seriesState": clock(80)}]),
        env("2026-01-01T00:00:50Z", [{"type": "player-completed-plantBomb", "id": "pl1", "actor": {"id": "p1", "state": {"teamId": "10", "side": "attacker", "game": {"position": {"x": 1220, "y": 390}}}}, "seriesState": clock(50)}]),
        env("2026-01-01T00:01:10Z", [{"type": "team-won-round", "id": "w1", "actor": {"id": "10", "state": {"round": {"winType": "bombExploded"}}}, "seriesState": clock(30)}]),
        env("2026-01-01T00:01:15Z", [{"type": "series-started-game", "id": "g2", "actor": {"id": "999001"}}]),
    ]
    raw = "\n".join(json.dumps(e) for e in envelopes)
    compiled = compile_jsonl(raw)
    p = compiled.payload
    assert p.match.source == "uploaded"
    assert p.match.id == "grid-999001"
    assert len(p.rounds) == 1
    r = p.rounds[0]
    assert r.planted is True
    assert r.end_reason == "spike"
    assert r.c9_won is True
    assert r.plant_time == pytest.approx(50.0, abs=0.01)
    assert r.round_end_time == pytest.approx(70.0, abs=0.01)
    assert len(p.kills) == 1 and p.kills[0].first_duel is True
    assert len(p.utility_casts) == 2
    assert any(s.phase == "execute" for s in p.sequences)
    assert compiled.warnings  # template-mapping warning
    assert all(0 <= c.x <= 1000 and 0 <= c.y <= 1000 for c in p.utility_casts)


# ---------------------------------------------------------------------------
# HTTP API
# ---------------------------------------------------------------------------


def test_api_health_and_matches(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["matches_loaded"] >= 3
    assert body["total_events"] > 50000
    assert set(body["maps"]) >= {"Citadel", "Harborline", "Foundry"}

    r = client.get("/api/matches")
    assert r.status_code == 200
    items = r.json()
    assert len(items) >= 3
    ids = {m["id"] for m in items}
    assert {"c9-vs-neb-citadel", "c9-vs-sol-harborline", "c9-vs-irc-foundry"} <= ids
    for m in items:
        assert m["score_c9"] == 13 and m["score_opp"] == 11
        assert m["rounds"] == 24
        assert m["top_execute_name"]


def test_api_get_match_payload(client):
    r = client.get("/api/matches/c9-vs-neb-citadel")
    assert r.status_code == 200
    p = r.json()
    assert p["match"]["id"] == "c9-vs-neb-citadel"
    assert p["map"]["id"] == "citadel"
    assert len(p["rounds"]) == 24
    assert len(p["players"] if "players" in p else p["match"]["players"]) == 10
    assert p["summary"]["c9_score"] == 13
    assert "trajectories" in p and len(p["trajectories"]) == 24
    assert p["rotation"]["threshold_px_s"] == 55.0
    assert client.get("/api/matches/does-not-exist").status_code == 404


def test_api_upload_and_sample_import(client):
    with SAMPLE_PATH.open("rb") as fh:
        r = client.post("/api/matches/upload", files={"file": ("c9_scrim_citadel_grid.jsonl", fh, "application/x-ndjson")})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["match"]["source"] == "uploaded"
    assert body["ingested_events"] > 20000
    assert body["normalized_frames"] > 20000
    new_id = body["match"]["id"]
    assert new_id != "c9-vs-neb-citadel"
    assert client.get(f"/api/matches/{new_id}").status_code == 200

    # Raw JSONL body path.
    r2 = client.post("/api/matches/upload", content=SAMPLE_PATH.read_bytes(), headers={"content-type": "application/x-ndjson"})
    assert r2.status_code == 201
    assert r2.json()["match"]["id"] != new_id

    # Bundled sample endpoint.
    r3 = client.post("/api/samples/citadel/import")
    assert r3.status_code == 201
    assert r3.json()["match"]["source"] == "uploaded"

    # Invalid uploads return clean 422s.
    r4 = client.post("/api/matches/upload", content=b"{not json}\n", headers={"content-type": "application/x-ndjson"})
    assert r4.status_code == 422
    r5 = client.post("/api/matches/upload", content=b"", headers={"content-type": "application/x-ndjson"})
    assert r5.status_code == 422


def test_api_counter_strat_and_analyst(client):
    r = client.post(
        "/api/counter-strat",
        json={"match_id": "c9-vs-neb-citadel", "utilities": [{"type": "smoke", "x": 190, "y": 470, "radius": 130}, {"type": "flash", "x": 200, "y": 380, "radius": 110}]},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["match_id"] == "c9-vs-neb-citadel"
    assert 0 <= body["score"] <= 100
    assert body["grade"] in list("SABCDF")
    assert body["affected_sequences"]
    assert body["recommendations"]

    r = client.post("/api/analyst/query", json={"match_id": "c9-vs-neb-citadel", "question": "Build a counter-strat for their A execute"})
    assert r.status_code == 200
    ans = r.json()
    assert ans["intent"] == "counter"
    assert ans["engine"] in ("heuristic", "llm")
    assert ans["citations"]
    assert "Nebula" in ans["answer"]

    assert client.post("/api/analyst/query", json={"match_id": "missing", "question": "hi"}).status_code == 404
    assert client.post("/api/counter-strat", json={"match_id": "missing", "utilities": []}).status_code == 404
    assert client.post("/api/analyst/query", json={"match_id": "c9-vs-neb-citadel", "question": "x"}).status_code == 422
