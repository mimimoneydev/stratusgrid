"""Pydantic v2 schemas and coordinate utilities for StratusGrid.

All telemetry is normalised onto a [0, 1000] x [0, 1000] tactical plane. Raw
GRID-style world coordinates are converted with an affine transform per map and
elevation is derived from the raw Z channel.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ROLES: tuple[str, ...] = ("Controller", "Initiator", "Sentinel", "Duelist")
UTILITY_TYPES: tuple[str, ...] = ("smoke", "flash", "recon", "incendiary", "wall", "trap")
WEAPON_CATEGORIES: tuple[str, ...] = (
    "Long-Range Sniper",
    "Heavy Rifle",
    "Tactical Sidearm",
    "SMG",
)
BUY_TIERS: tuple[str, ...] = ("Pistol", "Eco", "Force", "Bonus", "Full Buy")
SIDES: tuple[str, ...] = ("attack", "defense")
ELEVATIONS: tuple[str, ...] = ("Ground", "Elevated/Heaven", "Lower/Underpass")

UTILITY_LABELS: dict[str, str] = {
    "smoke": "Smoke",
    "flash": "Flash",
    "recon": "Recon",
    "incendiary": "Incendiary",
    "wall": "Wall",
    "trap": "Trap",
}

# Raw Z thresholds used by the affine normaliser.
Z_HEAVEN_THRESHOLD = 80.0
Z_UNDERPASS_THRESHOLD = -60.0


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def normalize_axis(value: float, raw_min: float, raw_max: float) -> float:
    """Affine map from raw world units onto the 0..1000 tactical axis."""
    span = raw_max - raw_min
    if span == 0:
        return 500.0
    return round(clamp((value - raw_min) / span * 1000.0, 0.0, 1000.0), 2)


def denormalize_axis(value: float, raw_min: float, raw_max: float) -> float:
    return round(raw_min + clamp(value, 0.0, 1000.0) / 1000.0 * (raw_max - raw_min), 1)


def elevation_from_z(z: float | None) -> str:
    if z is None:
        return "Ground"
    if z >= Z_HEAVEN_THRESHOLD:
        return "Elevated/Heaven"
    if z <= Z_UNDERPASS_THRESHOLD:
        return "Lower/Underpass"
    return "Ground"


def raw_z_for_elevation(elevation: str) -> float:
    if elevation == "Elevated/Heaven":
        return 140.0
    if elevation == "Lower/Underpass":
        return -110.0
    return 0.0


def normalize_point(
    x: float,
    y: float,
    raw_bounds: dict[str, float],
    z: float | None = None,
) -> dict[str, Any]:
    """Normalise a raw world point and attach its elevation tag."""
    return {
        "x": normalize_axis(x, raw_bounds["min_x"], raw_bounds["max_x"]),
        "y": normalize_axis(y, raw_bounds["min_y"], raw_bounds["max_y"]),
        "elevation": elevation_from_z(z),
    }


# ---------------------------------------------------------------------------
# Map geometry
# ---------------------------------------------------------------------------


class RawBounds(BaseModel):
    min_x: float
    max_x: float
    min_y: float
    max_y: float


class Point(BaseModel):
    x: float
    y: float


class RoomDef(BaseModel):
    id: str
    name: str
    x: float
    y: float
    w: float
    h: float
    kind: Literal["lane", "site", "room", "corridor", "spawn"] = "room"
    elevation: str = "Ground"


class SiteDef(BaseModel):
    id: str
    name: str
    x: float
    y: float
    w: float
    h: float
    center: Point
    plant_points: list[Point]


class ElevationDef(BaseModel):
    id: str
    name: str
    kind: Literal["Heaven", "Underpass"]
    x: float
    y: float
    w: float
    h: float
    label_x: float
    label_y: float


class CalloutDef(BaseModel):
    id: str
    name: str
    short: str
    x: float
    y: float
    kind: Literal["site", "lane", "elevation", "spawn", "room"]
    site: str | None = None


class WallDef(BaseModel):
    points: list[list[float]]
    thickness: float = 5.0
    style: Literal["outer", "inner"] = "inner"


class CoverDef(BaseModel):
    x: float
    y: float
    w: float
    h: float
    kind: Literal["crate", "barrier", "box"] = "crate"
    label: str | None = None


class TeleporterDef(BaseModel):
    id: str
    name: str
    entry: Point
    exit: Point
    bidirectional: bool = True


class SpawnDef(BaseModel):
    attack: Point
    defense: Point


class MapDefinition(BaseModel):
    id: str
    name: str
    tagline: str
    description: str
    layout: str
    raw_bounds: RawBounds
    rooms: list[RoomDef]
    sites: list[SiteDef]
    elevations: list[ElevationDef]
    callouts: list[CalloutDef]
    walls: list[WallDef]
    cover: list[CoverDef]
    teleporters: list[TeleporterDef] = Field(default_factory=list)
    spawns: SpawnDef
    accent: str = "#00AEEF"


# ---------------------------------------------------------------------------
# Telemetry
# ---------------------------------------------------------------------------


class TeamInfo(BaseModel):
    id: str
    name: str
    short_name: str
    score: int = 0
    is_focus: bool = False
    color: str


class PlayerInfo(BaseModel):
    id: str
    name: str
    team_id: str
    team_name: str
    role: str
    agent: str
    number: int
    country: str
    is_sniper: bool = False
    is_focus: bool = False


class UtilityCast(BaseModel):
    id: str
    round: int
    t: float
    team_id: str
    side: Literal["attack", "defense"]
    player_id: str
    player_name: str
    role: str
    agent: str
    ability: str
    utility_type: str
    x: float
    y: float
    elevation: str = "Ground"
    callout: str
    site: str | None = None


class Trajectory(BaseModel):
    xs: list[float]
    ys: list[float]


class ExecuteSequence(BaseModel):
    id: str
    round: int
    team_id: str
    side: Literal["attack", "defense"]
    site: str | None = None
    name: str
    start_t: float
    end_t: float
    duration: float
    centroid_x: float
    centroid_y: float
    callout: str
    cast_ids: list[str]
    casts: list[UtilityCast]
    size: int
    phase: Literal["execute", "fake", "retake", "setup"]
    plant_linked: bool = False
    path: list[Point]


class KillEvent(BaseModel):
    id: str
    round: int
    t: float
    killer_id: str
    killer_name: str
    killer_team_id: str
    killer_role: str
    killer_agent: str
    victim_id: str
    victim_name: str
    victim_team_id: str
    victim_role: str
    victim_agent: str
    weapon: str
    weapon_category: str
    headshot: bool = False
    first_duel: bool = False
    killer_x: float
    killer_y: float
    victim_x: float
    victim_y: float
    killer_elevation: str = "Ground"
    victim_elevation: str = "Ground"
    distance: float
    callout: str
    site: str | None = None
    traded: bool = False
    trade_time: float | None = None
    trade_killer_id: str | None = None
    trade_killer_name: str | None = None
    trade_killer_team_id: str | None = None
    nearest_teammate_distance: float | None = None
    trade_spacing_score: float = 0.0
    sightline_kind: Literal["first_duel", "sniper", "both"] | None = None


class PlantEvent(BaseModel):
    round: int
    t: float
    player_id: str
    player_name: str
    team_id: str
    site: str
    x: float
    y: float
    callout: str
    elevation: str = "Ground"


class RoundSummary(BaseModel):
    round: int
    attack_team_id: str
    defense_team_id: str
    c9_side: Literal["attack", "defense"]
    winner_team_id: str
    winner_side: Literal["attack", "defense"]
    c9_won: bool
    buy_tier_attack: str
    buy_tier_defense: str
    buy_tier_c9: str
    buy_tier_opp: str
    loadout_attack: int
    loadout_defense: int
    loadout_c9: int
    loadout_opp: int
    buy_diff_c9: int
    site: str | None = None
    planted: bool = False
    plant_time: float | None = None
    round_end_time: float
    timeline_max: float
    end_reason: str
    mvp_id: str
    mvp_name: str
    mvp_team_id: str
    mvp_role: str
    mvp_agent: str
    score_c9: int
    score_opp: int
    first_blood_killer_id: str | None = None
    first_blood_victim_id: str | None = None
    first_blood_team_id: str | None = None
    first_blood_time: float | None = None
    trades: int = 0
    utility_casts: int = 0
    execute_sequence_ids: list[str] = Field(default_factory=list)
    win_prob_pre: float
    win_prob_post: float
    round_type: str = "execute"
    clutch: bool = False


class RotationProfile(BaseModel):
    player_id: str
    player_name: str
    team_id: str
    role: str
    agent: str
    anchor_site: str
    rounds_evaluated: int
    avg_speed_px_s: float
    max_speed_px_s: float
    avg_displacement_px: float
    over_rotation_count: int
    over_rotation_rate: float
    avg_reaction_time: float | None = None
    label: str
    anchor_x: float
    anchor_y: float


class RotationEvent(BaseModel):
    round: int
    player_id: str
    player_name: str
    team_id: str
    role: str
    anchor_site: str
    hit_site: str
    trigger_t: float
    trigger_kind: Literal["utility", "contact"]
    trigger_callout: str
    displacement_px: float
    avg_speed_px_s: float
    over_rotated: bool
    threshold_px_s: float = 55.0
    delay_s: float | None = None


class RotationAnalysis(BaseModel):
    profiles: list[RotationProfile]
    events: list[RotationEvent]
    threshold_px_s: float = 55.0
    window_s: float = 6.0


class SiteSplit(BaseModel):
    site: str
    rounds: int
    c9_attack_rounds: int
    c9_attack_wins: int
    c9_defense_rounds: int
    c9_defense_wins: int
    plant_rate: float


class PlayerStat(BaseModel):
    player_id: str
    name: str
    team_id: str
    team_short: str
    role: str
    agent: str
    kills: int
    deaths: int
    first_kills: int
    first_deaths: int
    sniper_kills: int
    traded_deaths: int
    kast_pct: float
    rating: float


class MatchSummary(BaseModel):
    rounds: int
    c9_score: int
    opp_score: int
    total_kills: int
    total_utility_casts: int
    execute_sequences: int
    attack_execute_sequences: int
    first_duels: int
    c9_first_duel_wins: int
    sniper_kills: int
    c9_sniper_kills: int
    opp_sniper_kills: int
    avg_plant_time: float | None = None
    plant_rate: float
    c9_attack_win_rate: float
    c9_defense_win_rate: float
    traded_kill_rate: float
    site_split: list[SiteSplit]
    player_stats: list[PlayerStat]


class MatchInfo(BaseModel):
    id: str
    map_id: str
    map_name: str
    tournament: str
    stage: str
    date: str
    patch: str
    duration_label: str
    focus_team_id: str
    opponent_team_id: str
    teams: list[TeamInfo]
    players: list[PlayerInfo]
    score_c9: int
    score_opp: int
    round_count: int
    source: Literal["simulated", "uploaded"] = "simulated"
    source_label: str = "Deterministic pro scrim engine"
    event_count: int = 0


class MatchPayload(BaseModel):
    match: MatchInfo
    map: MapDefinition
    rounds: list[RoundSummary]
    utility_casts: list[UtilityCast]
    kills: list[KillEvent]
    sightlines: list[KillEvent]
    plants: list[PlantEvent]
    sequences: list[ExecuteSequence]
    rotation: RotationAnalysis
    trajectories: dict[str, dict[str, Trajectory]]
    summary: MatchSummary
    generated_at: str


class MatchListItem(BaseModel):
    id: str
    map_id: str
    map_name: str
    opponent_name: str
    opponent_short: str
    score_c9: int
    score_opp: int
    rounds: int
    source: str
    source_label: str
    date: str
    tournament: str
    event_count: int
    c9_attack_win_rate: float
    c9_defense_win_rate: float
    top_execute_name: str | None = None
    top_execute_rounds: int = 0


# ---------------------------------------------------------------------------
# API requests / responses
# ---------------------------------------------------------------------------


class CounterUtility(BaseModel):
    id: str | None = None
    type: Literal["smoke", "flash", "incendiary", "wall"] = "smoke"
    x: float = Field(ge=0, le=1000)
    y: float = Field(ge=0, le=1000)
    radius: float = Field(default=105.0, ge=25, le=260)
    label: str | None = None


class CounterStratRequest(BaseModel):
    match_id: str
    utilities: list[CounterUtility] = Field(default_factory=list, max_length=12)
    round_ids: list[int] | None = None
    target_team_id: str | None = None
    site: Literal["A", "B"] | None = None


class CounterUtilityResult(BaseModel):
    id: str
    type: str
    x: float
    y: float
    radius: float
    label: str | None = None
    execute_disruption: float
    sightline_denial: float
    sequences_intersected: int
    sightlines_intersected: int
    rounds_covered: int


class CounterSequenceHit(BaseModel):
    sequence_id: str
    name: str
    round: int
    site: str | None
    phase: str
    path_coverage: float
    cast_coverage: float
    weight: float
    start_t: float
    end_t: float


class CounterSightlineHit(BaseModel):
    kill_id: str
    round: int
    t: float
    killer_name: str
    victim_name: str
    weapon: str
    weapon_category: str
    blocked_fraction: float
    distance: float


class CounterRoundDisruption(BaseModel):
    round: int
    site: str | None
    disruption: float
    sequences_hit: list[str]
    sightlines_blocked: int
    planted: bool


class CounterStratResponse(BaseModel):
    match_id: str
    score: float
    grade: str
    headline: str
    breakdown: dict[str, float]
    utilities: list[CounterUtilityResult]
    affected_sequences: list[CounterSequenceHit]
    blocked_sightlines: list[CounterSightlineHit]
    round_disruptions: list[CounterRoundDisruption]
    recommendations: list[str]
    evaluated_rounds: list[int]
    total_target_sequences: int
    total_target_sightlines: int
    source: str = "engine"


class AnalystQueryRequest(BaseModel):
    match_id: str
    question: str = Field(min_length=2, max_length=600)
    round_ids: list[int] | None = None

    @field_validator("question")
    @classmethod
    def _strip_question(cls, value: str) -> str:
        return value.strip()


class Citation(BaseModel):
    round: int
    label: str
    detail: str
    t: float | None = None
    kind: str = "round"


class AnalystResponse(BaseModel):
    match_id: str
    question: str
    answer: str
    citations: list[Citation]
    follow_ups: list[str]
    engine: Literal["llm", "heuristic"]
    intent: str
    grounded: bool = True
    evidence_count: int
    latency_ms: float


class UploadResponse(BaseModel):
    match: MatchListItem
    ingested_events: int
    normalized_frames: int
    warnings: list[str] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    matches_loaded: int
    total_events: int
    duckdb_version: str
    llm_configured: bool
    maps: list[str]


class ErrorDetail(BaseModel):
    detail: str


# ---------------------------------------------------------------------------
# Real GRID aggregate scouting
# ---------------------------------------------------------------------------


class GridCitation(BaseModel):
    label: str
    detail: str
    kind: str = "utility"


class GridAnalystRequest(BaseModel):
    question: str = Field(min_length=2, max_length=600)
    team: str | None = None
    map: str | None = None

    @field_validator("question")
    @classmethod
    def _strip_grid_question(cls, value: str) -> str:
        return value.strip()


class GridAnalystResponse(BaseModel):
    team: str
    map: str | None = None
    question: str
    answer: str
    citations: list[GridCitation]
    follow_ups: list[str]
    engine: Literal["llm", "heuristic"]
    intent: str
    grounded: bool = True
    evidence_count: int
    latency_ms: float
