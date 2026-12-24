"""Deterministic, high-fidelity 5v5 tactical telemetry generator.

The generator emits a GRID-style flattened JSONL event stream in *raw* world
coordinates. Downstream ingestion performs the affine normalisation onto the
0..1000 tactical plane, exactly as it does for uploaded telemetry.

Three complete 24-round matches are produced:
  * Citadel   — Cloud9 vs Nebula
  * Harborline — Cloud9 vs Solstice
  * Foundry   — Cloud9 vs Ironclad

Everything is deterministic for a given seed. No external data or network
access is required.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from typing import Any, Iterable

from .maps import (
    EXECUTE_CAST_OFFSETS,
    FAKE_CAST_OFFSETS,
    TACTICAL,
    elevation_at,
    get_map,
    nearest_callout,
    raw_bounds_dict,
    tactical_for,
)
from .models import (
    BUY_TIERS,
    MapDefinition,
    denormalize_axis,
    raw_z_for_elevation,
)

# ---------------------------------------------------------------------------
# Original agents, kits, rosters and match specifications
# ---------------------------------------------------------------------------

AGENT_KITS: dict[str, dict[str, str]] = {
    "Cirrus": {"smoke": "Cloudbank", "flash": "Updraft Pop"},
    "Halo": {"smoke": "Mist Ring", "flash": "Prism Pop"},
    "Sonar": {"recon": "Echo Pulse", "flash": "Sonic Burst"},
    "Riptide": {"recon": "Undertow", "flash": "Breaker Wave"},
    "Bastion": {"wall": "Bulwark Wall", "trap": "Snare Node"},
    "Lattice": {"trap": "Grid Lock", "wall": "Barrier Post"},
    "Ember": {"flash": "Blindside", "incendiary": "Scorchline"},
    "Rook": {"flash": "Crowd Break", "incendiary": "Shard Volley"},
}

WEAPON_NAMES: dict[str, tuple[str, ...]] = {
    "Long-Range Sniper": ("Horizon AX", "Longbow .50"),
    "Heavy Rifle": ("VK-7 Rifle", "Marauder AR"),
    "Tactical Sidearm": ("P9 Sidearm", "Talon .45"),
    "SMG": ("Wasp-9", "Hornet-9"),
}

C9_ROSTER: list[dict[str, Any]] = [
    {"id": "c9-kestrel", "name": "Kestrel", "role": "Duelist", "agent": "Ember", "number": 7, "country": "CA"},
    {"id": "c9-atlas", "name": "Atlas", "role": "Controller", "agent": "Cirrus", "number": 11, "country": "US"},
    {"id": "c9-quill", "name": "Quill", "role": "Initiator", "agent": "Sonar", "number": 23, "country": "DK"},
    {"id": "c9-forge", "name": "Forge", "role": "Sentinel", "agent": "Bastion", "number": 31, "country": "SE", "is_sniper": True},
    {"id": "c9-nyx", "name": "Nyx", "role": "Controller", "agent": "Halo", "number": 42, "country": "KR"},
]

OPPONENTS: dict[str, dict[str, Any]] = {
    "nebula": {
        "id": "neb",
        "name": "Nebula",
        "short": "NBL",
        "color": "#F43F5E",
        "players": [
            {"id": "neb-vortex", "name": "Vortex", "role": "Duelist", "agent": "Rook", "number": 1, "country": "US"},
            {"id": "neb-mira", "name": "Mira", "role": "Controller", "agent": "Cirrus", "number": 5, "country": "BR"},
            {"id": "neb-glyph", "name": "Glyph", "role": "Initiator", "agent": "Riptide", "number": 8, "country": "FR"},
            {"id": "neb-marrow", "name": "Marrow", "role": "Sentinel", "agent": "Lattice", "number": 13, "country": "DE", "is_sniper": True},
            {"id": "neb-echo", "name": "Echo", "role": "Controller", "agent": "Halo", "number": 21, "country": "JP"},
        ],
    },
    "solstice": {
        "id": "sol",
        "name": "Solstice",
        "short": "SOL",
        "color": "#F43F5E",
        "players": [
            {"id": "sol-rune", "name": "Rune", "role": "Duelist", "agent": "Ember", "number": 2, "country": "SE"},
            {"id": "sol-tide", "name": "Tide", "role": "Controller", "agent": "Cirrus", "number": 6, "country": "PT"},
            {"id": "sol-hark", "name": "Hark", "role": "Initiator", "agent": "Sonar", "number": 9, "country": "UK"},
            {"id": "sol-vale", "name": "Vale", "role": "Sentinel", "agent": "Bastion", "number": 14, "country": "PL", "is_sniper": True},
            {"id": "sol-juno", "name": "Juno", "role": "Controller", "agent": "Halo", "number": 27, "country": "ES"},
        ],
    },
    "ironclad": {
        "id": "irc",
        "name": "Ironclad",
        "short": "IRC",
        "color": "#F43F5E",
        "players": [
            {"id": "irc-cinder", "name": "Cinder", "role": "Duelist", "agent": "Rook", "number": 3, "country": "DE"},
            {"id": "irc-flux", "name": "Flux", "role": "Controller", "agent": "Cirrus", "number": 4, "country": "NL"},
            {"id": "irc-pylon", "name": "Pylon", "role": "Initiator", "agent": "Riptide", "number": 10, "country": "FI"},
            {"id": "irc-grim", "name": "Grim", "role": "Sentinel", "agent": "Lattice", "number": 17, "country": "NO", "is_sniper": True},
            {"id": "irc-sable", "name": "Sable", "role": "Controller", "agent": "Halo", "number": 29, "country": "BE"},
        ],
    },
}

MATCH_SPECS: list[dict[str, Any]] = [
    {
        "id": "c9-vs-neb-citadel",
        "map_id": "citadel",
        "opponent": "nebula",
        "seed": 9107,
        "tournament": "Skyline Invitational 2026",
        "stage": "Group A · Upper Bracket",
        "date": "2026-11-18",
        "patch": "7.04",
        "source_label": "Pro scrim block · 24 rounds",
        "c9_wins": {1, 3, 4, 6, 7, 10, 11, 14, 15, 16, 19, 21, 24},
    },
    {
        "id": "c9-vs-sol-harborline",
        "map_id": "harborline",
        "opponent": "solstice",
        "seed": 4421,
        "tournament": "Stratus Masters 2026",
        "stage": "Playoffs · Quarterfinal",
        "date": "2026-12-02",
        "patch": "7.06",
        "source_label": "Pro scrim block · 24 rounds",
        "c9_wins": {1, 4, 5, 8, 11, 13, 14, 16, 17, 19, 20, 22, 24},
    },
    {
        "id": "c9-vs-irc-foundry",
        "map_id": "foundry",
        "opponent": "ironclad",
        "seed": 7733,
        "tournament": "Northwind Cup 2026",
        "stage": "Group B · Decider",
        "date": "2026-12-11",
        "patch": "7.07",
        "source_label": "Pro scrim block · 24 rounds",
        "c9_wins": {1, 2, 5, 6, 9, 12, 13, 15, 17, 18, 21, 23, 24},
    },
]

ECONOMY_COST: dict[str, int] = {
    "Pistol": 700,
    "Eco": 900,
    "Force": 2900,
    "Bonus": 3900,
    "Full Buy": 4800,
}

LOADOUT_VALUE: dict[str, int] = {
    "Pistol": 800,
    "Eco": 1250,
    "Force": 3150,
    "Bonus": 4050,
    "Full Buy": 4900,
}

# Rotation path waypoints (normalised) from the safe site to the hit site.
ROTATION_PATHS: dict[str, dict[str, list[tuple[float, float]]]] = {
    "citadel": {
        "A": [(810, 400), (685, 570), (500, 565), (320, 570), (255, 455), (230, 420)],
        "B": [(200, 400), (320, 570), (500, 565), (685, 570), (745, 455), (770, 420)],
    },
    "harborline": {
        "A": [(790, 395), (690, 560), (500, 620), (415, 500), (300, 470), (250, 430)],
        "B": [(210, 395), (315, 560), (500, 620), (585, 500), (700, 470), (750, 430)],
    },
    "foundry": {
        "A": [(800, 400), (690, 570), (500, 570), (305, 560), (250, 460), (245, 430)],
        "B": [(200, 400), (305, 560), (500, 570), (690, 560), (750, 460), (755, 430)],
    },
}

ATTACK_OFFSETS: list[tuple[float, float]] = [(0, 0), (-24, 8), (24, 8), (-14, -14), (16, -14)]
DEFEND_OFFSETS: list[tuple[float, float]] = [(-50, -4), (-6, 10), (50, -4), (-25, 14), (25, 14)]
SPAWN_OFFSETS: list[tuple[float, float]] = [(-34, 10), (18, -8), (46, 14), (-12, 24), (-56, -8)]


# ---------------------------------------------------------------------------
# Small geometry helpers
# ---------------------------------------------------------------------------


def _add(p: tuple[float, float], o: tuple[float, float], scale: float = 1.0) -> tuple[float, float]:
    return (p[0] + o[0] * scale, p[1] + o[1] * scale)


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _lerp(a: tuple[float, float], b: tuple[float, float], u: float) -> tuple[float, float]:
    u = max(0.0, min(1.0, u))
    return (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)


def _polyline_position(points: list[tuple[float, float]], distance: float) -> tuple[float, float]:
    """Walk a polyline by arc length."""
    remaining = max(0.0, distance)
    if len(points) == 1:
        return points[0]
    for i in range(len(points) - 1):
        a, b = points[i], points[i + 1]
        seg = _dist(a, b)
        if remaining <= seg or i == len(points) - 2:
            return _lerp(a, b, remaining / seg if seg > 0 else 1.0)
        remaining -= seg
    return points[-1]


def _polyline_length(points: list[tuple[float, float]]) -> float:
    return sum(_dist(points[i], points[i + 1]) for i in range(len(points) - 1))


def _trajectory_at(keyframes: list[tuple[float, float, float]], t: float) -> tuple[float, float]:
    """Piecewise-linear position lookup on (t, x, y) keyframes."""
    if not keyframes:
        return (500.0, 500.0)
    if t <= keyframes[0][0]:
        return (keyframes[0][1], keyframes[0][2])
    for i in range(len(keyframes) - 1):
        t0, x0, y0 = keyframes[i]
        t1, x1, y1 = keyframes[i + 1]
        if t <= t1:
            u = (t - t0) / (t1 - t0) if t1 > t0 else 1.0
            return (x0 + (x1 - x0) * u, y0 + (y1 - y0) * u)
    return (keyframes[-1][1], keyframes[-1][2])


def _sanitize_keyframes(keyframes: list[tuple[float, float, float]]) -> list[tuple[float, float, float]]:
    cleaned: list[tuple[float, float, float]] = []
    for t, x, y in sorted(keyframes, key=lambda k: k[0]):
        if cleaned and abs(t - cleaned[-1][0]) < 1e-6:
            cleaned[-1] = (t, x, y)
        else:
            cleaned.append((t, x, y))
    return cleaned


# ---------------------------------------------------------------------------
# Economy
# ---------------------------------------------------------------------------


def build_economy(winners: dict[int, str], focus_team_id: str, opponent_team_id: str) -> dict[int, dict[str, Any]]:
    """Deterministic economy simulation for both teams across 24 rounds."""
    teams = (focus_team_id, opponent_team_id)
    credits = {t: 800 for t in teams}
    loss_streak = {t: 0 for t in teams}
    last_won = {t: False for t in teams}
    result: dict[int, dict[str, Any]] = {}

    for rnd in range(1, 25):
        if rnd in (1, 13):
            credits = {t: 800 for t in teams}
            loss_streak = {t: 0 for t in teams}
            last_won = {t: False for t in teams}
            tiers = {t: "Pistol" for t in teams}
        else:
            tiers = {}
            for t in teams:
                c = credits[t]
                if c >= 4800:
                    tiers[t] = "Full Buy"
                elif c >= 3900:
                    tiers[t] = "Full Buy" if last_won[t] else "Bonus"
                elif c >= 2900:
                    tiers[t] = "Force"
                else:
                    tiers[t] = "Eco"
        for t in teams:
            cost = ECONOMY_COST[tiers[t]]
            credits[t] = max(0, credits[t] - cost)
        winner = winners[rnd]
        for t in teams:
            won = t == winner
            if won:
                loss_streak[t] = 0
                credits[t] += 1900 + 3000
            else:
                loss_streak[t] = min(3, loss_streak[t] + 1)
                credits[t] += 1900 + 500 * loss_streak[t]
            last_won[t] = won
            credits[t] = min(credits[t], 12000)
        result[rnd] = {
            "tiers": dict(tiers),
            "c9_tier": tiers[focus_team_id],
            "opp_tier": tiers[opponent_team_id],
        }
    return result


# ---------------------------------------------------------------------------
# Generator
# ---------------------------------------------------------------------------


@dataclass
class KillPlan:
    killer_side: str
    killer_idx: int
    victim_side: str
    victim_idx: int
    t: float
    weapon: str
    weapon_category: str
    headshot: bool
    first_duel: bool
    killer_id: str
    victim_id: str
    killer_x: float = 0.0
    killer_y: float = 0.0
    victim_x: float = 0.0
    victim_y: float = 0.0
    callout: str = ""
    site: str | None = None


class TelemetryGenerator:
    def __init__(self, seed: int = 9107) -> None:
        self.seed = seed
        self.rng = random.Random(seed)
        self.events: list[dict[str, Any]] = []
        self._seq = 0
        self.match_id = ""
        self.map_def: MapDefinition = get_map("citadel")
        self.tac: dict[str, Any] = tactical_for("citadel")
        self.rosters: dict[str, list[dict[str, Any]]] = {}

    # -- event plumbing -----------------------------------------------------

    def _emit(self, event_type: str, **fields: Any) -> dict[str, Any]:
        self._seq += 1
        event = {"id": f"{self.match_id}-e{self._seq:05d}", "type": event_type, "match_id": self.match_id}
        event.update(fields)
        return event

    def _raw_xy(self, x: float, y: float) -> tuple[float, float]:
        b = self.map_def.raw_bounds
        return (
            denormalize_axis(x, b.min_x, b.max_x),
            denormalize_axis(y, b.min_y, b.max_y),
        )

    def _raw_z(self, x: float, y: float) -> float:
        return raw_z_for_elevation(elevation_at(self.map_def.id, x, y))

    def _raw_point(self, x: float, y: float, z: float | None = None) -> dict[str, float]:
        rx, ry = self._raw_xy(x, y)
        rz = self._raw_z(x, y) if z is None else z
        return {"x": rx, "y": ry, "z": rz}

    # -- weapons ------------------------------------------------------------

    def _weapon(self, category: str) -> str:
        return self.rng.choice(WEAPON_NAMES[category])

    def _pick_weapon(self, killer_idx: int, tier: str, rng: random.Random | None = None) -> tuple[str, str]:
        rng = rng or self.rng
        is_sniper = killer_idx == 3
        if tier == "Pistol":
            return self._weapon("Tactical Sidearm"), "Tactical Sidearm"
        if tier == "Eco":
            cat = "SMG" if rng.random() < 0.45 else "Tactical Sidearm"
            return self._weapon(cat), cat
        if tier == "Force":
            if is_sniper and rng.random() < 0.35:
                return self._weapon("Long-Range Sniper"), "Long-Range Sniper"
            if killer_idx == 0 and rng.random() < 0.45:
                return self._weapon("SMG"), "SMG"
            return self._weapon("Heavy Rifle"), "Heavy Rifle"
        # Bonus / Full Buy
        if is_sniper and rng.random() < 0.74:
            return self._weapon("Long-Range Sniper"), "Long-Range Sniper"
        if killer_idx == 0 and rng.random() < 0.38:
            return self._weapon("SMG"), "SMG"
        if rng.random() < 0.10:
            return self._weapon("SMG"), "SMG"
        return self._weapon("Heavy Rifle"), "Heavy Rifle"

    def _fd_weapon(self, kind: str, tier: str, killer_idx: int) -> tuple[str, str]:
        if kind == "sniper":
            if tier == "Pistol":
                return self._weapon("Tactical Sidearm"), "Tactical Sidearm"
            if tier == "Eco" and self.rng.random() > 0.45:
                return self._weapon("SMG"), "SMG"
            return self._weapon("Long-Range Sniper"), "Long-Range Sniper"
        if kind == "mid_pick" and killer_idx == 3 and tier in ("Full Buy", "Bonus", "Force"):
            if self.rng.random() < 0.65:
                return self._weapon("Long-Range Sniper"), "Long-Range Sniper"
        return self._pick_weapon(killer_idx, tier)

    # -- utility casting ----------------------------------------------------

    def _pick_caster(
        self,
        roster: list[dict[str, Any]],
        utility_type: str,
        prefer_role: str | None,
        alive: dict[str, bool],
        used: dict[str, int],
    ) -> dict[str, Any] | None:
        candidates = [
            p
            for p in roster
            if alive.get(p["id"], True) and utility_type in AGENT_KITS.get(p["agent"], {})
        ]
        if not candidates:
            return None
        preferred = [p for p in candidates if p["role"] == prefer_role]
        pool = preferred or candidates
        pool.sort(key=lambda p: (used.get(p["id"], 0), p["number"]))
        chosen = pool[0]
        used[chosen["id"]] = used.get(chosen["id"], 0) + 1
        return chosen

    def _make_cast(
        self,
        *,
        rnd: int,
        t: float,
        team_id: str,
        side: str,
        caster: dict[str, Any],
        utility_type: str,
        callout: str,
        x: float,
        y: float,
        site: str | None,
    ) -> dict[str, Any]:
        ability = AGENT_KITS[caster["agent"]][utility_type]
        point = self._raw_point(x, y)
        return {
            "round": rnd,
            "t": round(max(0.4, t), 2),
            "team_id": team_id,
            "side": side,
            "player_id": caster["id"],
            "player_name": caster["name"],
            "agent": caster["agent"],
            "role": caster["role"],
            "ability": ability,
            "utility_type": utility_type,
            "callout": callout,
            "site": site,
            **point,
        }

    # -- trajectories -------------------------------------------------------

    def _build_attack_keyframes(
        self,
        roster: list[dict[str, Any]],
        rnd_ctx: dict[str, Any],
    ) -> dict[str, list[tuple[float, float, float]]]:
        map_def = self.map_def
        site = rnd_ctx["site"]
        execute_start = rnd_ctx["execute_start"]
        entry_duration = rnd_ctx["entry_duration"]
        round_type = rnd_ctx["round_type"]
        planted = rnd_ctx["planted"]
        plant_point = rnd_ctx["plant_point"]
        route = self.tac["routes"][site]
        slots = self.tac["site_slots"][site]
        spawn = (map_def.spawns.attack.x, map_def.spawns.attack.y)
        result: dict[str, list[tuple[float, float, float]]] = {}
        for idx, player in enumerate(roster):
            off = ATTACK_OFFSETS[idx]
            sp = _add(spawn, SPAWN_OFFSETS[idx])
            lane_entry = _add(route[0], off, 0.9)
            lane_mid = _add(route[1], off)
            stage = _add(route[2], off)
            entry = _add(route[3], off, 0.7)
            final_slot = (plant_point[0], plant_point[1]) if (idx == 0 and planted) else slots[idx]
            stage_t = max(1.2, execute_start - (2.6 if round_type == "rush" else 4.4))
            kf = [
                (0.0, sp[0], sp[1]),
                (stage_t * 0.34, lane_entry[0], lane_entry[1]),
                (stage_t * 0.64, lane_mid[0], lane_mid[1]),
                (stage_t, stage[0], stage[1]),
                (execute_start, stage[0], stage[1]),
                (execute_start + entry_duration * 0.55, entry[0], entry[1]),
                (execute_start + entry_duration, float(final_slot[0]), float(final_slot[1])),
                (float(rnd_ctx["timeline_max"]) + 2.0, float(final_slot[0]), float(final_slot[1])),
            ]
            result[player["id"]] = _sanitize_keyframes(kf)
        return result

    def _build_defense_keyframes(
        self,
        roster: list[dict[str, Any]],
        rnd_ctx: dict[str, Any],
    ) -> dict[str, list[tuple[float, float, float]]]:
        map_def = self.map_def
        site = rnd_ctx["site"]
        other = "B" if site == "A" else "A"
        anchors = self.tac["anchors"]
        spawn = (map_def.spawns.defense.x, map_def.spawns.defense.y)
        trigger_t = rnd_ctx["trigger_t"]
        max_t = float(rnd_ctx["timeline_max"]) + 2.0
        rot_paths = ROTATION_PATHS[map_def.id]
        result: dict[str, list[tuple[float, float, float]]] = {}

        anchor_map = {
            0: anchors["a_site"],
            1: anchors["mid"],
            2: anchors["b_site"],
            3: anchors[f"{site.lower()}_heaven"],
            4: anchors[f"{other.lower()}_heaven"],
        }
        for idx, player in enumerate(roster):
            off = DEFEND_OFFSETS[idx]
            sp = _add(spawn, SPAWN_OFFSETS[(idx + 2) % 5])
            anchor = (float(anchor_map[idx][0]), float(anchor_map[idx][1]))
            setup_t = 4.6 + idx * 0.25
            kf: list[tuple[float, float, float]] = [
                (0.0, sp[0], sp[1]),
                (setup_t, anchor[0], anchor[1]),
            ]
            if idx == 3:
                # Sniper holds the target-site Heaven.
                drift = (anchor[0] + 3.0, anchor[1] + 2.0)
                kf += [(trigger_t, anchor[0], anchor[1]), (max_t, drift[0], drift[1])]
            elif idx == 4:
                # Disciplined off-site Heaven anchor: micro-adjust only.
                drift = (anchor[0] - 4.0, anchor[1] + 6.0)
                kf += [(trigger_t, anchor[0], anchor[1]), (max_t, drift[0], drift[1])]
            elif idx == 1:
                # Mid flex rotates late and slowly after the hit is confirmed.
                retake = self.tac["retake_points"][site]
                start = trigger_t + 3.6
                path = [anchor, (anchor[0] + (retake[0] - anchor[0]) * 0.5, anchor[1] + (retake[1] - anchor[1]) * 0.5), retake]
                total = _polyline_length(path)
                travel = 36.0  # px/s — below the 55 px/s over-rotation threshold
                for step in range(1, 7):
                    tt = start + (max_t - start) * step / 6.0
                    kf.append((tt, *_polyline_position(path, min(total, travel * (tt - start)))))
            else:
                # idx 0 (A anchor) or idx 2 (B anchor). One of them is on the
                # safe site and is the designated early rotator.
                safe_anchor_idx = 2 if site == "A" else 0
                if idx == safe_anchor_idx:
                    path = [(float(px), float(py)) for px, py in rot_paths[site]]
                    start = trigger_t + 0.55
                    total = _polyline_length(path)
                    speed = 84.0  # px/s — clearly above the over-rotation threshold
                    kf.append((start, anchor[0], anchor[1]))
                    for step in range(1, 13):
                        tt = start + step * 1.0
                        if tt > max_t:
                            break
                        kf.append((tt, *_polyline_position(path, min(total, speed * (tt - start)))))
                    kf.append((max_t, *_polyline_position(path, min(total, speed * max(0.0, max_t - start)))))
                else:
                    # Anchor on the site being hit: small combat reposition.
                    shift = (anchor[0] + 8.0, anchor[1] + 10.0)
                    kf += [(trigger_t + 2.0, anchor[0], anchor[1]), (max_t, shift[0], shift[1])]
            result[player["id"]] = _sanitize_keyframes(kf)
        return result

    # -- round planning -----------------------------------------------------

    def _plan_round_shape(
        self,
        rnd: int,
        c9_side: str,
        winner_team_id: str,
        attack_tier: str,
        defense_tier: str,
    ) -> dict[str, Any]:
        map_id = self.map_def.id
        # Resolve team ids directly from the rosters.
        opponent_id = next(t for t in self.rosters if t != "c9")
        attack_team_id = "c9" if c9_side == "attack" else opponent_id
        defense_team_id = opponent_id if c9_side == "attack" else "c9"
        attack_won = winner_team_id == attack_team_id

        bias_a = {"citadel": 0.52, "harborline": 0.55, "foundry": 0.47}.get(map_id, 0.5)
        site = "A" if self.rng.random() < bias_a else "B"
        if rnd == 24:
            site = {"citadel": "A", "harborline": "B", "foundry": "B"}[map_id]

        if attack_tier == "Pistol":
            round_type = "rush" if self.rng.random() < 0.45 else "pistol"
        elif attack_won and attack_tier == "Eco":
            round_type = "eco_ambush"
        elif attack_won and attack_tier == "Force" and self.rng.random() < 0.45:
            round_type = "rush"
        elif attack_tier in ("Full Buy", "Bonus") and self.rng.random() < 0.17:
            round_type = "fake"
        elif self.rng.random() < 0.24:
            round_type = "default"
        else:
            round_type = "execute"

        if round_type == "rush":
            execute_start = 5.0 + self.rng.uniform(0.0, 1.8)
            entry_duration = 4.4
        elif round_type == "pistol":
            execute_start = 12.0 + self.rng.uniform(0.0, 6.0)
            entry_duration = 5.0
        elif round_type == "eco_ambush":
            execute_start = 36.0 + self.rng.uniform(0.0, 8.0)
            entry_duration = 6.0
        elif round_type == "fake":
            execute_start = 29.0 + self.rng.uniform(0.0, 7.0)
            entry_duration = 6.8
        elif round_type == "default":
            execute_start = 39.0 + self.rng.uniform(0.0, 9.0)
            entry_duration = 6.2
        else:
            execute_start = 22.0 + self.rng.uniform(0.0, 12.0)
            entry_duration = 6.4

        sites = {s.id: s for s in self.map_def.sites}
        plant_choices = sites[site].plant_points
        pp = self.rng.choice(plant_choices)
        plant_point = (pp.x, pp.y)

        # End condition and kill quotas.
        planted = False
        end_reason = "elimination"
        defused_by_idx: int | None = None
        if attack_won:
            if self.rng.random() < 0.24 and round_type != "eco_ambush":
                planted = False
                end_reason = "elimination"
                att_kills, def_kills = 5, self.rng.randint(0, 4)
            else:
                planted = True
                end_reason = "spike"
                att_kills = self.rng.randint(3, 5)
                def_kills = self.rng.randint(1, 4)
                if att_kills == 3 and def_kills == 4:
                    def_kills = 3  # guarantee at least one attacker alive to detonate
        else:
            roll = self.rng.random()
            if roll < 0.42:
                end_reason = "defuse"
                planted = True
                def_kills = 5
                att_kills = self.rng.randint(1, 4)
            elif roll < 0.80:
                end_reason = "elimination"
                planted = self.rng.random() < 0.50
                def_kills = 5
                att_kills = self.rng.randint(0, 4)
            else:
                end_reason = "time"
                planted = False
                def_kills = self.rng.randint(1, 3)
                att_kills = self.rng.randint(0, 2)

        plant_t: float | None = None
        if planted:
            plant_t = execute_start + entry_duration + self.rng.uniform(0.9, 2.4)
            plant_t = min(plant_t, 82.0)

        # First duel timing and side.
        if round_type in ("execute", "fake", "rush", "default"):
            fd_t = max(3.2, execute_start - self.rng.uniform(1.2, 2.4))
        else:
            fd_t = execute_start + self.rng.uniform(0.6, 2.4)
        fd_team = winner_team_id if self.rng.random() < 0.72 else (defense_team_id if winner_team_id == attack_team_id else attack_team_id)
        fd_side = "attack" if fd_team == attack_team_id else "defense"

        # Round end timing.
        if end_reason == "spike":
            assert plant_t is not None
            round_end = plant_t + self.rng.uniform(28.0, 37.5)
        elif end_reason == "defuse":
            assert plant_t is not None
            round_end = plant_t + self.rng.uniform(12.5, 23.0)
        elif end_reason == "time":
            round_end = 99.5
        else:
            # Elimination: placed after the kill plan; provisional value.
            round_end = 0.0
        round_end = min(round_end, 100.0) if end_reason in ("defuse", "time") else round_end
        timeline_max = max(100, int(math.ceil(round_end)), int(math.ceil((plant_t or 0.0) + 40.0)))
        timeline_max = min(max(timeline_max, 100), 140)

        trigger_t = max(1.4, execute_start + EXECUTE_CAST_OFFSETS[0])
        if round_type in ("pistol",):
            trigger_t = max(1.4, execute_start - 2.6)

        return {
            "round": rnd,
            "attack_team_id": attack_team_id,
            "defense_team_id": defense_team_id,
            "c9_side": c9_side,
            "winner_team_id": winner_team_id,
            "attack_won": attack_won,
            "site": site,
            "other_site": "B" if site == "A" else "A",
            "round_type": round_type,
            "execute_start": execute_start,
            "entry_duration": entry_duration,
            "planted": planted,
            "plant_t": plant_t,
            "plant_point": plant_point,
            "end_reason": end_reason,
            "round_end": round_end,
            "timeline_max": timeline_max,
            "att_kills": att_kills,
            "def_kills": def_kills,
            "fd_t": fd_t,
            "fd_team": fd_team,
            "fd_side": fd_side,
            "trigger_t": trigger_t,
            "attack_tier": attack_tier,
            "defense_tier": defense_tier,
            "defused_by_idx": defused_by_idx,
        }

    def _site_center(self, site: str) -> Any:
        for s in self.map_def.sites:
            if s.id == site:
                return s.center
        return self.map_def.sites[0].center

    # -- kills --------------------------------------------------------------

    def _choose_alive(
        self,
        roster: list[dict[str, Any]],
        death_time: dict[str, float | None],
        t: float,
        weights: list[float] | None = None,
        exclude_idx: set[int] | None = None,
    ) -> int | None:
        pool: list[int] = []
        w: list[float] = []
        for idx, p in enumerate(roster):
            if exclude_idx and idx in exclude_idx:
                continue
            dt = death_time.get(p["id"])
            if dt is None or dt > t:
                pool.append(idx)
                w.append(weights[idx] if weights else 1.0)
        if not pool:
            return None
        return self.rng.choices(pool, weights=w, k=1)[0]

    def _fd_victim_idx(
        self,
        side: str,
        preferred_idx: int,
        t: float,
        rnd_ctx: dict[str, Any],
        death_time: dict[str, float | None],
        roster: list[dict[str, Any]],
    ) -> int | None:
        idx = preferred_idx
        # The spike carrier must survive until the plant on planted rounds.
        if side == "attack" and rnd_ctx["planted"] and idx == 0 and t < (rnd_ctx["plant_t"] or 0.0) + 0.6:
            for alt in (2, 1, 4, 3):
                if death_time.get(roster[alt]["id"]) is None:
                    idx = alt
                    break
        if death_time.get(roster[idx]["id"]) is not None and (death_time[roster[idx]["id"]] or 0) <= t:
            return self._choose_alive(roster, death_time, t)
        return idx

    def _plan_kills(
        self,
        rnd_ctx: dict[str, Any],
        keyframes: dict[str, list[tuple[float, float, float]]],
    ) -> tuple[list[KillPlan], dict[str, float], float]:
        attack_team = rnd_ctx["attack_team_id"]
        defense_team = rnd_ctx["defense_team_id"]
        att = self.rosters[attack_team]
        deff = self.rosters[defense_team]
        side_roster = {"attack": att, "defense": deff}
        side_team = {"attack": attack_team, "defense": defense_team}
        side_tier = {"attack": rnd_ctx["attack_tier"], "defense": rnd_ctx["defense_tier"]}
        site = rnd_ctx["site"]
        planted = rnd_ctx["planted"]
        plant_t = rnd_ctx["plant_t"] or 0.0
        end_reason = rnd_ctx["end_reason"]
        round_end = rnd_ctx["round_end"]
        fd_t = rnd_ctx["fd_t"]
        fd_side = rnd_ctx["fd_side"]
        round_type = rnd_ctx["round_type"]

        death_time: dict[str, float | None] = {p["id"]: None for p in att + deff}
        kills: list[KillPlan] = []
        kill_counts: dict[str, int] = {p["id"]: 0 for p in att + deff}

        def pos(player_id: str, t: float) -> tuple[float, float]:
            return _trajectory_at(keyframes[player_id], t)

        def alive(side: str, idx: int, t: float) -> bool:
            dt = death_time[side_roster[side][idx]["id"]]
            return dt is None or dt > t

        def register_kill(
            killer_side: str,
            killer_idx: int,
            victim_side: str,
            victim_idx: int,
            t: float,
            weapon: str,
            category: str,
            headshot: bool,
            first_duel: bool,
        ) -> KillPlan:
            kp = side_roster[killer_side][killer_idx]
            vp = side_roster[victim_side][victim_idx]
            kx, ky = pos(kp["id"], t)
            vx, vy = pos(vp["id"], t)
            callout = nearest_callout(self.map_def.id, vx, vy, site=site).name
            kill_site = self._site_id_at(vx, vy, None)
            plan = KillPlan(
                killer_side=killer_side,
                killer_idx=killer_idx,
                victim_side=victim_side,
                victim_idx=victim_idx,
                t=round(t, 2),
                weapon=weapon,
                weapon_category=category,
                headshot=headshot,
                first_duel=first_duel,
                killer_id=kp["id"],
                victim_id=vp["id"],
                killer_x=kx,
                killer_y=ky,
                victim_x=vx,
                victim_y=vy,
                callout=callout,
                site=kill_site,
            )
            death_time[vp["id"]] = plan.t
            kill_counts[kp["id"]] += 1
            kills.append(plan)
            return plan

        # ---- First duel ---------------------------------------------------
        if fd_side == "defense":
            roll = self.rng.random()
            if roll < 0.52:
                fd_kind = "sniper"
                killer_idx = 3
                victim_idx = self._fd_victim_idx("attack", 0, fd_t, rnd_ctx, death_time, att)
            elif roll < 0.86:
                fd_kind = "anchor"
                killer_idx = 0 if site == "A" else 2
                victim_idx = self._fd_victim_idx("attack", 0, fd_t, rnd_ctx, death_time, att)
            else:
                fd_kind = "mid"
                killer_idx = 1
                victim_idx = self._fd_victim_idx("attack", 2, fd_t, rnd_ctx, death_time, att)
            victim_side = "attack"
        else:
            roll = self.rng.random()
            if roll < 0.70:
                fd_kind = "entry"
                killer_idx = 0
                victim_idx = 0 if site == "A" else 2
            else:
                fd_kind = "mid_pick"
                killer_idx = 3 if self.rng.random() < 0.55 else 2
                victim_idx = 1
            victim_side = "defense"

        if victim_idx is None:
            # Extremely defensive fallback; should not occur on a fresh round.
            victim_idx = 0
        weapon, category = self._fd_weapon(fd_kind, side_tier[fd_side], killer_idx)
        headshot = self.rng.random() < (0.36 if category == "Long-Range Sniper" else 0.27)
        fd_kill = register_kill(
            fd_side, killer_idx, victim_side, victim_idx, fd_t, weapon, category, headshot, True
        )
        # The FD kill is always counted against the target kill quota.
        quotas = {
            "attack": max(0, rnd_ctx["att_kills"] - (1 if fd_side == "attack" else 0)),
            "defense": max(0, rnd_ctx["def_kills"] - (1 if fd_side == "defense" else 0)),
        }
        if fd_side == "attack" and rnd_ctx["att_kills"] == 0:
            quotas["attack"] = 0
        if fd_side == "defense" and rnd_ctx["def_kills"] == 0:
            quotas["defense"] = 0

        if end_reason in ("spike", "defuse"):
            end_limit = round_end - 1.3
        else:
            end_limit = round_end - 1.3 if round_end > 0 else 94.0

        # Weighted victim preferences by side and site.
        def victim_weights(side: str) -> list[float]:
            if side == "attack":
                return [3.4, 1.1, 2.5, 1.0, 1.0]
            anchor = 0 if site == "A" else 2
            w = [1.0, 1.2, 1.0, 2.3, 1.2]
            w[anchor] = 3.4
            return w

        def killer_weights(side: str) -> list[float]:
            if side == "attack":
                return [3.6, 1.0, 2.2, 1.8, 1.0]
            return [2.6, 1.2, 2.6, 2.8, 1.2]

        def next_time(last_t: float, gap: float) -> float | None:
            t = last_t + gap
            if planted and plant_t - 0.55 < t < plant_t + 0.9:
                t = plant_t + 0.9 + self.rng.uniform(0.0, 0.4)
            if t > end_limit:
                return None
            return t

        pending: dict[str, Any] | None = None
        last_side: str | None = fd_side
        last_t = fd_t

        # Potential trade of the first duel.
        if self.rng.random() < (0.26 if fd_kill.weapon_category == "Long-Range Sniper" else 0.46):
            pending = {"kill": fd_kill}

        safety = 0
        while (quotas["attack"] + quotas["defense"] > 0) and safety < 40:
            safety += 1
            # ---- Attempt a trade kill first --------------------------------
            if pending is not None:
                pk: KillPlan = pending["kill"]
                v_side = pk.victim_side
                if quotas[v_side] > 0:
                    victim_roster = side_roster[v_side]
                    victim_pos_at_kill = pos(pk.victim_id, pk.t)
                    t_trade = last_t + self.rng.uniform(1.05, 2.25)
                    if planted and plant_t - 0.55 < t_trade < plant_t + 0.9:
                        t_trade = plant_t + 1.0
                    if t_trade <= end_limit and alive(pk.killer_side, pk.killer_idx, t_trade):
                        candidates: list[tuple[float, int]] = []
                        for idx, mate in enumerate(victim_roster):
                            if mate["id"] == pk.victim_id:
                                continue
                            if not alive(v_side, idx, t_trade):
                                continue
                            mp = pos(mate["id"], pk.t)
                            d = _dist(mp, victim_pos_at_kill)
                            if d <= 180.0:
                                candidates.append((d, idx))
                        if candidates:
                            candidates.sort()
                            trade_idx = candidates[0][1]
                            tw, tc = self._pick_weapon(trade_idx, side_tier[v_side])
                            trade_kill = register_kill(
                                v_side,
                                trade_idx,
                                pk.killer_side,
                                pk.killer_idx,
                                t_trade,
                                tw,
                                tc,
                                self.rng.random() < 0.24,
                                False,
                            )
                            quotas[v_side] -= 1
                            last_t = trade_kill.t
                            last_side = v_side
                            pending = None
                            continue
                pending = None

            # ---- Normal scheduled kill ------------------------------------
            sides_with_quota = [s for s in ("attack", "defense") if quotas[s] > 0]
            if not sides_with_quota:
                break
            if len(sides_with_quota) == 2:
                killer_side = "defense" if last_side == "attack" else "attack"
            else:
                killer_side = sides_with_quota[0]
            victim_side = "defense" if killer_side == "attack" else "attack"

            t = next_time(last_t, self.rng.uniform(1.5, 3.1))
            if t is None:
                break
            # Before the plant, protect the spike carrier.
            exclude: set[int] = set()
            if victim_side == "attack" and planted and t < plant_t + 0.6:
                exclude.add(0)
            killer_idx = self._choose_alive(
                side_roster[killer_side], death_time, t, killer_weights(killer_side)
            )
            victim_idx = self._choose_alive(
                side_roster[victim_side], death_time, t, victim_weights(victim_side), exclude_idx=exclude
            )
            if victim_idx is None and exclude:
                # Only the protected carrier is left; wait until after the plant.
                t = max(t, plant_t + 0.95)
                if t > end_limit:
                    break
                victim_idx = self._choose_alive(side_roster[victim_side], death_time, t, victim_weights(victim_side))
            if killer_idx is None or victim_idx is None:
                break

            w, cat = self._pick_weapon(killer_idx, side_tier[killer_side])
            kp = register_kill(
                killer_side,
                killer_idx,
                victim_side,
                victim_idx,
                t,
                w,
                cat,
                self.rng.random() < 0.25,
                False,
            )
            quotas[killer_side] -= 1
            last_t = kp.t
            last_side = killer_side
            trade_prob = 0.24 if cat == "Long-Range Sniper" else 0.48
            if quotas[victim_side] > 0 and self.rng.random() < trade_prob:
                pending = {"kill": kp}

        # If kill quotas were not fully consumed (edge cases), keep consistency
        # by leaving the remaining players alive. The round result still holds.

        # ---- Defuse assignment -------------------------------------------
        defuser_idx: int | None = None
        if end_reason == "defuse":
            for pref in (4, 1, 3, 0, 2):
                if alive("defense", pref, round_end - 0.2):
                    defuser_idx = pref
                    break
            if defuser_idx is None:
                defuser_idx = 4

        # ---- Elimination round end ---------------------------------------
        if end_reason == "elimination":
            last_kill_t = max((k.t for k in kills), default=fd_t)
            if planted:
                round_end = max(last_kill_t + 1.4, plant_t + self.rng.uniform(4.5, 9.0))
            else:
                round_end = max(last_kill_t + 1.4, fd_t + 5.0)
            round_end = min(round_end, 100.0) if not planted else min(round_end, 118.0)
            rnd_ctx["round_end"] = round_end
            rnd_ctx["defused_by_idx"] = None
        else:
            rnd_ctx["defused_by_idx"] = defuser_idx

        rnd_ctx["kill_counts"] = kill_counts
        return kills, {k: v for k, v in death_time.items() if v is not None}, rnd_ctx["round_end"]

    def _site_id_at(self, x: float, y: float, fallback: str | None) -> str | None:
        for s in self.map_def.sites:
            if s.x - 18 <= x <= s.x + s.w + 18 and s.y - 18 <= y <= s.y + s.h + 18:
                return s.id
        return fallback

    # -- one round ----------------------------------------------------------

    def _generate_round(
        self,
        rnd: int,
        c9_side: str,
        winner_team_id: str,
        attack_tier: str,
        defense_tier: str,
        loadout_attack: int,
        loadout_defense: int,
    ) -> list[dict[str, Any]]:
        ctx = self._plan_round_shape(rnd, c9_side, winner_team_id, attack_tier, defense_tier)
        attack_team = ctx["attack_team_id"]
        defense_team = ctx["defense_team_id"]
        att = self.rosters[attack_team]
        deff = self.rosters[defense_team]
        all_players = {p["id"]: p for p in att + deff}
        side_of = {p["id"]: "attack" for p in att} | {p["id"]: "defense" for p in deff}

        # Keyframes are generated without death information first.
        keyframes = self._build_attack_keyframes(att, ctx)
        keyframes.update(self._build_defense_keyframes(deff, ctx))

        # Kill plan (also resolves elimination round end and defuser).
        kills, death_time, round_end = self._plan_kills(ctx, keyframes)
        ctx["round_end"] = round_end

        # Defuser walks to the spike during the final seconds of a defuse.
        defuser_idx = ctx.get("defused_by_idx")
        if ctx["end_reason"] == "defuse" and defuser_idx is not None:
            defuser = deff[defuser_idx]
            pp = ctx["plant_point"]
            current = _trajectory_at(keyframes[defuser["id"]], max(0.0, round_end - 6.0))
            kf = list(keyframes[defuser["id"]])
            kf = [k for k in kf if k[0] < round_end - 6.0] + [
                (round_end - 6.0, current[0], current[1]),
                (round_end - 0.4, float(pp[0]), float(pp[1])),
                (float(ctx["timeline_max"]) + 2.0, float(pp[0]), float(pp[1])),
            ]
            keyframes[defuser["id"]] = _sanitize_keyframes(kf)

        # ---- Utility ------------------------------------------------------
        alive_at = lambda pid, t: death_time.get(pid) is None or death_time[pid] > t  # noqa: E731
        used: dict[str, int] = {}
        casts: list[dict[str, Any]] = []

        def cast_slot(
            slot: dict[str, Any],
            t: float,
            side: str,
            team_id: str,
            roster: list[dict[str, Any]],
            site: str | None,
            allow_role_fallback: bool = True,
        ) -> None:
            if t < 0.4:
                t = 0.4
            alive_map = {p["id"]: alive_at(p["id"], t) for p in roster}
            caster = self._pick_caster(roster, slot["type"], slot.get("prefer"), alive_map, used)
            if caster is None and allow_role_fallback:
                caster = self._pick_caster(roster, slot["type"], None, alive_map, used)
            if caster is None:
                return
            casts.append(
                self._make_cast(
                    rnd=rnd,
                    t=t,
                    team_id=team_id,
                    side=side,
                    caster=caster,
                    utility_type=slot["type"],
                    callout=slot["callout"],
                    x=float(slot["x"]),
                    y=float(slot["y"]),
                    site=site,
                )
            )

        round_type = ctx["round_type"]
        site = ctx["site"]
        exec_start = ctx["execute_start"]

        # 1) Early mid recon (solo cast, far from the execute cluster).
        if self.rng.random() < 0.72:
            mid = self.tac["mid_callout"]
            mid_point = {
                "citadel": (500, 600),
                "harborline": (500, 620),
                "foundry": (500, 470),
            }.get(self.map_def.id, (500, 600))
            recon_slot = {
                "type": "recon",
                "callout": mid,
                "x": mid_point[0],
                "y": mid_point[1],
                "prefer": "Initiator",
            }
            cast_slot(recon_slot, self.rng.uniform(5.0, 8.5), "attack", attack_team, att, None)

        # 2) Defender setup smoke on the site the attack eventually hits.
        if defense_tier in ("Full Buy", "Bonus", "Force") and self.rng.random() < 0.72:
            setup_slot = dict(self.tac["execute_utility"][site][3])
            setup_slot["type"] = "smoke"
            setup_slot["prefer"] = "Controller"
            cast_slot(setup_slot, self.rng.uniform(1.6, 2.6), "defense", defense_team, deff, site)

        # 3) Fake utility on the opposite site.
        if round_type == "fake":
            fake_site = ctx["other_site"]
            fake_slots = self.tac["fake_utility"][fake_site]
            for i, slot in enumerate(fake_slots[:2]):
                cast_slot(slot, 7.2 + i * 0.72 + self.rng.uniform(0.0, 0.25), "attack", attack_team, att, fake_site)

        # 4) Real execute choreography.
        all_slots = self.tac["execute_utility"][site]
        if attack_tier in ("Full Buy", "Bonus"):
            n_slots = 5
        elif attack_tier == "Force":
            n_slots = 4
        elif attack_tier == "Eco":
            n_slots = 2 if round_type == "eco_ambush" else 3
        else:  # Pistol
            n_slots = 2
        if n_slots == 5:
            selected = [0, 1, 2, 3, 4]
        elif n_slots == 4:
            selected = [0, 1, 2, 3]
        elif n_slots == 3:
            selected = [0, 2, 3]
        else:
            selected = [0, 3]
        for i in selected:
            slot = all_slots[i]
            cast_t = exec_start + EXECUTE_CAST_OFFSETS[i]
            cast_slot(slot, cast_t, "attack", attack_team, att, site)

        # 5) Defender retake utility after a plant.
        if ctx["planted"] and ctx["plant_t"] is not None:
            retake_t = ctx["plant_t"] + self.rng.uniform(5.8, 7.8)
            if retake_t < round_end - 2.0:
                center = self._site_center(site)
                smoke_slot = {
                    "type": "smoke",
                    "callout": nearest_callout(self.map_def.id, center.x - 18, center.y + 8, site=site).name,
                    "x": center.x - 18,
                    "y": center.y + 8,
                    "prefer": "Controller",
                }
                flash_slot = {
                    "type": "flash",
                    "callout": nearest_callout(self.map_def.id, center.x + 22, center.y - 26, site=site).name,
                    "x": center.x + 22,
                    "y": center.y - 26,
                    "prefer": "Initiator",
                }
                cast_slot(smoke_slot, retake_t, "defense", defense_team, deff, site)
                cast_slot(flash_slot, retake_t + 0.8, "defense", defense_team, deff, site)

        # ---- Emit round events --------------------------------------------
        out: list[dict[str, Any]] = []
        carrier = att[0]["id"]
        out.append(
            self._emit(
                "round-started",
                round=rnd,
                attack_team_id=attack_team,
                defense_team_id=defense_team,
                buy_tier_attack=attack_tier,
                buy_tier_defense=defense_tier,
                loadout_attack=loadout_attack,
                loadout_defense=loadout_defense,
                round_type=round_type,
                planned_site=site,
                spike_carrier=carrier,
            )
        )

        # Frames (1 Hz).
        max_t = int(ctx["timeline_max"])
        for sec in range(0, max_t + 1):
            t = float(sec)
            for pid, player in all_players.items():
                dt = death_time.get(pid)
                is_alive = dt is None or t < dt - 1e-9
                lookup_t = t if is_alive else (dt if dt is not None else t)
                x, y = _trajectory_at(keyframes[pid], lookup_t)
                x = max(2.0, min(998.0, x))
                y = max(2.0, min(998.0, y))
                point = self._raw_point(x, y)
                out.append(
                    self._emit(
                        "player-frame",
                        round=rnd,
                        t=round(t, 2),
                        player_id=pid,
                        player_name=player["name"],
                        team_id=player["team_id"],
                        side=side_of[pid],
                        role=player["role"],
                        agent=player["agent"],
                        alive=is_alive,
                        hp=100 if is_alive else 0,
                        armor=50 if is_alive else 0,
                        **point,
                    )
                )

        # Utility casts.
        for c in casts:
            out.append(self._emit("ability-used", **c))

        # Kills.
        for kp in sorted(kills, key=lambda k: k.t):
            kp_player = all_players[kp.killer_id]
            vp_player = all_players[kp.victim_id]
            kx_raw, ky_raw = self._raw_xy(kp.killer_x, kp.killer_y)
            vx_raw, vy_raw = self._raw_xy(kp.victim_x, kp.victim_y)
            out.append(
                self._emit(
                    "player-killed",
                    round=rnd,
                    t=round(kp.t, 2),
                    killer_id=kp.killer_id,
                    killer_name=kp_player["name"],
                    killer_team_id=kp_player["team_id"],
                    killer_side=kp.killer_side,
                    killer_role=kp_player["role"],
                    killer_agent=kp_player["agent"],
                    victim_id=kp.victim_id,
                    victim_name=vp_player["name"],
                    victim_team_id=vp_player["team_id"],
                    victim_side=kp.victim_side,
                    victim_role=vp_player["role"],
                    victim_agent=vp_player["agent"],
                    weapon=kp.weapon,
                    weapon_category=kp.weapon_category,
                    headshot=kp.headshot,
                    first_duel=kp.first_duel,
                    callout=kp.callout,
                    site=kp.site,
                    x=vx_raw,
                    y=vy_raw,
                    z=raw_z_for_elevation(elevation_at(self.map_def.id, kp.victim_x, kp.victim_y)),
                    killer_x=kx_raw,
                    killer_y=ky_raw,
                    killer_z=raw_z_for_elevation(elevation_at(self.map_def.id, kp.killer_x, kp.killer_y)),
                )
            )

        # Plant.
        if ctx["planted"] and ctx["plant_t"] is not None:
            plant_t = round(float(ctx["plant_t"]), 2)
            pp = ctx["plant_point"]
            # Recompute the carrier's position at plant time from its trajectory.
            px, py = _trajectory_at(keyframes[carrier], plant_t)
            point = self._raw_point(px, py)
            out.append(
                self._emit(
                    "spike-planted",
                    round=rnd,
                    t=plant_t,
                    player_id=carrier,
                    player_name=att[0]["name"],
                    team_id=attack_team,
                    site=site,
                    callout=nearest_callout(self.map_def.id, pp[0], pp[1], site=site).name,
                    **point,
                )
            )

        # MVP & clutch.
        win_roster = att if ctx["attack_won"] else deff
        score_map: dict[str, float] = {}
        for p in win_roster:
            s = float(ctx["kill_counts"].get(p["id"], 0))
            if any(k.first_duel and k.killer_id == p["id"] for k in kills):
                s += 0.75
            if ctx["planted"] and p["id"] == carrier:
                s += 0.6
            if defuser_idx is not None and p["id"] == deff[defuser_idx]["id"]:
                s += 1.0
            score_map[p["id"]] = s
        mvp = max(win_roster, key=lambda p: (score_map[p["id"]], -p["number"]))
        att_deaths = sum(1 for p in att if p["id"] in death_time)
        def_deaths = sum(1 for p in deff if p["id"] in death_time)
        if ctx["attack_won"]:
            clutch = att_deaths >= 4
        else:
            clutch = att_deaths >= 4 and (def_deaths >= 3 or ctx["end_reason"] == "defuse")

        out.append(
            self._emit(
                "round-ended",
                round=rnd,
                t=round(float(ctx["round_end"]), 2),
                winner_team_id=winner_team_id,
                winner_side="attack" if ctx["attack_won"] else "defense",
                end_reason=ctx["end_reason"],
                planted=ctx["planted"],
                site=site if (ctx["planted"] or any(k.site for k in kills)) else ctx["site"],
                plant_time=round(float(ctx["plant_t"]), 2) if ctx["planted"] and ctx["plant_t"] else None,
                spike_detonated=ctx["end_reason"] == "spike",
                defused_by=(deff[defuser_idx]["id"] if defuser_idx is not None else None),
                mvp_player_id=mvp["id"],
                clutch=clutch,
                round_type=round_type,
                first_duel_killer_id=next((k.killer_id for k in kills if k.first_duel), None),
                first_duel_victim_id=next((k.victim_id for k in kills if k.first_duel), None),
            )
        )

        # Chronological order inside the round (round-started first, round-ended last).
        frames_and_events = sorted(
            out[1:-1],
            key=lambda e: (e.get("t", 0.0), {"player-frame": 0, "ability-used": 1, "player-killed": 2, "spike-planted": 3}.get(e["type"], 4)),
        )
        return [out[0], *frames_and_events, out[-1]]

    # -- match --------------------------------------------------------------

    def generate_match(self, spec: dict[str, Any]) -> list[dict[str, Any]]:
        self.match_id = spec["id"]
        self.map_def = get_map(spec["map_id"])
        self.tac = tactical_for(spec["map_id"])
        self.rng = random.Random(int(spec["seed"]))
        self._seq = 0
        self.events = []

        opp = OPPONENTS[spec["opponent"]]
        opp_id = opp["id"]
        c9_players = [
            {**p, "team_id": "c9", "team_name": "Cloud9", "is_focus": True, "is_sniper": p.get("is_sniper", False)}
            for p in C9_ROSTER
        ]
        opp_players = [
            {**p, "team_id": opp_id, "team_name": opp["name"], "is_focus": False, "is_sniper": p.get("is_sniper", False)}
            for p in opp["players"]
        ]
        self.rosters = {"c9": c9_players, opp_id: opp_players}

        winners = {r: ("c9" if r in spec["c9_wins"] else opp_id) for r in range(1, 25)}
        economy = build_economy(winners, "c9", opp_id)

        self.events.append(
            self._emit(
                "match-started",
                map_id=self.map_def.id,
                map_name=self.map_def.name,
                tournament=spec["tournament"],
                stage=spec["stage"],
                date=spec["date"],
                patch=spec["patch"],
                focus_team_id="c9",
                opponent_team_id=opp_id,
                teams=[
                    {"id": "c9", "name": "Cloud9", "short_name": "C9", "is_focus": True, "color": "#00AEEF"},
                    {"id": opp_id, "name": opp["name"], "short_name": opp["short"], "is_focus": False, "color": opp["color"]},
                ],
                players=[
                    {
                        "id": p["id"],
                        "name": p["name"],
                        "team_id": p["team_id"],
                        "team_name": p["team_name"],
                        "role": p["role"],
                        "agent": p["agent"],
                        "number": p["number"],
                        "country": p["country"],
                        "is_sniper": bool(p.get("is_sniper")),
                        "is_focus": bool(p.get("is_focus")),
                    }
                    for p in c9_players + opp_players
                ],
                raw_bounds=raw_bounds_dict(self.map_def),
                source_label=spec["source_label"],
            )
        )

        for rnd in range(1, 25):
            c9_side = "attack" if rnd <= 12 else "defense"
            attack_team = "c9" if c9_side == "attack" else opp_id
            defense_team = opp_id if c9_side == "attack" else "c9"
            tier_attack = economy[rnd]["tiers"][attack_team]
            tier_defense = economy[rnd]["tiers"][defense_team]
            jitter = lambda: self.rng.randint(-2, 2) * 50  # noqa: E731
            loadout_attack = LOADOUT_VALUE[tier_attack] + jitter()
            loadout_defense = LOADOUT_VALUE[tier_defense] + jitter()
            self.events.extend(
                self._generate_round(
                    rnd,
                    c9_side,
                    winners[rnd],
                    tier_attack,
                    tier_defense,
                    loadout_attack,
                    loadout_defense,
                )
            )

        c9_score = sum(1 for r in winners.values() if r == "c9")
        self.events.append(
            self._emit(
                "match-ended",
                score_c9=c9_score,
                score_opp=24 - c9_score,
                winner_team_id="c9",
            )
        )
        return self.events


def generate_match_events(spec: dict[str, Any]) -> list[dict[str, Any]]:
    return TelemetryGenerator(seed=int(spec["seed"])).generate_match(spec)


def generate_all_matches() -> dict[str, list[dict[str, Any]]]:
    return {spec["id"]: generate_match_events(spec) for spec in MATCH_SPECS}


def match_spec(match_id: str) -> dict[str, Any] | None:
    return next((s for s in MATCH_SPECS if s["id"] == match_id), None)
