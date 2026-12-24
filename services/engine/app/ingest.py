"""GRID-style JSONL ingestion and affine normalisation.

Two input shapes are supported:
  1. StratusGrid's flattened GRID-style event stream (used by the bundled
     `data/samples/c9_scrim_citadel_grid.jsonl` and produced by generator.py).
  2. Best-effort GRID envelopes (`{"events": [...]}`) from raw match feeds.

Everything is normalised onto the [0, 1000] x [0, 1000] tactical plane before
analytics run, so uploaded telemetry follows the exact same pipeline as the
deterministic pro-scrim datasets.
"""

from __future__ import annotations

import json
import math
import zlib
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Iterable

from .analytics import (
    TelemetryWarehouse,
    annotate_kills,
    attach_win_probabilities,
    build_summary,
    cluster_utility_sequences,
    compute_rotation,
)
from .maps import (
    get_map,
    nearest_callout,
    raw_bounds_dict,
    site_at,
    site_center,
)
from .models import (
    BUY_TIERS,
    KillEvent,
    MapDefinition,
    MatchInfo,
    MatchPayload,
    MatchSummary,
    PlayerInfo,
    PlantEvent,
    RoundSummary,
    TeamInfo,
    Trajectory,
    UTILITY_TYPES,
    UtilityCast,
    normalize_point,
)

# Loadout defaults for tier inference.
TIER_LOADOUT: dict[str, int] = {"Pistol": 800, "Eco": 1250, "Force": 3150, "Bonus": 4050, "Full Buy": 4900}
TEMPLATE_IDS: tuple[str, ...] = ("citadel", "harborline", "foundry")
ROLE_TEMPLATE: list[tuple[str, str]] = [
    ("Duelist", "Ember"),
    ("Controller", "Cirrus"),
    ("Initiator", "Sonar"),
    ("Sentinel", "Bastion"),
    ("Controller", "Halo"),
]
ROLE_TEMPLATE_OPP: list[tuple[str, str]] = [
    ("Duelist", "Rook"),
    ("Controller", "Cirrus"),
    ("Initiator", "Riptide"),
    ("Sentinel", "Lattice"),
    ("Controller", "Halo"),
]
COUNTRY_TEMPLATE = ["US", "CA", "DK", "SE", "KR", "BR", "FR", "DE", "JP", "PL"]


class IngestError(ValueError):
    """Raised when uploaded telemetry cannot be mapped onto the schema."""


