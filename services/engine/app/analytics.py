"""Pro-coaching analytics for StratusGrid.

DuckDB is the analytical source of truth for round, economy, player and
first-duel aggregations (see sql/tactical_views.sql). Python/NumPy handles
geometry-heavy work: 4s/220px utility clustering, trade-spacing checks,
rotation velocity windows and the interactive counter-strat evaluator.
"""

from __future__ import annotations

import math
import time
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from typing import Any, Iterable

import duckdb
import numpy as np
import pandas as pd
from scipy.ndimage import gaussian_filter  # noqa: F401  (used by optional hotspot helpers)

from .maps import (
    get_map,
    nearest_callout,
    site_at,
    site_center,
    tactical_for,
)
from .models import (
    AnalystQueryRequest,
    AnalystResponse,
    BUY_TIERS,
    Citation,
    CounterSequenceHit,
    CounterSightlineHit,
    CounterStratRequest,
    CounterStratResponse,
    CounterRoundDisruption,
    CounterUtility,
    CounterUtilityResult,
    ExecuteSequence,
    KillEvent,
    MatchPayload,
    MatchSummary,
    PlayerInfo,
    PlayerStat,
    Point,
    RotationAnalysis,
    RotationEvent,
    RotationProfile,
    RoundSummary,
    SiteSplit,
    Trajectory,
    UTILITY_LABELS,
    UtilityCast,
    clamp,
)

UTILITY_CLUSTER_WINDOW_S = 4.0
UTILITY_CLUSTER_RADIUS = 220.0
TRADE_RADIUS = 180.0
TRADE_WINDOW_S = 3.5
ROTATION_THRESHOLD_PX_S = 55.0
ROTATION_WINDOW_S = 6.0
ROTATION_SETUP_SETTLE_S = 5.8

EXECUTE_TYPE_FACTOR = {"smoke": 1.0, "flash": 0.90, "wall": 0.86, "incendiary": 0.74}
SIGHTLINE_TYPE_FACTOR = {"smoke": 1.0, "wall": 1.0, "flash": 0.56, "incendiary": 0.36}


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------