@dataclass
class CompiledMatch:
    payload: MatchPayload
    warehouse: TelemetryWarehouse
    ingested_events: int
    normalized_frames: int
    warnings: list[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Parsing helpers
# ---------------------------------------------------------------------------


def parse_jsonl(payload: str | bytes) -> list[dict[str, Any]]:
    """Parse JSONL (also tolerates a single JSON array or object)."""
    if isinstance(payload, bytes):
        try:
            text = payload.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise IngestError("File must be UTF-8 encoded JSONL.") from exc
    else:
        text = payload.lstrip("\ufeff")
    text = text.strip()
    if not text:
        raise IngestError("The uploaded file is empty.")
    # Single JSON document (array or object) is accepted as a convenience.
    if text[0] in "[{":
        try:
            doc = json.loads(text)
        except json.JSONDecodeError:
            doc = None
        if isinstance(doc, list):
            return [d for d in doc if isinstance(d, dict)]
        if isinstance(doc, dict) and "events" in doc and isinstance(doc["events"], list) and "type" not in doc:
            return [doc]
    records: list[dict[str, Any]] = []
    for lineno, line in enumerate(text.splitlines(), start=1):
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError as exc:
            raise IngestError(f"Invalid JSON on line {lineno}: {exc.msg}") from exc
        if isinstance(obj, dict):
            records.append(obj)
        elif isinstance(obj, list):
            records.extend(o for o in obj if isinstance(o, dict))
    if not records:
        raise IngestError("No JSON objects found in the upload.")
    return records


def flatten_events(records: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Flatten GRID envelopes into event dicts, preserving envelope metadata."""
    out: list[dict[str, Any]] = []
    for rec in records:
        if isinstance(rec.get("events"), list) and "type" not in rec:
            for child in rec["events"]:
                if not isinstance(child, dict):
                    continue
                c = dict(child)
                c.setdefault("_envelope_occurred_at", rec.get("occurredAt"))
                c.setdefault("_envelope_sequence", rec.get("sequenceNumber"))
                c.setdefault("_series_id", rec.get("seriesId"))
                out.append(c)
        else:
            out.append(rec)
    return out


def _f(value: Any, default: float = 0.0) -> float:
    try:
        if value is None:
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def _b(value: Any, default: bool = False) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in ("1", "true", "yes", "y")
    if value is None:
        return default
    return bool(value)


def _s(value: Any, default: str = "") -> str:
    return str(value) if value is not None else default


def _parse_iso(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _normalize_utility_type(raw: Any) -> str:
    s = _s(raw, "smoke").strip().lower().replace("_", " ").replace("-", " ")
    if "smoke" in s or "cloud" in s or "veil" in s or "mist" in s or "shroud" in s:
        return "smoke"
    if "flash" in s or "blind" in s or "pop" in s or "dazzle" in s:
        return "flash"
    if "recon" in s or "sonar" in s or "pulse" in s or "scan" in s or "dart" in s or "echo" in s:
        return "recon"
    if "incend" in s or "molly" in s or "fire" in s or "burn" in s or "scorch" in s or "frag" in s or "shard" in s:
        return "incendiary"
    if "wall" in s or "barrier" in s or "bulwark" in s:
        return "wall"
    if "trap" in s or "wire" in s or "lock" in s or "snare" in s or "node" in s:
        return "trap"
    if "suppress" in s or "stun" in s or "concuss" in s:
        return "flash"
    return "smoke"


def _infer_tier(loadout: int, round_no: int) -> str:
    if round_no in (1, 13):
        return "Pistol"
    if loadout < 1700:
        return "Eco"
    if loadout < 3300:
        return "Force"
    if loadout < 4400:
        return "Bonus"
    return "Full Buy"


def _trajectory_from_samples(
    samples: list[tuple[float, float, float]],
    max_t: int,
    fallback: tuple[float, float],
) -> Trajectory:
    """Interpolate sparse (t, x, y) samples into 1 Hz arrays of length max_t+1."""
    xs: list[float] = []
    ys: list[float] = []
    if not samples:
        return Trajectory(xs=[round(fallback[0], 2)] * (max_t + 1), ys=[round(fallback[1], 2)] * (max_t + 1))
    samples = sorted(samples, key=lambda s: s[0])
    # Collapse duplicate timestamps (last sample wins).
    collapsed: list[tuple[float, float, float]] = []
    for s in samples:
        if collapsed and abs(s[0] - collapsed[-1][0]) < 1e-6:
            collapsed[-1] = s
        else:
            collapsed.append(s)
    j = 0
    for sec in range(max_t + 1):
        t = float(sec)
        if t <= collapsed[0][0]:
            x, y = collapsed[0][1], collapsed[0][2]
        elif t >= collapsed[-1][0]:
            x, y = collapsed[-1][1], collapsed[-1][2]
        else:
            while j < len(collapsed) - 2 and collapsed[j + 1][0] < t:
                j += 1
            t0, x0, y0 = collapsed[j]
            t1, x1, y1 = collapsed[j + 1]
            u = (t - t0) / (t1 - t0) if t1 > t0 else 1.0
            x, y = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
        xs.append(round(float(x), 2))
        ys.append(round(float(y), 2))
    return Trajectory(xs=xs, ys=ys)


def _spawn_fallback(map_def: MapDefinition, side: str, idx: int) -> tuple[float, float]:
    base = map_def.spawns.attack if side == "attack" else map_def.spawns.defense
    offsets = [(-28, 8), (16, -6), (38, 12), (-10, 18), (-46, -8)]
    ox, oy = offsets[idx % len(offsets)]
    return (max(5.0, min(995.0, base.x + ox)), max(5.0, min(995.0, base.y + oy)))


def _finalize_payload(
    *,
    match: MatchInfo,
    map_def: MapDefinition,
    base_rounds: list[dict[str, Any]],
    casts: list[UtilityCast],
    kills: list[KillEvent],
    plants: list[PlantEvent],
    samples_by_round: dict[int, dict[str, list[tuple[float, float, float]]]],
    source: str,
    warnings: list[str],
    ingested_events: int,
    normalized_frames: int,
) -> CompiledMatch:
    """Shared tail: build trajectories, summaries, analytics, warehouse."""
    players = match.players
    team_by_round_attack = {b["round"]: b["attack_team_id"] for b in base_rounds}
    team_by_round_defense = {b["round"]: b["defense_team_id"] for b in base_rounds}

    # ---- Base rounds ------------------------------------------------------
    rounds: list[RoundSummary] = []
    for b in sorted(base_rounds, key=lambda x: x["round"]):
        rnd = int(b["round"])
        attack_team = b["attack_team_id"]
        defense_team = b["defense_team_id"]
        winner = b["winner_team_id"]
        planted = bool(b.get("planted"))
        plant_time = b.get("plant_time")
        round_end = float(b.get("round_end_time") or 0.0)
        if round_end <= 0:
            round_end = max([k.t for k in kills if k.round == rnd] + [60.0]) + 4.0
        if planted and plant_time is not None and round_end < float(plant_time) + 1.0:
            # Some third-party feeds report post-plant clocks on a different origin.
            round_end = float(plant_time) + 2.5
        timeline_max = max(100, int(math.ceil(round_end)), int(math.ceil((plant_time or 0.0) + 40.0)) if planted else 100)
        timeline_max = min(timeline_max, 180)
        r_casts = [c for c in casts if c.round == rnd]
        r_kills = sorted([k for k in kills if k.round == rnd], key=lambda k: k.t)
        first_blood = next((k for k in r_kills if k.first_duel), None)
        win_players = [p for p in players if p.team_id == winner]
        if b.get("mvp_player_id"):
            mvp_id = b["mvp_player_id"]
        else:
            counts: dict[str, int] = defaultdict(int)
            for k in r_kills:
                if k.killer_team_id == winner:
                    counts[k.killer_id] += 1
            mvp_id = max(win_players, key=lambda p: counts.get(p.id, 0)).id if win_players else players[0].id
        mvp_player = next((p for p in players if p.id == mvp_id), win_players[0] if win_players else players[0])
        site = b.get("site")
        if site not in ("A", "B"):
            site = None
        buy_attack = b.get("buy_tier_attack") or "Full Buy"
        buy_defense = b.get("buy_tier_defense") or "Full Buy"
        if buy_attack not in BUY_TIERS:
            buy_attack = "Full Buy"
        if buy_defense not in BUY_TIERS:
            buy_defense = "Full Buy"
        loadout_attack = int(b.get("loadout_attack") or TIER_LOADOUT.get(buy_attack, 4000))
        loadout_defense = int(b.get("loadout_defense") or TIER_LOADOUT.get(buy_defense, 4000))
        c9_side = "attack" if attack_team == match.focus_team_id else "defense"
        buy_c9 = buy_attack if c9_side == "attack" else buy_defense
        buy_opp = buy_defense if c9_side == "attack" else buy_attack
        loadout_c9 = loadout_attack if c9_side == "attack" else loadout_defense
        loadout_opp = loadout_defense if c9_side == "attack" else loadout_attack
        rounds.append(
            RoundSummary(
                round=rnd,
                attack_team_id=attack_team,
                defense_team_id=defense_team,
                c9_side=c9_side,  # type: ignore[arg-type]
                winner_team_id=winner,
                winner_side="attack" if winner == attack_team else "defense",
                c9_won=winner == match.focus_team_id,
                buy_tier_attack=buy_attack,
                buy_tier_defense=buy_defense,
                buy_tier_c9=buy_c9,
                buy_tier_opp=buy_opp,
                loadout_attack=loadout_attack,
                loadout_defense=loadout_defense,
                loadout_c9=loadout_c9,
                loadout_opp=loadout_opp,
                buy_diff_c9=loadout_c9 - loadout_opp,
                site=site,
                planted=planted,
                plant_time=round(float(plant_time), 2) if plant_time is not None else None,
                round_end_time=round(round_end, 2),
                timeline_max=timeline_max,
                end_reason=b.get("end_reason") or "elimination",
                mvp_id=mvp_player.id,
                mvp_name=mvp_player.name,
                mvp_team_id=mvp_player.team_id,
                mvp_role=mvp_player.role,
                mvp_agent=mvp_player.agent,
                score_c9=0,
                score_opp=0,
                first_blood_killer_id=first_blood.killer_id if first_blood else None,
                first_blood_victim_id=first_blood.victim_id if first_blood else None,
                first_blood_team_id=first_blood.killer_team_id if first_blood else None,
                first_blood_time=first_blood.t if first_blood else None,
                trades=sum(1 for k in r_kills if k.traded),
                utility_casts=len(r_casts),
                execute_sequence_ids=[],
                win_prob_pre=0.5,
                win_prob_post=0.5,
                round_type=b.get("round_type") or ("pistol" if rnd in (1, 13) else "execute"),
                clutch=bool(b.get("clutch", False)),
            )
        )
    if not rounds:
        raise IngestError("No complete rounds could be parsed from the upload.")

    # ---- Trajectories -----------------------------------------------------
    player_index = {p.id: i for i, p in enumerate(players)}
    team_players: dict[str, list[PlayerInfo]] = defaultdict(list)
    for p in players:
        team_players[p.team_id].append(p)
    trajectories: dict[str, dict[str, Trajectory]] = {}
    for rnd in rounds:
        per_player: dict[str, Trajectory] = {}
        rnd_samples = samples_by_round.get(rnd.round, {})
        for p in players:
            idx = team_players[p.team_id].index(p)
            side = "attack" if p.team_id == rnd.attack_team_id else "defense"
            fallback = _spawn_fallback(map_def, side, idx)
            per_player[p.id] = _trajectory_from_samples(rnd_samples.get(p.id, []), int(rnd.timeline_max), fallback)
        trajectories[str(rnd.round)] = per_player

    # ---- Kills enrichment -------------------------------------------------
    kills = annotate_kills(kills, players, trajectories)
    kills.sort(key=lambda k: (k.round, k.t, 0 if k.first_duel else 1))
    sightlines = [k for k in kills if k.sightline_kind is not None]

    # ---- Sequences & rotation --------------------------------------------
    rounds_by_num = {r.round: r for r in rounds}
    plants_by_round = {p.round: p for p in plants}
    sequences = cluster_utility_sequences(map_def.id, casts, rounds_by_num, plants_by_round)
    for r in rounds:
        r.execute_sequence_ids = [s.id for s in sequences if s.round == r.round]
        r.trades = sum(1 for k in kills if k.round == r.round and k.traded)

    rotation = compute_rotation(map_def.id, rounds, casts, kills, players, trajectories)

    # ---- Win probability & scores ----------------------------------------
    attach_win_probabilities(rounds, match.focus_team_id)
    match.score_c9 = rounds[-1].score_c9
    match.score_opp = rounds[-1].score_opp
    match.round_count = len(rounds)

    # ---- Placeholder payload -> warehouse -> real summary -----------------
    dummy = MatchSummary.model_construct(
        rounds=len(rounds),
        c9_score=match.score_c9,
        opp_score=match.score_opp,
        total_kills=len(kills),
        total_utility_casts=len(casts),
        execute_sequences=len(sequences),
        attack_execute_sequences=0,
        first_duels=sum(1 for k in kills if k.first_duel),
        c9_first_duel_wins=0,
        sniper_kills=0,
        c9_sniper_kills=0,
        opp_sniper_kills=0,
        avg_plant_time=None,
        plant_rate=0.0,
        c9_attack_win_rate=0.0,
        c9_defense_win_rate=0.0,
        traded_kill_rate=0.0,
        site_split=[],
        player_stats=[],
    )
    payload = MatchPayload(
        match=match,
        map=map_def,
        rounds=rounds,
        utility_casts=sorted(casts, key=lambda c: (c.round, c.t)),
        kills=kills,
        sightlines=sightlines,
        plants=sorted(plants, key=lambda p: (p.round, p.t)),
        sequences=sequences,
        rotation=rotation,
        trajectories=trajectories,
        summary=dummy,
        generated_at=datetime.now(timezone.utc).isoformat(),
    )
    warehouse = TelemetryWarehouse(payload)
    payload.summary = build_summary(warehouse, payload)
    return CompiledMatch(
        payload=payload,
        warehouse=warehouse,
        ingested_events=ingested_events,
        normalized_frames=normalized_frames,
        warnings=warnings,
    )


# ---------------------------------------------------------------------------
# Native StratusGrid / GRID-style flattened schema
# ---------------------------------------------------------------------------


def _compile_native(events: list[dict[str, Any]], match_id_override: str | None, source: str = "uploaded") -> CompiledMatch:
    warnings: list[str] = []
    meta_event = next((e for e in events if e.get("type") == "match-started"), None)
    if meta_event is None:
        raise IngestError("Missing a `match-started` event. Include match metadata, teams and players.")
    raw_bounds = meta_event.get("raw_bounds") or {}
    map_key = _s(meta_event.get("map_id") or meta_event.get("map") or meta_event.get("map_name") or "citadel").lower()
    map_def = get_map(map_key)
    bounds = {
        "min_x": _f(raw_bounds.get("min_x"), map_def.raw_bounds.min_x),
        "max_x": _f(raw_bounds.get("max_x"), map_def.raw_bounds.max_x),
        "min_y": _f(raw_bounds.get("min_y"), map_def.raw_bounds.min_y),
        "max_y": _f(raw_bounds.get("max_y"), map_def.raw_bounds.max_y),
    }
    if bounds["max_x"] <= bounds["min_x"] or bounds["max_y"] <= bounds["min_y"]:
        bounds = raw_bounds_dict(map_def)
        warnings.append("Invalid raw_bounds in match-started; fell back to the map template bounds.")

    raw_teams = meta_event.get("teams") or []
    if not raw_teams or len(raw_teams) < 2:
        raise IngestError("`match-started` must define at least two teams in `teams`.")
    focus_team_id = _s(meta_event.get("focus_team_id") or raw_teams[0].get("id"))
    opponent_team_id = next((_s(t.get("id")) for t in raw_teams if _s(t.get("id")) != focus_team_id), _s(raw_teams[1].get("id")))
    focus_team_id = next((_s(t.get("id")) for t in raw_teams if _s(t.get("id")) == focus_team_id), _s(raw_teams[0].get("id")))

    teams: list[TeamInfo] = []
    for i, t in enumerate(raw_teams):
        tid = _s(t.get("id") or f"team-{i + 1}")
        teams.append(
            TeamInfo(
                id=tid,
                name=_s(t.get("name"), tid.upper()),
                short_name=_s(t.get("short_name") or t.get("short"), _s(t.get("name"), tid).upper()[:3]),
                score=0,
                is_focus=tid == focus_team_id,
                color=_s(t.get("color"), "#00AEEF" if tid == focus_team_id else "#F43F5E"),
            )
        )
    team_names = {t.id: t.name for t in teams}
    raw_players = meta_event.get("players") or []
    if len(raw_players) < 2:
        raise IngestError("`match-started` must define players in `players` (at least one per team).")
    players: list[PlayerInfo] = []
    for i, p in enumerate(raw_players):
        pid = _s(p.get("id") or f"player-{i + 1}")
        tid = _s(p.get("team_id") or focus_team_id)
        role = _s(p.get("role"), "Duelist")
        if role not in ("Controller", "Initiator", "Sentinel", "Duelist"):
            role = "Duelist"
        players.append(
            PlayerInfo(
                id=pid,
                name=_s(p.get("name"), pid),
                team_id=tid,
                team_name=_s(p.get("team_name"), team_names.get(tid, tid)),
                role=role,
                agent=_s(p.get("agent"), "Ember"),
                number=int(_f(p.get("number"), i + 1)),
                country=_s(p.get("country"), "US"),
                is_sniper=_b(p.get("is_sniper"), role == "Sentinel"),
                is_focus=tid == focus_team_id,
            )
        )
    player_by_id = {p.id: p for p in players}

    # Ordered pass: collect round starts/ends and sub-events.
    round_starts: dict[int, dict[str, Any]] = {}
    round_ends: dict[int, dict[str, Any]] = {}
    casts: list[UtilityCast] = []
    kills: list[KillEvent] = []
    plants: list[PlantEvent] = []
    samples_by_round: dict[int, dict[str, list[tuple[float, float, float]]]] = defaultdict(lambda: defaultdict(list))
    frame_count = 0
    current_round = 0
    for e in events:
        etype = _s(e.get("type"))
        if etype == "round-started":
            rnd = int(_f(e.get("round"), len(round_starts) + 1))
            current_round = rnd
            round_starts[rnd] = e
        elif etype == "round-ended":
            rnd = int(_f(e.get("round"), current_round))
            round_ends[rnd] = e
        elif etype == "player-frame":
            rnd = int(_f(e.get("round"), current_round))
            pid = _s(e.get("player_id"))
            if rnd <= 0 or pid not in player_by_id:
                continue
            pt = normalize_point(_f(e.get("x")), _f(e.get("y")), bounds, e.get("z"))
            samples_by_round[rnd][pid].append((_f(e.get("t")), pt["x"], pt["y"]))
            frame_count += 1
        elif etype == "ability-used":
            rnd = int(_f(e.get("round"), current_round))
            pid = _s(e.get("player_id"))
            p = player_by_id.get(pid)
            pt = normalize_point(_f(e.get("x")), _f(e.get("y")), bounds, e.get("z"))
            utype = _normalize_utility_type(e.get("utility_type") or e.get("ability_type") or e.get("ability"))
            if utype not in UTILITY_TYPES:
                utype = "smoke"
            team_id = _s(e.get("team_id"), p.team_id if p else focus_team_id)
            rs = round_starts.get(rnd, {})
            side = _s(e.get("side"))
            if side not in ("attack", "defense"):
                side = "attack" if team_id == rs.get("attack_team_id") else "defense"
            site = e.get("site")
            if site not in ("A", "B"):
                site = site_at(map_def.id, pt["x"], pt["y"])
            callout = _s(e.get("callout"), nearest_callout(map_def.id, pt["x"], pt["y"], site=site).name)
            t = _f(e.get("t"))
            casts.append(
                UtilityCast(
                    id=_s(e.get("id"), f"cast-r{rnd}-{len(casts) + 1}"),
                    round=rnd,
                    t=round(t, 2),
                    team_id=team_id,
                    side=side,  # type: ignore[arg-type]
                    player_id=pid,
                    player_name=_s(e.get("player_name"), p.name if p else pid),
                    role=_s(e.get("role"), p.role if p else "Controller"),
                    agent=_s(e.get("agent"), p.agent if p else "Cirrus"),
                    ability=_s(e.get("ability"), utype.title()),
                    utility_type=utype,
                    x=pt["x"],
                    y=pt["y"],
                    elevation=pt["elevation"],
                    callout=callout,
                    site=site,
                )
            )
            if p is not None and rnd > 0:
                samples_by_round[rnd][pid].append((t, pt["x"], pt["y"]))
        elif etype == "player-killed":
            rnd = int(_f(e.get("round"), current_round))
            kid = _s(e.get("killer_id"))
            vid = _s(e.get("victim_id"))
            kp = player_by_id.get(kid)
            vp = player_by_id.get(vid)
            t = _f(e.get("t"))
            vpt = normalize_point(_f(e.get("x")), _f(e.get("y")), bounds, e.get("z"))
            kx_raw = e.get("killer_x", e.get("x"))
            ky_raw = e.get("killer_y", e.get("y"))
            kpt = normalize_point(_f(kx_raw, _f(e.get("x"))), _f(ky_raw, _f(e.get("y"))), bounds, e.get("killer_z", e.get("z")))
            killer_team = _s(e.get("killer_team_id"), kp.team_id if kp else focus_team_id)
            victim_team = _s(e.get("victim_team_id"), vp.team_id if vp else opponent_team_id)
            weapon = _s(e.get("weapon"), "VK-7 Rifle")
            wcat = _s(e.get("weapon_category"))
            if wcat not in ("Long-Range Sniper", "Heavy Rifle", "Tactical Sidearm", "SMG"):
                wcat = "Long-Range Sniper" if "sniper" in weapon.lower() or "horizon" in weapon.lower() or "longbow" in weapon.lower() else "Heavy Rifle"
            site = e.get("site")
            if site not in ("A", "B"):
                site = site_at(map_def.id, vpt["x"], vpt["y"])
            kills.append(
                KillEvent(
                    id=_s(e.get("id"), f"kill-r{rnd}-{len(kills) + 1}"),
                    round=rnd,
                    t=round(t, 2),
                    killer_id=kid,
                    killer_name=_s(e.get("killer_name"), kp.name if kp else kid),
                    killer_team_id=killer_team,
                    killer_role=_s(e.get("killer_role"), kp.role if kp else "Duelist"),
                    killer_agent=_s(e.get("killer_agent"), kp.agent if kp else "Ember"),
                    victim_id=vid,
                    victim_name=_s(e.get("victim_name"), vp.name if vp else vid),
                    victim_team_id=victim_team,
                    victim_role=_s(e.get("victim_role"), vp.role if vp else "Controller"),
                    victim_agent=_s(e.get("victim_agent"), vp.agent if vp else "Cirrus"),
                    weapon=weapon,
                    weapon_category=wcat,
                    headshot=_b(e.get("headshot")),
                    first_duel=_b(e.get("first_duel")),
                    killer_x=kpt["x"],
                    killer_y=kpt["y"],
                    victim_x=vpt["x"],
                    victim_y=vpt["y"],
                    killer_elevation=kpt["elevation"],
                    victim_elevation=vpt["elevation"],
                    distance=round(math.hypot(kpt["x"] - vpt["x"], kpt["y"] - vpt["y"]), 1),
                    callout=_s(e.get("callout"), nearest_callout(map_def.id, vpt["x"], vpt["y"], site=site).name),
                    site=site,
                )
            )
            if rnd > 0:
                samples_by_round[rnd][kid].append((t, kpt["x"], kpt["y"]))
                samples_by_round[rnd][vid].append((t, vpt["x"], vpt["y"]))
        elif etype == "spike-planted":
            rnd = int(_f(e.get("round"), current_round))
            pid = _s(e.get("player_id"))
            p = player_by_id.get(pid)
            pt = normalize_point(_f(e.get("x")), _f(e.get("y")), bounds, e.get("z"))
            site = e.get("site")
            if site not in ("A", "B"):
                site = site_at(map_def.id, pt["x"], pt["y"]) or "A"
            plants.append(
                PlantEvent(
                    round=rnd,
                    t=round(_f(e.get("t")), 2),
                    player_id=pid,
                    player_name=_s(e.get("player_name"), p.name if p else pid),
                    team_id=_s(e.get("team_id"), p.team_id if p else focus_team_id),
                    site=site,
                    x=pt["x"],
                    y=pt["y"],
                    callout=_s(e.get("callout"), nearest_callout(map_def.id, pt["x"], pt["y"], site=site).name),
                    elevation=pt["elevation"],
                )
            )
            if rnd > 0:
                samples_by_round[rnd][pid].append((_f(e.get("t")), pt["x"], pt["y"]))
        # match-ended and unknown event types are ignored.

    if not round_starts:
        raise IngestError("No `round-started` events found in the upload.")
    if not round_ends:
        raise IngestError("No `round-ended` events found in the upload.")

    # Ensure first_duel exists per round: mark the earliest kill if none flagged.
    kills_by_round: dict[int, list[KillEvent]] = defaultdict(list)
    for k in kills:
        kills_by_round[k.round].append(k)
    for rnd, rk in kills_by_round.items():
        if rk and not any(k.first_duel for k in rk):
            min(rk, key=lambda k: k.t).first_duel = True

    plants_by_round = {p.round: p for p in plants}
    base_rounds: list[dict[str, Any]] = []
    for rnd in sorted(round_starts):
        rs = round_starts[rnd]
        re = round_ends.get(rnd)
        if re is None:
            warnings.append(f"Round {rnd} has no round-ended event and was skipped.")
            continue
        attack_team = _s(rs.get("attack_team_id"))
        defense_team = _s(rs.get("defense_team_id"))
        if attack_team not in team_names or defense_team not in team_names:
            raise IngestError(f"Round {rnd} references unknown team ids ({attack_team!r}, {defense_team!r}).")
        winner = _s(re.get("winner_team_id"))
        if winner not in (attack_team, defense_team):
            raise IngestError(f"Round {rnd} has an invalid winner_team_id {winner!r}.")
        plant = plants_by_round.get(rnd)
        planted = _b(re.get("planted"), plant is not None)
        if plant is None:
            planted = False
        plant_time = _f(re.get("plant_time"), plant.t if plant else None) if planted else None
        site = re.get("site") if re.get("site") in ("A", "B") else (rs.get("planned_site") if rs.get("planned_site") in ("A", "B") else None)
        if site is None and plant is not None:
            site = plant.site
        if site is None:
            # Infer from kill/cast density around sites.
            scores = {"A": 0.0, "B": 0.0}
            for k in kills_by_round.get(rnd, []):
                for s in map_def.sites:
                    if s.x - 90 <= k.victim_x <= s.x + s.w + 90 and s.y - 90 <= k.victim_y <= s.y + s.h + 90:
                        scores[s.id] += 1
            for c in casts:
                if c.round == rnd and c.side == "attack" and c.site in scores:
                    scores[c.site] += 0.5
            site = "A" if scores["A"] >= scores["B"] else "B"
        tier_attack = _s(rs.get("buy_tier_attack"), _infer_tier(int(_f(rs.get("loadout_attack"), 4000)), rnd))
        tier_defense = _s(rs.get("buy_tier_defense"), _infer_tier(int(_f(rs.get("loadout_defense"), 4000)), rnd))
        end_reason = _s(re.get("end_reason"), "elimination")
        base_rounds.append(
            {
                "round": rnd,
                "attack_team_id": attack_team,
                "defense_team_id": defense_team,
                "winner_team_id": winner,
                "buy_tier_attack": tier_attack,
                "buy_tier_defense": tier_defense,
                "loadout_attack": int(_f(rs.get("loadout_attack"), TIER_LOADOUT.get(tier_attack, 4000))),
                "loadout_defense": int(_f(rs.get("loadout_defense"), TIER_LOADOUT.get(tier_defense, 4000))),
                "site": site,
                "planted": planted,
                "plant_time": plant_time,
                "round_end_time": _f(re.get("t"), max([k.t for k in kills_by_round.get(rnd, [])] + [70.0]) + 4.0),
                "end_reason": end_reason,
                "mvp_player_id": re.get("mvp_player_id"),
                "clutch": _b(re.get("clutch")),
                "round_type": _s(re.get("round_type") or rs.get("round_type"), "pistol" if rnd in (1, 13) else "execute"),
            }
        )

    match = MatchInfo(
        id=match_id_override or _s(meta_event.get("match_id"), f"upload-{zlib.crc32(json.dumps(meta_event, sort_keys=True).encode()) & 0xFFFFFF:06x}"),
        map_id=map_def.id,
        map_name=map_def.name,
        tournament=_s(meta_event.get("tournament"), "GRID Upload"),
        stage=_s(meta_event.get("stage"), "Imported telemetry"),
        date=_s(meta_event.get("date"), datetime.now(timezone.utc).date().isoformat()),
        patch=_s(meta_event.get("patch"), "custom"),
        duration_label=_s(meta_event.get("source_label"), "Uploaded GRID JSONL"),
        focus_team_id=focus_team_id,
        opponent_team_id=opponent_team_id,
        teams=teams,
        players=players,
        score_c9=0,
        score_opp=0,
        round_count=len(base_rounds),
        source=source,  # type: ignore[arg-type]
        source_label=_s(meta_event.get("source_label"), "Uploaded GRID JSONL · affine-normalised"),
        event_count=len(events),
    )
    return _finalize_payload(
        match=match,
        map_def=map_def,
        base_rounds=base_rounds,
        casts=casts,
        kills=kills,
        plants=plants,
        samples_by_round=samples_by_round,
        source=source,
        warnings=warnings,
        ingested_events=len(events),
        normalized_frames=frame_count,
    )


# ---------------------------------------------------------------------------
# Best-effort real GRID envelope adapter
# ---------------------------------------------------------------------------


def _dig(obj: Any, *path: str, default: Any = None) -> Any:
    cur = obj
    for key in path:
        if not isinstance(cur, dict) or key not in cur:
            return default
        cur = cur[key]
    return cur


def _compile_grid_envelopes(events: list[dict[str, Any]], match_id_override: str | None, source: str = "uploaded") -> CompiledMatch:
    warnings: list[str] = [
        "Imported GRID envelopes were mapped onto an original StratusGrid template floorplan (Citadel / Harborline / Foundry).",
        "Real-feed roles, agents and weapon classes are inferred when the feed omits them.",
    ]
    round_starts_raw: list[dict[str, Any]] = []
    for e in events:
        if e.get("type") == "game-started-round":
            st = _dig(e, "actor", "state")
            if isinstance(st, dict) and st.get("teams"):
                round_starts_raw.append(e)
    if not round_starts_raw:
        raise IngestError("Unsupported JSONL: no `match-started` (StratusGrid schema) or `game-started-round` (GRID envelopes) events were found.")

    # Map metadata from the first complete round state.
    first_state = _dig(round_starts_raw[0], "actor", "state", default={}) or {}
    map_info = first_state.get("map") or {}
    raw_map_name = _s(map_info.get("name"), "imported")
    template_id = TEMPLATE_IDS[zlib.crc32(raw_map_name.encode()) % len(TEMPLATE_IDS)]
    map_def = get_map(template_id)
    bmin = _dig(map_info, "bounds", "min", default={}) or {}
    bmax = _dig(map_info, "bounds", "max", default={}) or {}
    bounds = {
        "min_x": _f(bmin.get("x"), map_def.raw_bounds.min_x),
        "max_x": _f(bmax.get("x"), map_def.raw_bounds.max_x),
        "min_y": _f(bmin.get("y"), map_def.raw_bounds.min_y),
        "max_y": _f(bmax.get("y"), map_def.raw_bounds.max_y),
    }
    if bounds["max_x"] <= bounds["min_x"] or bounds["max_y"] <= bounds["min_y"]:
        bounds = raw_bounds_dict(map_def)

    # Teams & players from the first round state.
    raw_teams = first_state.get("teams") or []
    if len(raw_teams) < 2:
        raise IngestError("GRID `game-started-round` event did not include two teams.")
    team_meta: dict[str, dict[str, Any]] = {}
    focus_team_id: str | None = None
    for t in raw_teams:
        tid = _s(t.get("id"))
        team_meta[tid] = t
        if focus_team_id is None and "cloud9" in _s(t.get("name")).lower():
            focus_team_id = tid
    if focus_team_id is None:
        focus_team_id = _s(raw_teams[0].get("id"))
    opponent_team_id = next(tid for tid in team_meta if tid != focus_team_id)

    teams: list[TeamInfo] = []
    for tid, t in team_meta.items():
        teams.append(
            TeamInfo(
                id=tid,
                name=_s(t.get("name"), tid),
                short_name=_s(t.get("name"), tid).upper()[:3],
                score=0,
                is_focus=tid == focus_team_id,
                color="#00AEEF" if tid == focus_team_id else "#F43F5E",
            )
        )
    players: list[PlayerInfo] = []
    for tid, t in team_meta.items():
        roster = t.get("players") or []
        template = ROLE_TEMPLATE if tid == focus_team_id else ROLE_TEMPLATE_OPP
        for idx, rp in enumerate(roster[:5]):
            pid = _s(rp.get("id"))
            role, agent = template[idx % len(template)]
            players.append(
                PlayerInfo(
                    id=pid,
                    name=_s(rp.get("name"), pid),
                    team_id=tid,
                    team_name=_s(t.get("name"), tid),
                    role=role,
                    agent=agent,
                    number=idx + 1,
                    country=COUNTRY_TEMPLATE[(idx + len(players)) % len(COUNTRY_TEMPLATE)],
                    is_sniper=idx == 3,
                    is_focus=tid == focus_team_id,
                )
            )
    player_by_id = {p.id: p for p in players}
    if len(players) < 2:
        raise IngestError("GRID feed did not include player rosters in `game-started-round`.")

    series_id = _s(next((e.get("_series_id") for e in events if e.get("_series_id")), ""), "")
    if match_id_override:
        match_id = match_id_override
    elif series_id:
        match_id = f"grid-{series_id}"
    else:
        match_id = f"grid-{zlib.crc32(raw_map_name.encode()) & 0xFFFF:06x}"

    # Ordered pass through the feed.
    round_no = 0
    current_round = 0
    round_start_dt: datetime | None = None
    round_attack_team: dict[int, str] = {}
    round_defense_team: dict[int, str] = {}
    round_loadouts: dict[int, tuple[int, int]] = {}
    round_sites: dict[int, str] = {}
    round_started_rounds: list[int] = []
    round_ended: dict[int, dict[str, Any]] = {}
    plant_by_round: dict[int, PlantEvent] = {}
    kills: list[KillEvent] = []
    casts: list[UtilityCast] = []
    plants: list[PlantEvent] = []
    samples_by_round: dict[int, dict[str, list[tuple[float, float, float]]]] = defaultdict(lambda: defaultdict(list))
    first_kill_seen: dict[int, bool] = defaultdict(bool)
    kill_counter: dict[int, int] = defaultdict(int)

    round_clock_seen: dict[int, bool] = defaultdict(bool)
    for e in events:
        etype = _s(e.get("type"))
        occ = _parse_iso(e.get("_envelope_occurred_at"))
        if etype == "series-started-game" and round_no > 0:
            # One uploaded series file can contain several games; ingest the first map only.
            break
        if etype == "game-started-round":
            st = _dig(e, "actor", "state", default={}) or {}
            round_no += 1
            current_round = round_no
            round_started_rounds.append(round_no)
            round_start_dt = occ
            sides: dict[str, str] = {}
            for t in st.get("teams") or []:
                tid = _s(t.get("id"))
                side = _s(t.get("side")).lower()
                sides[tid] = "attack" if side.startswith("attack") else "defense"
                if current_round == 1 and tid in player_by_id:
                    pass
            attack_team = next((tid for tid, s in sides.items() if s == "attack"), focus_team_id)
            defense_team = next((tid for tid, s in sides.items() if s == "defense"), opponent_team_id)
            round_attack_team[current_round] = attack_team
            round_defense_team[current_round] = defense_team
            la = int(_f(next((t.get("loadoutValue") for t in st.get("teams") or [] if _s(t.get("id")) == attack_team), 4000), 4000))
            ld = int(_f(next((t.get("loadoutValue") for t in st.get("teams") or [] if _s(t.get("id")) == defense_team), 4000), 4000))
            round_loadouts[current_round] = (la, ld)
            round_sites[current_round] = "A" if current_round % 2 == 1 else "B"
            continue
        if current_round == 0 or round_start_dt is None or occ is None:
            continue
        # GRID's seriesState game clock counts down from 100 and excludes pauses.
        clock_val: float | None = None
        ss_games = (e.get("seriesState") or {}).get("games") or []
        if ss_games and isinstance(ss_games[0], dict):
            clk = (ss_games[0].get("clock") or {}).get("currentSeconds")
            if isinstance(clk, (int, float)):
                clock_val = float(clk)
        if clock_val is not None:
            if 0.0 < clock_val <= 100.0:
                t = 100.0 - clock_val
                round_clock_seen[current_round] = True
            elif clock_val == 0.0 and round_clock_seen.get(current_round, False):
                t = 100.0
            elif clock_val == 0.0 and etype == "player-used-ability":
                # Pre-round / freeze-time noise before the clock starts ticking.
                continue
            else:
                t = max(0.0, min(100.0, (occ - round_start_dt).total_seconds()))
        else:
            t = max(0.0, min(100.0, (occ - round_start_dt).total_seconds()))

        if etype == "player-used-ability":
            actor = e.get("actor") or {}
            pid = _s(actor.get("id"))
            pos = _dig(actor, "state", "game", "position") or _dig(actor, "state", "position") or {}
            if not pos or "x" not in pos:
                continue
            pt = normalize_point(_f(pos.get("x")), _f(pos.get("y")), bounds, pos.get("z"))
            raw_ability = _s(_dig(e, "target", "state", "name") or _dig(e, "target", "id") or "ability")
            utype = _normalize_utility_type(raw_ability)
            team_id = _s(_dig(actor, "state", "teamId"), focus_team_id)
            side = "attack" if _s(_dig(actor, "state", "side")).lower().startswith("attack") else "defense"
            p = player_by_id.get(pid)
            site = site_at(map_def.id, pt["x"], pt["y"]) or ("A" if side == "attack" and pt["y"] < 500 else None)
            casts.append(
                UtilityCast(
                    id=_s(e.get("id"), f"grid-cast-{len(casts) + 1}"),
                    round=current_round,
                    t=round(t, 2),
                    team_id=team_id,
                    side=side,  # type: ignore[arg-type]
                    player_id=pid,
                    player_name=_s(p.name if p else _dig(actor, "state", "name"), pid),
                    role=_s(p.role if p else "Controller"),
                    agent=_s(p.agent if p else "Cirrus"),
                    ability=raw_ability,
                    utility_type=utype,
                    x=pt["x"],
                    y=pt["y"],
                    elevation=pt["elevation"],
                    callout=nearest_callout(map_def.id, pt["x"], pt["y"], site=site).name,
                    site=site,
                )
            )
            samples_by_round[current_round][pid].append((t, pt["x"], pt["y"]))
        elif etype == "player-killed-player":
            actor = e.get("actor") or {}
            target = e.get("target") or {}
            kid = _s(actor.get("id"))
            vid = _s(target.get("id"))
            kp = player_by_id.get(kid)
            vp = player_by_id.get(vid)
            if kp is None or vp is None:
                continue
            kpos = _dig(actor, "state", "game", "position") or {}
            vpos = _dig(target, "state", "game", "position") or {}
            if "x" not in kpos or "x" not in vpos:
                continue
            kpt = normalize_point(_f(kpos.get("x")), _f(kpos.get("y")), bounds, kpos.get("z"))
            vpt = normalize_point(_f(vpos.get("x")), _f(vpos.get("y")), bounds, vpos.get("z"))
            kill_counter[current_round] += 1
            first_flag = bool(_dig(actor, "state", "round", "firstKill")) or not first_kill_seen[current_round]
            first_kill_seen[current_round] = True
            tier = _infer_tier(round_loadouts.get(current_round, (4000, 4000))[0 if kp.team_id == round_attack_team.get(current_round) else 1], current_round)
            if tier == "Pistol":
                wcat, weapon = "Tactical Sidearm", "P9 Sidearm"
            elif kp.is_sniper and tier in ("Full Buy", "Bonus", "Force"):
                wcat, weapon = "Long-Range Sniper", "Horizon AX"
            elif tier == "Eco":
                wcat, weapon = "SMG", "Wasp-9"
            else:
                wcat, weapon = "Heavy Rifle", "VK-7 Rifle"
            site = site_at(map_def.id, vpt["x"], vpt["y"])
            kills.append(
                KillEvent(
                    id=_s(e.get("id"), f"grid-kill-{current_round}-{kill_counter[current_round]}"),
                    round=current_round,
                    t=round(t, 2),
                    killer_id=kid,
                    killer_name=kp.name,
                    killer_team_id=kp.team_id,
                    killer_role=kp.role,
                    killer_agent=kp.agent,
                    victim_id=vid,
                    victim_name=vp.name,
                    victim_team_id=vp.team_id,
                    victim_role=vp.role,
                    victim_agent=vp.agent,
                    weapon=weapon,
                    weapon_category=wcat,
                    headshot=False,
                    first_duel=first_flag,
                    killer_x=kpt["x"],
                    killer_y=kpt["y"],
                    victim_x=vpt["x"],
                    victim_y=vpt["y"],
                    killer_elevation=kpt["elevation"],
                    victim_elevation=vpt["elevation"],
                    distance=round(math.hypot(kpt["x"] - vpt["x"], kpt["y"] - vpt["y"]), 1),
                    callout=nearest_callout(map_def.id, vpt["x"], vpt["y"], site=site).name,
                    site=site,
                )
            )
            samples_by_round[current_round][kid].append((t, kpt["x"], kpt["y"]))
            samples_by_round[current_round][vid].append((t, vpt["x"], vpt["y"]))
        elif etype == "player-completed-plantBomb":
            actor = e.get("actor") or {}
            pid = _s(actor.get("id"))
            pos = _dig(actor, "state", "game", "position") or {}
            if "x" not in pos:
                continue
            pt = normalize_point(_f(pos.get("x")), _f(pos.get("y")), bounds, pos.get("z"))
            site = site_at(map_def.id, pt["x"], pt["y"]) or round_sites.get(current_round, "A")
            round_sites[current_round] = site
            p = player_by_id.get(pid)
            plant = PlantEvent(
                round=current_round,
                t=round(t, 2),
                player_id=pid,
                player_name=p.name if p else _s(_dig(actor, "state", "name"), pid),
                team_id=_s(p.team_id if p else _dig(actor, "state", "teamId"), focus_team_id),
                site=site,
                x=pt["x"],
                y=pt["y"],
                callout=nearest_callout(map_def.id, pt["x"], pt["y"], site=site).name,
                elevation=pt["elevation"],
            )
            plants.append(plant)
            plant_by_round[current_round] = plant
            samples_by_round[current_round][pid].append((t, pt["x"], pt["y"]))
        elif etype == "team-won-round":
            actor = e.get("actor") or {}
            winner = _s(actor.get("id"))
            if winner not in team_meta:
                continue
            win_type = _s(_dig(actor, "state", "round", "winType")).lower()
            if "defus" in win_type:
                reason = "defuse"
            elif "explod" in win_type:
                reason = "spike"
            elif "time" in win_type:
                reason = "time"
            else:
                reason = "elimination"
            defuser_id = None
            if reason == "defuse":
                # Find the defender closest to the plant at round end.
                plant = plant_by_round.get(current_round)
                if plant is not None:
                    defuser_id = plant.player_id
            round_ended[current_round] = {
                "winner_team_id": winner,
                "end_reason": reason,
                "t": t,
                "defused_by": defuser_id,
            }

    base_rounds: list[dict[str, Any]] = []
    for rnd in round_started_rounds:
        re = round_ended.get(rnd)
        if re is None:
            continue
        plant = plant_by_round.get(rnd)
        site = plant.site if plant else round_sites.get(rnd, "A")
        la, ld = round_loadouts.get(rnd, (4000, 4000))
        base_rounds.append(
            {
                "round": rnd,
                "attack_team_id": round_attack_team.get(rnd, focus_team_id),
                "defense_team_id": round_defense_team.get(rnd, opponent_team_id),
                "winner_team_id": re["winner_team_id"],
                "buy_tier_attack": _infer_tier(la, rnd),
                "buy_tier_defense": _infer_tier(ld, rnd),
                "loadout_attack": la,
                "loadout_defense": ld,
                "site": site,
                "planted": plant is not None,
                "plant_time": plant.t if plant else None,
                "round_end_time": re["t"],
                "end_reason": re["end_reason"],
                "mvp_player_id": None,
                "clutch": False,
                "round_type": "pistol" if rnd in (1, 13) else "execute",
            }
        )
    if not base_rounds:
        raise IngestError("GRID envelopes did not contain any completed rounds (`team-won-round` markers missing).")
    start_date = round_start_dt.date().isoformat() if round_start_dt else datetime.now(timezone.utc).date().isoformat()
    match = MatchInfo(
        id=match_id,
        map_id=map_def.id,
        map_name=map_def.name,
        tournament="GRID Feed Upload",
        stage="Imported series · normalised",
        date=start_date,
        patch="GRID",
        duration_label=f"{len(base_rounds)} rounds · {map_def.name} template",
        focus_team_id=focus_team_id,
        opponent_team_id=opponent_team_id,
        teams=teams,
        players=players,
        score_c9=0,
        score_opp=0,
        round_count=len(base_rounds),
        source=source,  # type: ignore[arg-type]
        source_label=f"Uploaded GRID envelopes · {map_def.name} template geometry",
        event_count=len(events),
    )
    return _finalize_payload(
        match=match,
        map_def=map_def,
        base_rounds=base_rounds,
        casts=casts,
        kills=kills,
        plants=plants,
        samples_by_round=samples_by_round,
        source=source,
        warnings=warnings,
        ingested_events=len(events),
        normalized_frames=sum(len(v) for per in samples_by_round.values() for v in per.values()),
    )


# ---------------------------------------------------------------------------
# Public entry points
# ---------------------------------------------------------------------------


def compile_records(records: list[dict[str, Any]], match_id_override: str | None = None, source: str = "uploaded") -> CompiledMatch:
    events = flatten_events(records)
    if not events:
        raise IngestError("No events found in the upload.")
    types = {_s(e.get("type")) for e in events}
    native_types = {"match-started", "round-started", "round-ended", "ability-used", "player-killed", "player-frame", "spike-planted"}
    grid_types = {"game-started-round", "player-used-ability", "player-killed-player", "player-completed-plantBomb", "team-won-round"}
    if types & native_types:
        return _compile_native(events, match_id_override, source=source)
    if types & grid_types:
        return _compile_grid_envelopes(events, match_id_override, source=source)
    raise IngestError(
        "Unsupported JSONL schema. Provide StratusGrid's GRID-style events "
        "(match-started, round-started, ability-used, player-killed, spike-planted, round-ended) "
        "or GRID envelopes containing game-started-round / player-used-ability / player-killed-player / team-won-round."
    )


def compile_jsonl(payload: str | bytes, match_id_override: str | None = None, source: str = "uploaded") -> CompiledMatch:
    return compile_records(parse_jsonl(payload), match_id_override=match_id_override, source=source)


def compile_file(path: str, match_id_override: str | None = None, source: str = "uploaded") -> CompiledMatch:
    with open(path, "rb") as fh:
        return compile_jsonl(fh.read(), match_id_override=match_id_override, source=source)