def _pos(traj: Trajectory | dict[str, Any] | None, t: float) -> tuple[float, float]:
    if traj is None:
        return (0.0, 0.0)
    xs = traj.xs if isinstance(traj, Trajectory) else traj["xs"]
    ys = traj.ys if isinstance(traj, Trajectory) else traj["ys"]
    if not xs or not ys:
        return (0.0, 0.0)
    if t <= 0:
        return (float(xs[0]), float(ys[0]))
    last = min(len(xs), len(ys)) - 1
    if t >= last:
        return (float(xs[last]), float(ys[last]))
    i = int(math.floor(t))
    j = min(i + 1, last)
    u = t - i
    return (float(xs[i]) + (float(xs[j]) - float(xs[i])) * u, float(ys[i]) + (float(ys[j]) - float(ys[i])) * u)


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def segment_circle_fraction(
    a: tuple[float, float],
    b: tuple[float, float],
    cx: float,
    cy: float,
    radius: float,
) -> float:
    """Fraction of segment a->b that lies inside the circle."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    fx, fy = a[0] - cx, a[1] - cy
    qa = dx * dx + dy * dy
    if qa < 1e-9:
        return 1.0 if (fx * fx + fy * fy) <= radius * radius else 0.0
    qb = 2.0 * (fx * dx + fy * dy)
    qc = fx * fx + fy * fy - radius * radius
    disc = qb * qb - 4.0 * qa * qc
    if disc <= 0:
        # Either entirely outside or tangent; check midpoint for fully-inside degenerate cases.
        mid_inside = ((a[0] + b[0]) / 2 - cx) ** 2 + ((a[1] + b[1]) / 2 - cy) ** 2 <= radius * radius
        return 1.0 if mid_inside else 0.0
    root = math.sqrt(disc)
    u1 = (-qb - root) / (2.0 * qa)
    u2 = (-qb + root) / (2.0 * qa)
    lo, hi = max(0.0, min(u1, u2)), min(1.0, max(u1, u2))
    return max(0.0, hi - lo)


def polyline_length(points: list[tuple[float, float]]) -> float:
    return sum(_dist(points[i], points[i + 1]) for i in range(len(points) - 1))


def polyline_circle_fraction(points: list[tuple[float, float]], cx: float, cy: float, radius: float) -> float:
    total = polyline_length(points)
    if total <= 1e-9:
        return 0.0
    covered = 0.0
    for i in range(len(points) - 1):
        seg_len = _dist(points[i], points[i + 1])
        if seg_len <= 1e-9:
            continue
        covered += seg_len * segment_circle_fraction(points[i], points[i + 1], cx, cy, radius)
    return clamp(covered / total, 0.0, 1.0)


def polyline_union_coverage(points: list[tuple[float, float]], utilities: list[CounterUtility]) -> float:
    """Length-weighted fraction of a polyline covered by any utility circle."""
    total = polyline_length(points)
    if total <= 1e-9 or not utilities:
        return 0.0
    samples = max(24, int(total / 4.0))
    hit = 0
    # Sample uniformly by arc length using NumPy interpolation.
    cum = np.zeros(len(points))
    for i in range(1, len(points)):
        cum[i] = cum[i - 1] + _dist(points[i - 1], points[i])
    targets = np.linspace(0.0, total, samples, endpoint=False)
    xs = np.interp(targets, cum, [p[0] for p in points])
    ys = np.interp(targets, cum, [p[1] for p in points])
    covered = np.zeros(samples, dtype=bool)
    for u in utilities:
        covered |= ((xs - u.x) ** 2 + (ys - u.y) ** 2) <= (u.radius**2)
    return float(covered.mean()) if samples else 0.0


def cast_union_coverage(casts: list[UtilityCast], utilities: list[CounterUtility]) -> float:
    if not casts:
        return 0.0
    covered = 0
    for c in casts:
        if any(_dist((c.x, c.y), (u.x, u.y)) <= u.radius for u in utilities):
            covered += 1
    return covered / len(casts)


# ---------------------------------------------------------------------------
# DuckDB warehouse
# ---------------------------------------------------------------------------


def _default_sql_path() -> Path:
    return Path(__file__).resolve().parent.parent / "sql" / "tactical_views.sql"


class TelemetryWarehouse:
    """In-memory DuckDB warehouse with the DataGrip-compatible tactical views."""

    def __init__(self, payload: MatchPayload, sql_path: Path | None = None) -> None:
        self.payload = payload
        self.con = duckdb.connect(database=":memory:")
        self.sql_path = sql_path or _default_sql_path()
        self._load_tables()
        self._apply_views()

    # -- loading ------------------------------------------------------------

    def _load_tables(self) -> None:
        p = self.payload
        players = p.match.players
        team_short = {t.id: t.short_name for t in p.match.teams}
        players_df = pd.DataFrame(
            [
                {
                    "player_id": pl.id,
                    "name": pl.name,
                    "team_id": pl.team_id,
                    "team_short": team_short.get(pl.team_id, pl.team_id),
                    "role": pl.role,
                    "agent": pl.agent,
                    "is_sniper": pl.is_sniper,
                    "is_focus": pl.is_focus,
                }
                for pl in players
            ]
        )
        rounds_df = pd.DataFrame(
            [
                {
                    "round_no": r.round,
                    "attack_team_id": r.attack_team_id,
                    "defense_team_id": r.defense_team_id,
                    "c9_side": r.c9_side,
                    "winner_team_id": r.winner_team_id,
                    "c9_won": r.c9_won,
                    "buy_tier_attack": r.buy_tier_attack,
                    "buy_tier_defense": r.buy_tier_defense,
                    "buy_tier_c9": r.buy_tier_c9,
                    "buy_tier_opp": r.buy_tier_opp,
                    "buy_diff_c9": r.buy_diff_c9,
                    "loadout_c9": r.loadout_c9,
                    "loadout_opp": r.loadout_opp,
                    "site": r.site,
                    "planted": r.planted,
                    "plant_time": r.plant_time,
                    "round_end_time": r.round_end_time,
                    "timeline_max": r.timeline_max,
                    "end_reason": r.end_reason,
                    "round_type": r.round_type,
                    "round_size": r.utility_casts,
                    "win_prob_pre": r.win_prob_pre,
                    "win_prob_post": r.win_prob_post,
                }
                for r in p.rounds
            ]
        )
        casts_df = pd.DataFrame(
            [
                {
                    "id": c.id,
                    "round_no": c.round,
                    "t": c.t,
                    "team_id": c.team_id,
                    "side": c.side,
                    "player_id": c.player_id,
                    "player_name": c.player_name,
                    "role": c.role,
                    "agent": c.agent,
                    "ability": c.ability,
                    "utility_type": c.utility_type,
                    "x": c.x,
                    "y": c.y,
                    "callout": c.callout,
                    "site": c.site,
                }
                for c in p.utility_casts
            ]
        )
        kills_df = pd.DataFrame(
            [
                {
                    "id": k.id,
                    "round_no": k.round,
                    "t": k.t,
                    "killer_id": k.killer_id,
                    "killer_name": k.killer_name,
                    "killer_team_id": k.killer_team_id,
                    "killer_role": k.killer_role,
                    "killer_agent": k.killer_agent,
                    "victim_id": k.victim_id,
                    "victim_name": k.victim_name,
                    "victim_team_id": k.victim_team_id,
                    "victim_role": k.victim_role,
                    "victim_agent": k.victim_agent,
                    "weapon": k.weapon,
                    "weapon_category": k.weapon_category,
                    "headshot": k.headshot,
                    "first_duel": k.first_duel,
                    "distance": k.distance,
                    "traded": k.traded,
                    "trade_spacing_score": k.trade_spacing_score,
                    "callout": k.callout,
                    "site": k.site,
                    "killer_x": k.killer_x,
                    "killer_y": k.killer_y,
                    "victim_x": k.victim_x,
                    "victim_y": k.victim_y,
                    "killer_elevation": k.killer_elevation,
                    "victim_elevation": k.victim_elevation,
                }
                for k in p.kills
            ]
        )
        plants_df = pd.DataFrame(
            [
                {
                    "round_no": pl.round,
                    "t": pl.t,
                    "player_id": pl.player_id,
                    "player_name": pl.player_name,
                    "team_id": pl.team_id,
                    "site": pl.site,
                    "x": pl.x,
                    "y": pl.y,
                    "callout": pl.callout,
                }
                for pl in p.plants
            ]
        )
        seq_df = pd.DataFrame(
            [
                {
                    "id": s.id,
                    "round_no": s.round,
                    "team_id": s.team_id,
                    "side": s.side,
                    "site": s.site,
                    "name": s.name,
                    "phase": s.phase,
                    "round_size": s.size,
                    "start_t": s.start_t,
                    "end_t": s.end_t,
                    "centroid_x": s.centroid_x,
                    "centroid_y": s.centroid_y,
                    "callout": s.callout,
                    "plant_linked": s.plant_linked,
                }
                for s in p.sequences
            ]
        )
        frames_rows: list[dict[str, Any]] = []
        team_of = {pl.id: pl.team_id for pl in players}
        for rnd_key, per_player in p.trajectories.items():
            round_no = int(rnd_key)
            for pid, traj in per_player.items():
                xs = traj.xs if isinstance(traj, Trajectory) else traj["xs"]
                ys = traj.ys if isinstance(traj, Trajectory) else traj["ys"]
                for t, (x, y) in enumerate(zip(xs, ys)):
                    frames_rows.append(
                        {"round_no": round_no, "player_id": pid, "team_id": team_of.get(pid), "t": float(t), "x": float(x), "y": float(y)}
                    )
        frames_df = pd.DataFrame(frames_rows)
        rot_events_df = pd.DataFrame(
            [
                {
                    "round_no": e.round,
                    "player_id": e.player_id,
                    "player_name": e.player_name,
                    "team_id": e.team_id,
                    "role": e.role,
                    "anchor_site": e.anchor_site,
                    "hit_site": e.hit_site,
                    "trigger_t": e.trigger_t,
                    "trigger_kind": e.trigger_kind,
                    "trigger_callout": e.trigger_callout,
                    "displacement_px": e.displacement_px,
                    "avg_speed_px_s": e.avg_speed_px_s,
                    "over_rotated": e.over_rotated,
                    "threshold_px_s": e.threshold_px_s,
                    "delay_s": e.delay_s,
                }
                for e in p.rotation.events
            ]
        )
        rot_profiles_df = pd.DataFrame(
            [
                {
                    "player_id": pr.player_id,
                    "player_name": pr.player_name,
                    "team_id": pr.team_id,
                    "role": pr.role,
                    "anchor_site": pr.anchor_site,
                    "rounds_evaluated": pr.rounds_evaluated,
                    "avg_speed_px_s": pr.avg_speed_px_s,
                    "max_speed_px_s": pr.max_speed_px_s,
                    "over_rotation_count": pr.over_rotation_count,
                    "over_rotation_rate": pr.over_rotation_rate,
                    "label": pr.label,
                }
                for pr in p.rotation.profiles
            ]
        )
        if rot_events_df.empty:
            rot_events_df = pd.DataFrame(
                columns=["round_no", "player_id", "player_name", "team_id", "role", "anchor_site", "hit_site", "trigger_t", "trigger_kind", "trigger_callout", "displacement_px", "avg_speed_px_s", "over_rotated", "threshold_px_s", "delay_s"]
            )
        if rot_profiles_df.empty:
            rot_profiles_df = pd.DataFrame(
                columns=["player_id", "player_name", "team_id", "role", "anchor_site", "rounds_evaluated", "avg_speed_px_s", "max_speed_px_s", "over_rotation_count", "over_rotation_rate", "label"]
            )
        self.con.register("players", players_df)
        self.con.register("rounds", rounds_df)
        self.con.register("utility_casts", casts_df)
        self.con.register("kills", kills_df)
        self.con.register("plants", plants_df)
        self.con.register("sequences", seq_df)
        self.con.register("player_frames", frames_df)
        self.con.register("rotation_events", rot_events_df)
        self.con.register("rotation_profiles", rot_profiles_df)

    def _apply_views(self) -> None:
        sql = self.sql_path.read_text(encoding="utf-8")
        cleaned_lines = [line for line in sql.splitlines() if not line.strip().startswith("--")]
        for statement in "\n".join(cleaned_lines).split(";"):
            stmt = statement.strip()
            if stmt:
                self.con.execute(stmt)

    # -- query helpers ------------------------------------------------------

    def df(self, sql: str, params: Iterable[Any] | None = None) -> pd.DataFrame:
        return self.con.execute(sql, list(params) if params is not None else None).df()

    def scalar(self, sql: str, params: Iterable[Any] | None = None) -> Any:
        row = self.con.execute(sql, list(params) if params is not None else None).fetchone()
        return row[0] if row else None

    def rows(self, sql: str, params: Iterable[Any] | None = None) -> list[dict[str, Any]]:
        cur = self.con.execute(sql, list(params) if params is not None else None)
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, row)) for row in cur.fetchall()]


# ---------------------------------------------------------------------------
# Utility combo choreography
# ---------------------------------------------------------------------------


def _short_callout(map_id: str, callout_name: str) -> str:
    map_def = get_map(map_id)
    for c in map_def.callouts:
        if c.name == callout_name:
            return c.short
    return callout_name.replace(" ", "-")


def cluster_utility_sequences(
    map_id: str,
    casts: list[UtilityCast],
    rounds_by_num: dict[int, RoundSummary],
    plants_by_round: dict[int, Any],
) -> list[ExecuteSequence]:
    """Cluster casts within 4.0s and 220px into named Execute Sequences."""
    grouped: dict[tuple[int, str, str], list[UtilityCast]] = defaultdict(list)
    for c in casts:
        grouped[(c.round, c.team_id, c.side)].append(c)

    sequences: list[ExecuteSequence] = []
    map_def = get_map(map_id)

    for (round_no, team_id, side), group in grouped.items():
        if len(group) < 2:
            continue
        # Connected components on (dt <= 4.0s, dist <= 220px).
        n = len(group)
        parent = list(range(n))

        def find(i: int) -> int:
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        def union(i: int, j: int) -> None:
            ri, rj = find(i), find(j)
            if ri != rj:
                parent[rj] = ri

        for i in range(n):
            for j in range(i + 1, n):
                a, b = group[i], group[j]
                if abs(a.t - b.t) <= UTILITY_CLUSTER_WINDOW_S + 1e-9 and _dist((a.x, a.y), (b.x, b.y)) <= UTILITY_CLUSTER_RADIUS + 1e-9:
                    union(i, j)

        comps: dict[int, list[UtilityCast]] = defaultdict(list)
        for i, c in enumerate(group):
            comps[find(i)].append(c)

        ordered = sorted(comps.values(), key=lambda cl: (min(c.t for c in cl), min(c.x for c in cl)))
        rsum = rounds_by_num.get(round_no)
        round_site = rsum.site if rsum else None
        planted = bool(rsum.planted) if rsum else False
        plant_time = rsum.plant_time if rsum else None

        for idx, cl in enumerate(ordered):
            if len(cl) < 2:
                continue
            cl = sorted(cl, key=lambda c: (c.t, c.x))
            start_t, end_t = cl[0].t, cl[-1].t
            site_counts: dict[str, int] = defaultdict(int)
            for c in cl:
                if c.site:
                    site_counts[c.site] += 1
            site = max(site_counts, key=site_counts.get) if site_counts else round_site

            if side == "defense":
                phase = "retake" if (planted and plant_time is not None and start_t >= plant_time - 1.0) else "setup"
            else:
                phase = "execute" if (site is None or round_site is None or site == round_site) else "fake"
            plant_linked = bool(side == "attack" and phase == "execute" and planted)

            name = " -> ".join(
                f"{_short_callout(map_id, c.callout)} {UTILITY_LABELS.get(c.utility_type, c.utility_type.title())}" for c in cl
            )
            cx = round(sum(c.x for c in cl) / len(cl), 1)
            cy = round(sum(c.y for c in cl) / len(cl), 1)
            callout = nearest_callout(map_id, cx, cy, site=site).name

            path: list[Point] = [Point(x=round(c.x, 1), y=round(c.y, 1)) for c in cl]
            if side == "attack" and site:
                target: tuple[float, float] | None = None
                plant = plants_by_round.get(round_no)
                if plant_linked and plant is not None and plant.site == site:
                    target = (plant.x, plant.y)
                else:
                    center = site_center(map_id, site)
                    target = (center.x, center.y)
                if target and _dist((path[-1].x, path[-1].y), target) > 18:
                    path.append(Point(x=round(target[0], 1), y=round(target[1], 1)))
            elif side == "defense" and site:
                center = site_center(map_id, site)
                if _dist((path[-1].x, path[-1].y), (center.x, center.y)) > 18:
                    path.append(Point(x=center.x, y=center.y))

            sequences.append(
                ExecuteSequence(
                    id=f"seq-r{round_no}-{side[:3]}-{idx}",
                    round=round_no,
                    team_id=team_id,
                    side=side,  # type: ignore[arg-type]
                    site=site,
                    name=name,
                    start_t=round(start_t, 2),
                    end_t=round(end_t, 2),
                    duration=round(end_t - start_t, 2),
                    centroid_x=cx,
                    centroid_y=cy,
                    callout=callout,
                    cast_ids=[c.id for c in cl],
                    casts=cl,
                    size=len(cl),
                    phase=phase,  # type: ignore[arg-type]
                    plant_linked=plant_linked,
                    path=path,
                )
            )

    sequences.sort(key=lambda s: (s.round, s.start_t, 0 if s.side == "attack" else 1, s.team_id))
    return sequences


# ---------------------------------------------------------------------------
# Kill enrichment: trade-spacing and sightlines
# ---------------------------------------------------------------------------


def annotate_kills(
    kills: list[KillEvent],
    players: list[PlayerInfo],
    trajectories: dict[str, dict[str, Trajectory]],
) -> list[KillEvent]:
    """Populate trade fields, nearest-teammate spacing and sightline kind."""
    by_round: dict[int, list[KillEvent]] = defaultdict(list)
    for k in kills:
        by_round[k.round].append(k)
    team_players: dict[str, list[PlayerInfo]] = defaultdict(list)
    for p in players:
        team_players[p.team_id].append(p)

    enriched: list[KillEvent] = []
    for round_no, rkills in by_round.items():
        rkills.sort(key=lambda k: (k.t, 0 if k.first_duel else 1))
        traj = trajectories.get(str(round_no), {})
        death_time: dict[str, float] = {}
        for k in rkills:
            death_time.setdefault(k.victim_id, k.t)

        for k in rkills:
            victim_pos = _pos(traj.get(k.victim_id), k.t)
            nearest: float | None = None
            for mate in team_players.get(k.victim_team_id, []):
                if mate.id == k.victim_id:
                    continue
                dt = death_time.get(mate.id)
                if dt is not None and dt <= k.t + 1e-6:
                    continue
                d = _dist(victim_pos, _pos(traj.get(mate.id), k.t))
                if nearest is None or d < nearest:
                    nearest = d

            traded = False
            trade_time: float | None = None
            trade_killer_id: str | None = None
            trade_killer_name: str | None = None
            trade_killer_team_id: str | None = None
            for k2 in rkills:
                if k2.t <= k.t + 1e-6 or k2.t - k.t > TRADE_WINDOW_S + 1e-9:
                    continue
                if k2.victim_id != k.killer_id or k2.killer_team_id != k.victim_team_id:
                    continue
                if k2.killer_id == k.victim_id:
                    continue
                killer_death = death_time.get(k2.killer_id)
                if killer_death is not None and killer_death <= k.t + 1e-6:
                    continue
                trade_dist = _dist(victim_pos, _pos(traj.get(k2.killer_id), k.t))
                if trade_dist <= TRADE_RADIUS + 1e-9:
                    traded = True
                    trade_time = round(k2.t, 2)
                    trade_killer_id = k2.killer_id
                    trade_killer_name = k2.killer_name
                    trade_killer_team_id = k2.killer_team_id
                    break

            k.traded = traded
            k.trade_time = trade_time
            k.trade_killer_id = trade_killer_id
            k.trade_killer_name = trade_killer_name
            k.trade_killer_team_id = trade_killer_team_id
            k.nearest_teammate_distance = round(nearest, 1) if nearest is not None else None
            if traded:
                k.trade_spacing_score = 100.0
            elif nearest is None:
                k.trade_spacing_score = 0.0
            else:
                spacing = clamp(100.0 - nearest / 1.8, 0.0, 100.0)
                k.trade_spacing_score = round(spacing * 0.5, 1)

            is_sniper = k.weapon_category == "Long-Range Sniper"
            if k.first_duel and is_sniper:
                k.sightline_kind = "both"
            elif k.first_duel:
                k.sightline_kind = "first_duel"
            elif is_sniper:
                k.sightline_kind = "sniper"
            else:
                k.sightline_kind = None
            enriched.append(k)
    enriched.sort(key=lambda k: (k.round, k.t, 0 if k.first_duel else 1))
    return enriched


# ---------------------------------------------------------------------------
# Rotation velocity & anchor profiler
# ---------------------------------------------------------------------------


def compute_rotation(
    map_id: str,
    rounds: list[RoundSummary],
    casts: list[UtilityCast],
    kills: list[KillEvent],
    players: list[PlayerInfo],
    trajectories: dict[str, dict[str, Trajectory]],
) -> RotationAnalysis:
    team_order: dict[str, list[str]] = defaultdict(list)
    for p in players:
        team_order[p.team_id].append(p.id)
    player_by_id = {p.id: p for p in players}
    tac = tactical_for(map_id)
    anchors = tac["anchors"]
    static_anchor_site = {0: "A", 1: "Mid", 2: "B", 3: "Adaptive", 4: "Adaptive"}
    anchor_coords = {
        0: anchors["a_site"],
        1: anchors["mid"],
        2: anchors["b_site"],
        3: anchors["a_heaven"],
        4: anchors["b_heaven"],
    }

    events: list[RotationEvent] = []
    for rnd in rounds:
        hit_site = rnd.site
        if hit_site not in ("A", "B"):
            continue
        traj = trajectories.get(str(rnd.round), {})
        attack_team = rnd.attack_team_id
        defense_team = rnd.defense_team_id
        opp_site = "B" if hit_site == "A" else "A"

        # Trigger = first attacker utility landing on the hit site, or first
        # attacker contact/kill, whichever happens first.
        site_casts = [c for c in casts if c.round == rnd.round and c.side == "attack" and c.team_id == attack_team and c.site == hit_site]
        first_cast = min(site_casts, key=lambda c: c.t) if site_casts else None
        attacker_kills = [k for k in kills if k.round == rnd.round and k.killer_team_id == attack_team]
        first_kill = min(attacker_kills, key=lambda k: k.t) if attacker_kills else None
        cast_t = first_cast.t if first_cast else None
        kill_t = first_kill.t if first_kill else None
        if cast_t is None and kill_t is None:
            continue
        if cast_t is not None and (kill_t is None or cast_t <= kill_t):
            trigger_t = cast_t
            trigger_kind = "utility"
            trigger_callout = first_cast.callout if first_cast else ""
        else:
            trigger_t = kill_t or 0.0
            trigger_kind = "contact"
            trigger_callout = first_kill.callout if first_kill else ""

        eval_t0 = max(trigger_t, ROTATION_SETUP_SETTLE_S)
        eval_t1 = min(eval_t0 + ROTATION_WINDOW_S, float(rnd.timeline_max))
        dt = eval_t1 - eval_t0
        if dt < 1.0:
            continue

        for idx, pid in enumerate(team_order.get(defense_team, [])):
            p = player_by_id[pid]
            if idx == 3:
                anchor_site = hit_site  # sniper always anchors the site being hit
            elif idx == 4:
                anchor_site = opp_site
            else:
                anchor_site = static_anchor_site[idx]
            if anchor_site == hit_site:
                continue

            ptraj = traj.get(pid)
            if ptraj is None:
                continue
            p0 = _pos(ptraj, eval_t0)
            p1 = _pos(ptraj, eval_t1)
            displacement = _dist(p0, p1)
            speed = displacement / dt
            over = bool(speed >= ROTATION_THRESHOLD_PX_S and anchor_site in ("A", "B"))

            delay: float | None = None
            steps = int(dt / 0.25)
            for s in range(1, steps + 1):
                tt = eval_t0 + s * 0.25
                if _dist(p0, _pos(ptraj, tt)) > 12.0:
                    delay = round(tt - eval_t0, 2)
                    break

            events.append(
                RotationEvent(
                    round=rnd.round,
                    player_id=pid,
                    player_name=p.name,
                    team_id=defense_team,
                    role=p.role,
                    anchor_site=anchor_site,
                    hit_site=hit_site,
                    trigger_t=round(trigger_t, 2),
                    trigger_kind=trigger_kind,  # type: ignore[arg-type]
                    trigger_callout=trigger_callout,
                    displacement_px=round(displacement, 1),
                    avg_speed_px_s=round(speed, 1),
                    over_rotated=over,
                    threshold_px_s=ROTATION_THRESHOLD_PX_S,
                    delay_s=delay,
                )
            )

    profiles: list[RotationProfile] = []
    events_by_player: dict[str, list[RotationEvent]] = defaultdict(list)
    for e in events:
        events_by_player[e.player_id].append(e)

    for p in players:
        idx = team_order[p.team_id].index(p.id)
        evs = events_by_player.get(p.id, [])
        anchor_site = static_anchor_site[idx]
        if not evs:
            if idx == 3:
                label = "Sniper Anchor"
            else:
                label = "Disciplined Anchor"
            profiles.append(
                RotationProfile(
                    player_id=p.id,
                    player_name=p.name,
                    team_id=p.team_id,
                    role=p.role,
                    agent=p.agent,
                    anchor_site=anchor_site,
                    rounds_evaluated=0,
                    avg_speed_px_s=0.0,
                    max_speed_px_s=0.0,
                    avg_displacement_px=0.0,
                    over_rotation_count=0,
                    over_rotation_rate=0.0,
                    avg_reaction_time=None,
                    label=label,
                    anchor_x=float(anchor_coords[idx][0]),
                    anchor_y=float(anchor_coords[idx][1]),
                )
            )
            continue
        speeds = [e.avg_speed_px_s for e in evs]
        disps = [e.displacement_px for e in evs]
        over_count = sum(1 for e in evs if e.over_rotated)
        over_rate = over_count / len(evs)
        delays = [e.delay_s for e in evs if e.delay_s is not None]
        if idx == 3:
            label = "Sniper Anchor"
        elif over_rate >= 0.5:
            label = "Early Rotator"
        elif over_rate >= 0.2:
            label = "Aggressive Rotator"
        elif idx == 1:
            label = "Mid Flex"
        else:
            label = "Disciplined Anchor"
        profiles.append(
            RotationProfile(
                player_id=p.id,
                player_name=p.name,
                team_id=p.team_id,
                role=p.role,
                agent=p.agent,
                anchor_site=anchor_site,
                rounds_evaluated=len(evs),
                avg_speed_px_s=round(sum(speeds) / len(speeds), 1),
                max_speed_px_s=round(max(speeds), 1),
                avg_displacement_px=round(sum(disps) / len(disps), 1),
                over_rotation_count=over_count,
                over_rotation_rate=round(over_rate, 3),
                avg_reaction_time=round(sum(delays) / len(delays), 2) if delays else None,
                label=label,
                anchor_x=float(anchor_coords[idx][0]),
                anchor_y=float(anchor_coords[idx][1]),
            )
        )

    events.sort(key=lambda e: (e.round, 0 if e.team_id == "c9" else 1, e.player_id))
    return RotationAnalysis(
        profiles=profiles,
        events=events,
        threshold_px_s=ROTATION_THRESHOLD_PX_S,
        window_s=ROTATION_WINDOW_S,
    )


# ---------------------------------------------------------------------------
# Win probability
# ---------------------------------------------------------------------------


@lru_cache(maxsize=None)
def _series_win_prob(c9_score: int, opp_score: int) -> float:
    if c9_score >= 13:
        return 1.0
    if opp_score >= 13:
        return 0.0
    if c9_score == 12 and opp_score == 12:
        return 0.5
    return 0.5 * _series_win_prob(c9_score + 1, opp_score) + 0.5 * _series_win_prob(c9_score, opp_score + 1)


def attach_win_probabilities(rounds: list[RoundSummary], focus_team_id: str = "c9") -> None:
    c9_score = 0
    opp_score = 0
    for rnd in rounds:
        diff = c9_score - opp_score
        side_adj = 0.028 if rnd.c9_side == "attack" else -0.012
        buy_adj = 0.09 * math.tanh(rnd.buy_diff_c9 / 1800.0)
        pre_p = clamp(0.5 + 0.035 * diff + side_adj + buy_adj, 0.06, 0.94)
        pre = pre_p * _series_win_prob(c9_score + 1, opp_score) + (1.0 - pre_p) * _series_win_prob(c9_score, opp_score + 1)
        if rnd.c9_won:
            c9_score += 1
        else:
            opp_score += 1
        post = _series_win_prob(c9_score, opp_score)
        rnd.score_c9 = c9_score
        rnd.score_opp = opp_score
        rnd.win_prob_pre = round(pre, 4)
        rnd.win_prob_post = round(post, 4)


# ---------------------------------------------------------------------------
# Match summary (DuckDB-driven)
# ---------------------------------------------------------------------------


def build_summary(warehouse: TelemetryWarehouse, payload: MatchPayload) -> MatchSummary:
    p = payload
    focus = p.match.focus_team_id
    rounds = p.rounds
    rounds_n = len(rounds) or 1
    first_duels = int(warehouse.scalar("SELECT COUNT(*) FROM v_first_duels") or 0)
    c9_fd = int(warehouse.scalar("SELECT COUNT(*) FROM v_first_duels WHERE killer_team_id = ?", [focus]) or 0)
    sniper_kills = int(warehouse.scalar("SELECT COUNT(*) FROM v_sniper_kills") or 0)
    c9_sniper = int(warehouse.scalar("SELECT COUNT(*) FROM v_sniper_kills WHERE killer_team_id = ?", [focus]) or 0)
    attack_rounds = [r for r in rounds if r.c9_side == "attack"]
    defense_rounds = [r for r in rounds if r.c9_side == "defense"]
    planted = [r for r in rounds if r.planted and r.plant_time is not None]
    avg_plant = round(sum(r.plant_time or 0.0 for r in planted) / len(planted), 1) if planted else None
    traded_kills = sum(1 for k in p.kills if k.traded)

    site_rows = warehouse.rows(
        """
        SELECT
            site,
            COUNT(*) AS rounds,
            SUM(CASE WHEN c9_side = 'attack' THEN 1 ELSE 0 END) AS c9_attack_rounds,
            SUM(CASE WHEN c9_side = 'attack' AND c9_won THEN 1 ELSE 0 END) AS c9_attack_wins,
            SUM(CASE WHEN c9_side = 'defense' THEN 1 ELSE 0 END) AS c9_defense_rounds,
            SUM(CASE WHEN c9_side = 'defense' AND c9_won THEN 1 ELSE 0 END) AS c9_defense_wins,
            SUM(CASE WHEN planted THEN 1 ELSE 0 END) AS planted_rounds
        FROM v_round_economy
        WHERE site IS NOT NULL
        GROUP BY site
        ORDER BY site
        """
    )
    site_split = [
        SiteSplit(
            site=str(row["site"]),
            rounds=int(row["rounds"]),
            c9_attack_rounds=int(row["c9_attack_rounds"] or 0),
            c9_attack_wins=int(row["c9_attack_wins"] or 0),
            c9_defense_rounds=int(row["c9_defense_rounds"] or 0),
            c9_defense_wins=int(row["c9_defense_wins"] or 0),
            plant_rate=round((row["planted_rounds"] or 0) / max(1, row["rounds"]), 3),
        )
        for row in site_rows
    ]

    impact = warehouse.rows(
        """
        SELECT player_id, name, team_id, team_short, role, agent, kills, deaths, first_kills, sniper_kills, traded_deaths
        FROM v_player_impact
        """
    )
    kills_by_player: dict[str, set[int]] = defaultdict(set)
    traded_by_player: dict[str, set[int]] = defaultdict(set)
    deaths_by_player: dict[str, set[int]] = defaultdict(set)
    for k in p.kills:
        kills_by_player[k.killer_id].add(k.round)
        deaths_by_player[k.victim_id].add(k.round)
        if k.traded:
            traded_by_player[k.victim_id].add(k.round)
    player_stats: list[PlayerStat] = []
    order = {pl.id: i for i, pl in enumerate(p.match.players)}
    for row in sorted(impact, key=lambda r: order.get(r["player_id"], 99)):
        pid = row["player_id"]
        kills_n = int(row["kills"] or 0)
        deaths_n = int(row["deaths"] or 0)
        first_kills = int(row["first_kills"] or 0)
        sniper_n = int(row["sniper_kills"] or 0)
        traded_deaths = int(row["traded_deaths"] or 0)
        kast_rounds = 0
        for r in range(1, rounds_n + 1):
            if r in kills_by_player[pid] or r in traded_by_player[pid] or r not in deaths_by_player[pid]:
                kast_rounds += 1
        kast = round(kast_rounds / rounds_n * 100.0, 1)
        rating = round((kills_n + 0.45 * traded_deaths + 0.30 * (rounds_n - deaths_n) + 0.5 * first_kills + 0.35 * sniper_n) / rounds_n * 10.0, 2)
        player_stats.append(
            PlayerStat(
                player_id=pid,
                name=row["name"],
                team_id=row["team_id"],
                team_short=row["team_short"],
                role=row["role"],
                agent=row["agent"],
                kills=kills_n,
                deaths=deaths_n,
                first_kills=first_kills,
                first_deaths=int(sum(1 for k in p.kills if k.first_duel and k.victim_id == pid)),
                sniper_kills=sniper_n,
                traded_deaths=traded_deaths,
                kast_pct=kast,
                rating=rating,
            )
        )
    player_stats.sort(key=lambda s: (0 if s.team_id == focus else 1, -s.rating))

    return MatchSummary(
        rounds=rounds_n,
        c9_score=rounds[-1].score_c9 if rounds else 0,
        opp_score=rounds[-1].score_opp if rounds else 0,
        total_kills=len(p.kills),
        total_utility_casts=len(p.utility_casts),
        execute_sequences=len(p.sequences),
        attack_execute_sequences=sum(1 for s in p.sequences if s.side == "attack" and s.phase == "execute"),
        first_duels=first_duels,
        c9_first_duel_wins=c9_fd,
        sniper_kills=sniper_kills,
        c9_sniper_kills=c9_sniper,
        opp_sniper_kills=sniper_kills - c9_sniper,
        avg_plant_time=avg_plant,
        plant_rate=round(len(planted) / rounds_n, 3),
        c9_attack_win_rate=round(sum(1 for r in attack_rounds if r.c9_won) / max(1, len(attack_rounds)), 3),
        c9_defense_win_rate=round(sum(1 for r in defense_rounds if r.c9_won) / max(1, len(defense_rounds)), 3),
        traded_kill_rate=round(traded_kills / max(1, len(p.kills)), 3),
        site_split=site_split,
        player_stats=player_stats,
    )


# ---------------------------------------------------------------------------
# "What-If" Counter-Strat evaluator
# ---------------------------------------------------------------------------


def _grade(score: float) -> str:
    if score >= 85:
        return "S"
    if score >= 70:
        return "A"
    if score >= 55:
        return "B"
    if score >= 40:
        return "C"
    if score >= 20:
        return "D"
    return "F"


def evaluate_counter_strat(payload: MatchPayload, request: CounterStratRequest) -> CounterStratResponse:
    map_id = payload.map.id
    target_team_id = request.target_team_id or payload.match.opponent_team_id
    target_rounds = [r for r in payload.rounds if r.attack_team_id == target_team_id]
    if request.site:
        target_rounds = [r for r in target_rounds if r.site == request.site]
    if request.round_ids:
        wanted = set(request.round_ids)
        subset = [r for r in target_rounds if r.round in wanted]
        if subset:
            target_rounds = subset
    evaluated_rounds = [r.round for r in target_rounds]
    round_set = set(evaluated_rounds)

    sequences = [
        s
        for s in payload.sequences
        if s.side == "attack"
        and s.team_id == target_team_id
        and s.round in round_set
        and (not request.site or s.site == request.site)
    ]
    sightlines = [
        k
        for k in payload.sightlines
        if k.round in round_set
        and k.killer_team_id == target_team_id
        and (not request.site or k.site == request.site)
    ]

    utilities = [
        CounterUtility(
            id=u.id or f"util-{i + 1}",
            type=u.type,
            x=u.x,
            y=u.y,
            radius=u.radius,
            label=u.label,
        )
        for i, u in enumerate(request.utilities)
    ]

    base = {
        "match_id": payload.match.id,
        "evaluated_rounds": evaluated_rounds,
        "total_target_sequences": len(sequences),
        "total_target_sightlines": len(sightlines),
    }

    if not evaluated_rounds:
        return CounterStratResponse(
            **base,
            score=0.0,
            grade="F",
            headline="No target rounds in scope — widen the round filter.",
            breakdown={"execute_disruption": 0.0, "sightline_denial": 0.0, "round_coverage": 0.0},
            utilities=[],
            affected_sequences=[],
            blocked_sightlines=[],
            round_disruptions=[],
            recommendations=["Select at least one round where the opponent is on attack, then place a smoke on their execute path."],
            source="engine",
        )

    if not utilities:
        return CounterStratResponse(
            **base,
            score=0.0,
            grade="F",
            headline="No counter-utility placed — arm the tool and click the map.",
            breakdown={"execute_disruption": 0.0, "sightline_denial": 0.0, "round_coverage": 0.0},
            utilities=[],
            affected_sequences=[],
            blocked_sightlines=[],
            round_disruptions=[
                CounterRoundDisruption(round=r.round, site=r.site, disruption=0.0, sequences_hit=[], sightlines_blocked=0, planted=r.planted)
                for r in target_rounds
            ],
            recommendations=[
                "Drop a Defensive Smoke on the execute choke (e.g. A Main / B Main) to cut entry paths and plant-linked utility.",
                "Layer a Counter-Flash on the site entry to deny first-duel sightlines.",
                "Aim for 1 smoke + 1 flash per contested site to maximise round coverage.",
            ],
            source="engine",
        )

    seq_weight = lambda s: (0.32 if s.phase == "fake" else 1.0) * (1.1 if s.plant_linked else 1.0)
    total_seq_weight = sum(seq_weight(s) for s in sequences) or 1.0

    # ---- Sequence coverage ------------------------------------------------
    seq_union_cov: dict[str, float] = {}
    seq_union_cast: dict[str, float] = {}
    seq_factor: dict[str, float] = {}
    seq_hit_flag: dict[str, bool] = {}
    seq_per_util: dict[str, dict[str, float]] = {}
    for s in sequences:
        pts = [(pt.x, pt.y) for pt in s.path]
        union_path = polyline_union_coverage(pts, utilities)
        union_cast = cast_union_coverage(s.casts, utilities)
        combined = max(union_path, union_cast)
        covering = [
            u
            for u in utilities
            if polyline_circle_fraction(pts, u.x, u.y, u.radius) > 0.02
            or any(_dist((c.x, c.y), (u.x, u.y)) <= u.radius for c in s.casts)
        ]
        factor = max((EXECUTE_TYPE_FACTOR.get(u.type, 0.8) for u in covering), default=0.0)
        seq_union_cov[s.id] = combined
        seq_union_cast[s.id] = union_cast
        seq_factor[s.id] = factor
        seq_hit_flag[s.id] = combined >= 0.18
        seq_per_util[s.id] = {}
        for u in utilities:
            p_cov = polyline_circle_fraction(pts, u.x, u.y, u.radius)
            c_cov = cast_union_coverage(s.casts, [u])
            seq_per_util[s.id][u.id or ""] = max(p_cov, c_cov)

    def seq_effect(s: ExecuteSequence) -> float:
        if not seq_hit_flag.get(s.id):
            return 0.0
        return seq_union_cov[s.id] * seq_weight(s) * seq_factor[s.id]

    execute_disruption = clamp(sum(seq_effect(s) for s in sequences) / total_seq_weight * 100.0, 0.0, 100.0)

    # ---- Sightline denial -------------------------------------------------
    sight_blocked: dict[str, float] = {}
    sight_per_util: dict[str, dict[str, float]] = {}
    total_sight_weight = 0.0
    weighted_sight = 0.0
    for k in sightlines:
        w = 1.35 if k.weapon_category == "Long-Range Sniper" else 1.0
        total_sight_weight += w
        per_util: dict[str, float] = {}
        for u in utilities:
            frac = segment_circle_fraction((k.killer_x, k.killer_y), (k.victim_x, k.victim_y), u.x, u.y, u.radius)
            per_util[u.id or ""] = frac * SIGHTLINE_TYPE_FACTOR.get(u.type, 0.5)
        sight_per_util[k.id] = per_util
        best = max(per_util.values(), default=0.0)
        sight_blocked[k.id] = clamp(best, 0.0, 1.0)
        weighted_sight += sight_blocked[k.id] * w
    sightline_denial = clamp(weighted_sight / total_sight_weight * 100.0, 0.0, 100.0) if total_sight_weight > 0 else 0.0

    # ---- Round disruption -------------------------------------------------
    seq_by_round: dict[int, list[ExecuteSequence]] = defaultdict(list)
    for s in sequences:
        seq_by_round[s.round].append(s)
    sight_by_round: dict[int, list[KillEvent]] = defaultdict(list)
    for k in sightlines:
        sight_by_round[k.round].append(k)
    round_disruptions: list[CounterRoundDisruption] = []
    covered_rounds = 0
    for r in target_rounds:
        r_seqs = seq_by_round.get(r.round, [])
        if r_seqs:
            r_sw = sum(seq_weight(s) for s in r_seqs) or 1.0
            seq_component = sum(seq_effect(s) for s in r_seqs) / r_sw
        else:
            seq_component = 0.0
        r_sights = sight_by_round.get(r.round, [])
        if r_sights:
            r_ww = sum(1.35 if k.weapon_category == "Long-Range Sniper" else 1.0 for k in r_sights)
            sight_component = sum(sight_blocked[k.id] * (1.35 if k.weapon_category == "Long-Range Sniper" else 1.0) for k in r_sights) / r_ww
        else:
            sight_component = 0.0
        if not r_seqs and not r_sights:
            disruption = 0.0
        else:
            disruption = clamp((0.66 * seq_component + 0.34 * sight_component) * 100.0, 0.0, 100.0)
        hit_ids = [s.id for s in r_seqs if seq_hit_flag.get(s.id)]
        blocked_n = sum(1 for k in r_sights if sight_blocked[k.id] >= 0.25)
        if disruption >= 20.0:
            covered_rounds += 1
        round_disruptions.append(
            CounterRoundDisruption(
                round=r.round,
                site=r.site,
                disruption=round(disruption, 1),
                sequences_hit=hit_ids,
                sightlines_blocked=blocked_n,
                planted=r.planted,
            )
        )
    round_coverage = covered_rounds / max(1, len(target_rounds)) * 100.0

    score = round(clamp(0.48 * execute_disruption + 0.34 * sightline_denial + 0.18 * round_coverage, 0.0, 100.0), 1)
    grade = _grade(score)

    # ---- Per-utility attribution -----------------------------------------
    utility_results: list[CounterUtilityResult] = []
    for u in utilities:
        uid = u.id or ""
        util_exec = sum(seq_per_util[s.id].get(uid, 0.0) * seq_weight(s) * EXECUTE_TYPE_FACTOR.get(u.type, 0.8) for s in sequences) / total_seq_weight * 100.0
        util_sight = (
            sum(sight_per_util[k.id].get(uid, 0.0) * (1.35 if k.weapon_category == "Long-Range Sniper" else 1.0) for k in sightlines) / total_sight_weight * 100.0
            if total_sight_weight > 0
            else 0.0
        )
        seq_n = sum(1 for s in sequences if seq_per_util[s.id].get(uid, 0.0) >= 0.18)
        sight_n = sum(1 for k in sightlines if sight_per_util[k.id].get(uid, 0.0) >= 0.25)
        rounds_n = len(
            {
                s.round
                for s in sequences
                if seq_per_util[s.id].get(uid, 0.0) >= 0.18
            }
            | {k.round for k in sightlines if sight_per_util[k.id].get(uid, 0.0) >= 0.25}
        )
        utility_results.append(
            CounterUtilityResult(
                id=uid or f"util-{len(utility_results) + 1}",
                type=u.type,
                x=u.x,
                y=u.y,
                radius=u.radius,
                label=u.label,
                execute_disruption=round(clamp(util_exec, 0.0, 100.0), 1),
                sightline_denial=round(clamp(util_sight, 0.0, 100.0), 1),
                sequences_intersected=seq_n,
                sightlines_intersected=sight_n,
                rounds_covered=rounds_n,
            )
        )

    # ---- Hit lists --------------------------------------------------------
    affected_sequences: list[CounterSequenceHit] = []
    for s in sequences:
        if not seq_hit_flag.get(s.id):
            continue
        affected_sequences.append(
            CounterSequenceHit(
                sequence_id=s.id,
                name=s.name,
                round=s.round,
                site=s.site,
                phase=s.phase,
                path_coverage=round(seq_union_cov[s.id], 3),
                cast_coverage=round(seq_union_cast[s.id], 3),
                weight=round(seq_weight(s), 2),
                start_t=s.start_t,
                end_t=s.end_t,
            )
        )
    affected_sequences.sort(key=lambda h: (-h.path_coverage, -h.weight, h.round))

    blocked_sightlines: list[CounterSightlineHit] = []
    for k in sightlines:
        if sight_blocked[k.id] < 0.25:
            continue
        blocked_sightlines.append(
            CounterSightlineHit(
                kill_id=k.id,
                round=k.round,
                t=k.t,
                killer_name=k.killer_name,
                victim_name=k.victim_name,
                weapon=k.weapon,
                weapon_category=k.weapon_category,
                blocked_fraction=round(sight_blocked[k.id], 3),
                distance=k.distance,
            )
        )
    blocked_sightlines.sort(key=lambda h: (-h.blocked_fraction, h.round))

    # ---- Recommendations --------------------------------------------------
    recommendations: list[str] = []
    if affected_sequences:
        top = affected_sequences[0]
        top_util = max(utility_results, key=lambda u: u.execute_disruption + u.sightline_denial)
        top_callout = nearest_callout(map_id, top_util.x, top_util.y).name
        recommendations.append(
            f"Your {top_util.type} at {top_callout} cuts {round(top.path_coverage * 100)}% of \"{top.name}\" (Round {top.round}) — it hits {top_util.sequences_intersected} execute sequence(s) across {top_util.rounds_covered} round(s)."
        )
    if blocked_sightlines:
        b = blocked_sightlines[0]
        recommendations.append(
            f"Angle denial: {b.killer_name}'s {b.weapon} sightline over {b.victim_name} (Round {b.round}) is {round(b.blocked_fraction * 100)}% blocked — that removes a {b.weapon_category.lower()} first-duel threat."
        )
    untouched = [s for s in sequences if not seq_hit_flag.get(s.id)]
    if untouched:
        gap = max(untouched, key=lambda s: seq_weight(s))
        gap_callout = nearest_callout(map_id, gap.centroid_x, gap.centroid_y, site=gap.site).name
        gap_rounds = sorted({s.round for s in untouched})[:4]
        recommendations.append(
            f"Coverage gap: {len(untouched)} execute sequence(s) remain untouched (e.g. Round {gap.round} \"{gap.name}\"). A second utility near {gap_callout} would close rounds {', '.join(str(r) for r in gap_rounds)}."
        )
    if utility_results:
        best_sight = max(utility_results, key=lambda u: u.sightline_denial)
        best_exec = max(utility_results, key=lambda u: u.execute_disruption)
        if best_sight.id != best_exec.id:
            recommendations.append(
                f"Split your setup: {best_exec.type} is doing the path denial ({best_exec.execute_disruption:.0f}%) while {best_sight.type} owns the sightline denial ({best_sight.sightline_denial:.0f}%). Keep both layers."
            )
    if score >= 70:
        recommendations.append(
            f"Keep this setup: it disrupts {covered_rounds}/{len(target_rounds)} target rounds. Re-test it against the opposite site to build a full map veto package."
        )
    elif not recommendations:
        recommendations.append("Try moving your utility onto the execute choke or the first-duel sightline; current placement barely intersects the opponent's paths.")

    headline = f"{grade}-tier counter-strat · {score:.0f}% projected disruption across {len(target_rounds)} target rounds"
    return CounterStratResponse(
        **base,
        score=score,
        grade=grade,
        headline=headline,
        breakdown={
            "execute_disruption": round(execute_disruption, 1),
            "sightline_denial": round(sightline_denial, 1),
            "round_coverage": round(round_coverage, 1),
        },
        utilities=utility_results,
        affected_sequences=affected_sequences,
        blocked_sightlines=blocked_sightlines,
        round_disruptions=round_disruptions,
        recommendations=recommendations[:5],
        source="engine",
    )


# ---------------------------------------------------------------------------
# Optional spatial hotspot helper (NumPy + SciPy KDE)
# ---------------------------------------------------------------------------


def hotspot_summary(points: list[tuple[float, float]], sigma: float = 45.0, top_k: int = 3) -> list[dict[str, float]]:
    """Gaussian KDE hotspots on a 20x20 grid (used for narrative summaries)."""
    if not points:
        return []
    arr = np.asarray(points, dtype=float)
    hist, x_edges, y_edges = np.histogram2d(arr[:, 0], arr[:, 1], bins=20, range=[[0, 1000], [0, 1000]])
    density = gaussian_filter(hist, sigma=sigma / 50.0)
    flat_idx = np.argsort(density.ravel())[::-1][:top_k]
    out: list[dict[str, float]] = []
    for idx in flat_idx:
        if density.ravel()[idx] <= 0:
            continue
        xi, yi = np.unravel_index(idx, density.shape)
        out.append(
            {
                "x": round(float((x_edges[xi] + x_edges[xi + 1]) / 2), 1),
                "y": round(float((y_edges[yi] + y_edges[yi + 1]) / 2), 1),
                "weight": round(float(density[xi, yi]), 2),
            }
        )
    return out
