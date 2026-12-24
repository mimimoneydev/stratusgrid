"""Original architectural floorplans for StratusGrid's three fictional maps.

Every coordinate, wall, callout, site and prop is original vector geometry
authored for this project. Nothing here is traced from, or derived from, any
commercial game's map assets.
"""

from __future__ import annotations

import math
from typing import Any

from .models import (
    CalloutDef,
    CoverDef,
    ElevationDef,
    MapDefinition,
    Point,
    RawBounds,
    RoomDef,
    SiteDef,
    SpawnDef,
    TeleporterDef,
    WallDef,
)


def _room(
    rid: str,
    name: str,
    x: float,
    y: float,
    w: float,
    h: float,
    kind: str = "room",
    elevation: str = "Ground",
) -> RoomDef:
    return RoomDef(id=rid, name=name, x=x, y=y, w=w, h=h, kind=kind, elevation=elevation)  # type: ignore[arg-type]


def _site(sid: str, name: str, x: float, y: float, w: float, h: float, plants: list[tuple[float, float]]) -> SiteDef:
    return SiteDef(
        id=sid,
        name=name,
        x=x,
        y=y,
        w=w,
        h=h,
        center=Point(x=x + w / 2, y=y + h / 2),
        plant_points=[Point(x=px, y=py) for px, py in plants],
    )


def _elev(
    eid: str,
    name: str,
    kind: str,
    x: float,
    y: float,
    w: float,
    h: float,
    label_x: float,
    label_y: float,
) -> ElevationDef:
    return ElevationDef(
        id=eid, name=name, kind=kind, x=x, y=y, w=w, h=h, label_x=label_x, label_y=label_y  # type: ignore[arg-type]
    )


def _callout(cid: str, name: str, short: str, x: float, y: float, kind: str, site: str | None = None) -> CalloutDef:
    return CalloutDef(id=cid, name=name, short=short, x=x, y=y, kind=kind, site=site)  # type: ignore[arg-type]


def _wall(points: list[tuple[float, float]], thickness: float = 6.0, style: str = "outer") -> WallDef:
    return WallDef(points=[[float(x), float(y)] for x, y in points], thickness=thickness, style=style)  # type: ignore[arg-type]


def _cover(x: float, y: float, w: float, h: float, kind: str = "crate", label: str | None = None) -> CoverDef:
    return CoverDef(x=x, y=y, w=w, h=h, kind=kind, label=label)  # type: ignore[arg-type]


# ---------------------------------------------------------------------------
# CITADEL — three-lane mid-control map
# ---------------------------------------------------------------------------

_CITADEL = MapDefinition(
    id="citadel",
    name="Citadel",
    tagline="Three-lane mid-control fortress",
    description=(
        "A symmetrical three-lane stronghold. Mid Courtyard and Mid Window decide who owns "
        "the connectors; Heaven positions overlook both sites."
    ),
    layout="3-lane mid-control",
    raw_bounds=RawBounds(min_x=-3400, max_x=3800, min_y=-3000, max_y=4200),
    rooms=[
        _room("spawn_attack", "Attacker Spawn", 390, 880, 220, 80, "spawn"),
        _room("a_lobby", "A Lobby", 90, 780, 300, 100, "lane"),
        _room("a_main", "A Main", 80, 500, 170, 300, "lane"),
        _room("a_connector", "A Connector", 230, 520, 170, 100, "corridor"),
        _room("a_site", "A Site", 70, 230, 250, 280, "site"),
        _room("a_heaven", "A Heaven", 70, 150, 110, 90, "corridor", "Elevated/Heaven"),
        _room("a_link", "A Link", 300, 190, 120, 90, "corridor"),
        _room("ct_left", "CT West", 320, 100, 100, 100, "corridor"),
        _room("def_spawn", "Defender Spawn", 390, 40, 220, 110, "spawn"),
        _room("ct_right", "CT East", 580, 100, 100, 100, "corridor"),
        _room("b_link", "B Link", 580, 190, 120, 90, "corridor"),
        _room("b_site", "B Site", 690, 230, 250, 280, "site"),
        _room("b_heaven", "B Heaven", 830, 150, 110, 90, "corridor", "Elevated/Heaven"),
        _room("b_connector", "B Connector", 600, 520, 170, 100, "corridor"),
        _room("b_main", "B Main", 750, 500, 170, 300, "lane"),
        _room("b_lobby", "B Lobby", 610, 780, 300, 100, "lane"),
        _room("mid_court", "Mid Courtyard", 390, 430, 220, 330, "lane"),
        _room("mid_gate", "Mid Gate", 420, 300, 160, 140, "lane"),
        _room("mid_top", "Mid Top", 440, 150, 120, 160, "lane"),
        _room("mid_window", "Mid Window", 600, 380, 80, 80, "corridor", "Elevated/Heaven"),
    ],
    sites=[
        _site("A", "A Site", 70, 230, 250, 280, [(180, 350), (220, 380), (160, 410)]),
        _site("B", "B Site", 690, 230, 250, 280, [(800, 350), (840, 390), (780, 415)]),
    ],
    elevations=[
        _elev("a_heaven", "A Heaven", "Heaven", 70, 150, 110, 90, 125, 195),
        _elev("b_heaven", "B Heaven", "Heaven", 830, 150, 110, 90, 885, 195),
        _elev("mid_window", "Mid Window", "Heaven", 600, 380, 80, 80, 640, 420),
    ],
    callouts=[
        _callout("a_site", "A Site", "A-Site", 195, 360, "site", "A"),
        _callout("a_main", "A Main", "A-Main", 165, 650, "lane", "A"),
        _callout("a_lobby", "A Lobby", "A-Lobby", 240, 830, "lane", "A"),
        _callout("a_heaven", "A Heaven", "A-Heaven", 125, 195, "elevation", "A"),
        _callout("a_connector", "A Connector", "A-Link", 320, 570, "room", "A"),
        _callout("a_link", "A Link", "CT-A", 360, 235, "room", "A"),
        _callout("b_site", "B Site", "B-Site", 815, 360, "site", "B"),
        _callout("b_main", "B Main", "B-Main", 835, 650, "lane", "B"),
        _callout("b_lobby", "B Lobby", "B-Lobby", 760, 830, "lane", "B"),
        _callout("b_heaven", "B Heaven", "B-Heaven", 885, 195, "elevation", "B"),
        _callout("b_connector", "B Connector", "B-Link", 685, 570, "room", "B"),
        _callout("b_link", "B Link", "CT-B", 640, 235, "room", "B"),
        _callout("mid_court", "Mid Courtyard", "Mid", 500, 600, "lane"),
        _callout("mid_gate", "Mid Gate", "Mid-Gate", 500, 370, "lane"),
        _callout("mid_top", "Mid Top", "Mid-Top", 500, 235, "lane"),
        _callout("mid_window", "Mid Window", "Window", 640, 420, "elevation"),
        _callout("atk_spawn", "Attacker Spawn", "ATK Spawn", 500, 925, "spawn"),
        _callout("def_spawn", "Defender Spawn", "DEF Spawn", 500, 90, "spawn"),
    ],
    walls=[
        _wall([(70, 150), (180, 150), (180, 230)]),
        _wall([(70, 150), (70, 510)]),
        _wall([(70, 510), (80, 510), (80, 800), (90, 800), (90, 880), (390, 880)]),
        _wall([(940, 150), (830, 150), (830, 230)]),
        _wall([(940, 150), (940, 510)]),
        _wall([(940, 510), (920, 510), (920, 800), (910, 800), (910, 880), (610, 880)]),
        _wall([(390, 40), (610, 40)]),
        _wall([(390, 40), (390, 100), (320, 100), (320, 190)]),
        _wall([(610, 40), (610, 100), (680, 100), (680, 190)]),
        _wall([(600, 460), (600, 380), (680, 380), (680, 460)], thickness=4, style="inner"),
        _wall([(300, 510), (300, 520)], thickness=4, style="inner"),
        _wall([(700, 510), (700, 520)], thickness=4, style="inner"),
        _wall([(440, 440), (440, 430)], thickness=4, style="inner"),
        _wall([(560, 440), (560, 430)], thickness=4, style="inner"),
    ],
    cover=[
        _cover(130, 350, 46, 46, "crate", "A Default"),
        _cover(230, 300, 54, 36, "crate"),
        _cover(268, 420, 40, 40, "box"),
        _cover(105, 440, 55, 30, "barrier"),
        _cover(160, 650, 46, 34, "crate"),
        _cover(95, 570, 34, 56, "barrier"),
        _cover(260, 815, 60, 30, "crate"),
        _cover(470, 560, 60, 40, "crate", "Mid Box"),
        _cover(410, 680, 44, 44, "crate"),
        _cover(540, 470, 40, 40, "box"),
        _cover(450, 340, 36, 36, "box"),
        _cover(620, 402, 24, 24, "box"),
        _cover(760, 340, 50, 50, "crate", "B Default"),
        _cover(860, 430, 44, 36, "crate"),
        _cover(720, 280, 60, 34, "crate"),
        _cover(880, 300, 36, 56, "barrier"),
        _cover(810, 650, 46, 34, "crate"),
        _cover(860, 570, 34, 56, "barrier"),
        _cover(680, 815, 60, 30, "crate"),
        _cover(310, 548, 36, 30, "crate"),
        _cover(654, 548, 36, 30, "crate"),
    ],
    teleporters=[],
    spawns=SpawnDef(attack=Point(x=500, y=920), defense=Point(x=500, y=90)),
)


# ---------------------------------------------------------------------------
# HARBORLINE — two-site split map with a sunken canal
# ---------------------------------------------------------------------------

_HARBORLINE = MapDefinition(
    id="harborline",
    name="Harborline",
    tagline="Two-site split over a sunken canal",
    description=(
        "Two isolated site pods connected by A Dock and B Dock. The sunken Canal and its "
        "single Bridge force teams to fight for information before committing."
    ),
    layout="2-site split",
    raw_bounds=RawBounds(min_x=-4200, max_x=4200, min_y=-2600, max_y=4400),
    rooms=[
        _room("spawn_attack", "Attacker Spawn", 390, 880, 220, 90, "spawn"),
        _room("a_dock", "A Dock", 180, 780, 240, 100, "lane"),
        _room("a_long", "A Long", 80, 500, 140, 300, "lane"),
        _room("a_short", "A Short", 260, 480, 110, 310, "lane"),
        _room("a_site", "A Site", 70, 240, 270, 260, "site"),
        _room("a_heaven", "A Heaven", 70, 150, 110, 100, "corridor", "Elevated/Heaven"),
        _room("a_market", "Market", 350, 420, 130, 160, "room"),
        _room("a_gate", "A Gate", 240, 190, 130, 60, "corridor"),
        _room("ct_left", "CT West", 270, 100, 130, 100, "corridor"),
        _room("def_spawn", "Defender Spawn", 390, 40, 220, 100, "spawn"),
        _room("ct_right", "CT East", 590, 100, 110, 100, "corridor"),
        _room("b_gate", "B Gate", 640, 190, 100, 60, "corridor"),
        _room("b_site", "B Site", 660, 240, 270, 260, "site"),
        _room("b_heaven", "B Heaven", 820, 150, 110, 100, "corridor", "Elevated/Heaven"),
        _room("b_short", "B Short", 650, 480, 110, 310, "lane"),
        _room("b_long", "B Long", 800, 500, 120, 300, "lane"),
        _room("b_dock", "B Dock", 580, 780, 240, 100, "lane"),
        _room("canal", "Canal", 450, 240, 100, 650, "lane", "Lower/Underpass"),
        _room("canal_bridge", "Canal Bridge", 440, 590, 120, 60, "corridor"),
        _room("overlook", "Overlook", 430, 130, 140, 110, "corridor", "Elevated/Heaven"),
    ],
    sites=[
        _site("A", "A Site", 70, 240, 270, 260, [(205, 350), (235, 390), (170, 415)]),
        _site("B", "B Site", 660, 240, 270, 260, [(795, 350), (765, 390), (835, 415)]),
    ],
    elevations=[
        _elev("a_heaven", "A Heaven", "Heaven", 70, 150, 110, 100, 125, 200),
        _elev("b_heaven", "B Heaven", "Heaven", 820, 150, 110, 100, 875, 200),
        _elev("overlook", "Overlook", "Heaven", 430, 130, 140, 110, 500, 185),
        _elev("canal", "Canal Trench", "Underpass", 450, 240, 100, 650, 500, 760),
    ],
    callouts=[
        _callout("a_site", "A Site", "A-Site", 205, 360, "site", "A"),
        _callout("a_long", "A Long", "A-Long", 150, 650, "lane", "A"),
        _callout("a_short", "A Short", "A-Short", 315, 640, "lane", "A"),
        _callout("a_dock", "A Dock", "A-Dock", 300, 830, "lane", "A"),
        _callout("a_heaven", "A Heaven", "A-Heaven", 125, 195, "elevation", "A"),
        _callout("market", "Market", "Market", 415, 500, "room", "A"),
        _callout("a_gate", "A Gate", "CT-A", 305, 225, "room", "A"),
        _callout("canal", "Canal", "Canal", 500, 720, "lane"),
        _callout("bridge", "Canal Bridge", "Bridge", 500, 620, "room"),
        _callout("overlook", "Overlook", "Overlook", 500, 185, "elevation"),
        _callout("b_site", "B Site", "B-Site", 795, 360, "site", "B"),
        _callout("b_long", "B Long", "B-Long", 860, 650, "lane", "B"),
        _callout("b_short", "B Short", "B-Short", 705, 640, "lane", "B"),
        _callout("b_dock", "B Dock", "B-Dock", 700, 830, "lane", "B"),
        _callout("b_heaven", "B Heaven", "B-Heaven", 875, 195, "elevation", "B"),
        _callout("b_gate", "B Gate", "CT-B", 690, 225, "room", "B"),
        _callout("atk_spawn", "Attacker Spawn", "ATK Spawn", 500, 930, "spawn"),
        _callout("def_spawn", "Defender Spawn", "DEF Spawn", 500, 90, "spawn"),
    ],
    walls=[
        _wall([(70, 150), (180, 150), (180, 240)]),
        _wall([(70, 150), (70, 500)]),
        _wall([(70, 500), (80, 500), (80, 800), (180, 800), (180, 880), (390, 880)]),
        _wall([(920, 150), (820, 150), (820, 250)]),
        _wall([(920, 150), (920, 500)]),
        _wall([(920, 500), (920, 800), (820, 800), (820, 880), (610, 880)]),
        _wall([(390, 40), (610, 40)]),
        _wall([(390, 40), (390, 100), (270, 100), (270, 190), (240, 190)]),
        _wall([(610, 40), (610, 100), (700, 100), (700, 190), (740, 190)]),
        _wall([(430, 240), (430, 130), (570, 130), (570, 240)], thickness=5, style="inner"),
        _wall([(440, 590), (560, 590)], thickness=4, style="inner"),
        _wall([(440, 650), (560, 650)], thickness=4, style="inner"),
        _wall([(350, 420), (350, 580)], thickness=4, style="inner"),
        _wall([(650, 480), (650, 790)], thickness=4, style="inner"),
    ],
    cover=[
        _cover(110, 340, 44, 44, "crate", "A Default"),
        _cover(230, 320, 48, 36, "crate"),
        _cover(275, 420, 36, 40, "box"),
        _cover(150, 440, 50, 28, "barrier"),
        _cover(120, 650, 36, 44, "crate"),
        _cover(92, 560, 40, 30, "barrier"),
        _cover(300, 560, 34, 40, "crate"),
        _cover(318, 720, 36, 30, "crate"),
        _cover(375, 460, 34, 34, "crate"),
        _cover(430, 530, 36, 30, "box"),
        _cover(470, 740, 40, 30, "crate"),
        _cover(500, 430, 34, 34, "crate"),
        _cover(480, 606, 36, 28, "crate"),
        _cover(710, 340, 44, 44, "crate", "B Default"),
        _cover(830, 320, 48, 36, "crate"),
        _cover(875, 420, 36, 40, "box"),
        _cover(750, 440, 50, 28, "barrier"),
        _cover(840, 650, 36, 44, "crate"),
        _cover(870, 560, 40, 30, "barrier"),
        _cover(676, 560, 34, 40, "crate"),
        _cover(660, 720, 36, 30, "crate"),
        _cover(350, 820, 40, 30, "crate"),
        _cover(620, 820, 40, 30, "crate"),
    ],
    teleporters=[],
    spawns=SpawnDef(attack=Point(x=500, y=930), defense=Point(x=500, y=90)),
)


# ---------------------------------------------------------------------------
# FOUNDRY — teleporter / rotator map
# ---------------------------------------------------------------------------

_FOUNDRY = MapDefinition(
    id="foundry",
    name="Foundry",
    tagline="Teleporter rotator industrial complex",
    description=(
        "A compact smelting complex wrapped around the Furnace and Crucible. Two relay "
        "teleporters punish slow rotations and reward coordinated map control."
    ),
    layout="teleporter / rotator",
    raw_bounds=RawBounds(min_x=-3000, max_x=3400, min_y=-3400, max_y=3800),
    rooms=[
        _room("spawn_attack", "Attacker Spawn", 390, 890, 220, 80, "spawn"),
        _room("a_lobby", "A Lobby", 130, 800, 320, 90, "lane"),
        _room("a_rail", "A Rail", 80, 500, 140, 320, "lane"),
        _room("a_gate", "A Gate", 210, 500, 190, 100, "corridor"),
        _room("a_site", "A Site", 70, 240, 260, 270, "site"),
        _room("a_smelter", "A Smelter", 70, 150, 120, 100, "corridor", "Elevated/Heaven"),
        _room("a_link", "A Link", 310, 260, 130, 80, "corridor"),
        _room("ct_left", "CT West", 320, 100, 110, 170, "corridor"),
        _room("def_spawn", "Defender Spawn", 390, 40, 220, 100, "spawn"),
        _room("ct_right", "CT East", 570, 100, 110, 170, "corridor"),
        _room("b_link", "B Link", 560, 260, 120, 80, "corridor"),
        _room("b_site", "B Site", 670, 240, 260, 270, "site"),
        _room("b_smelter", "B Smelter", 810, 150, 120, 100, "corridor", "Elevated/Heaven"),
        _room("crucible", "Crucible", 430, 140, 140, 270, "lane"),
        _room("furnace", "Furnace", 390, 430, 220, 470, "lane"),
        _room("furnace_pit", "Furnace Pit", 450, 560, 100, 100, "corridor", "Lower/Underpass"),
        _room("b_gate", "B Gate", 580, 520, 210, 100, "corridor"),
        _room("b_rail", "B Rail", 780, 500, 140, 320, "lane"),
        _room("b_lobby", "B Lobby", 550, 800, 320, 90, "lane"),
    ],
    sites=[
        _site("A", "A Site", 70, 240, 260, 270, [(200, 350), (230, 390), (165, 420)]),
        _site("B", "B Site", 670, 240, 260, 270, [(800, 350), (770, 390), (835, 420)]),
    ],
    elevations=[
        _elev("a_smelter", "A Smelter", "Heaven", 70, 150, 120, 100, 130, 200),
        _elev("b_smelter", "B Smelter", "Heaven", 810, 150, 120, 100, 870, 200),
        _elev("furnace_pit", "Furnace Pit", "Underpass", 450, 560, 100, 100, 500, 610),
    ],
    callouts=[
        _callout("a_site", "A Site", "A-Site", 200, 360, "site", "A"),
        _callout("a_rail", "A Rail", "A-Rail", 150, 650, "lane", "A"),
        _callout("a_smelter", "A Smelter", "A-Smelter", 130, 195, "elevation", "A"),
        _callout("a_gate", "A Gate", "A-Gate", 305, 560, "room", "A"),
        _callout("a_link", "A Link", "A-Link", 375, 300, "room", "A"),
        _callout("west_relay", "West Relay", "Relay-W", 150, 745, "room"),
        _callout("furnace", "Furnace", "Furnace", 500, 470, "lane"),
        _callout("furnace_pit", "Furnace Pit", "Pit", 500, 610, "elevation"),
        _callout("crucible", "Crucible", "Crucible", 500, 255, "lane"),
        _callout("b_site", "B Site", "B-Site", 800, 360, "site", "B"),
        _callout("b_rail", "B Rail", "B-Rail", 850, 650, "lane", "B"),
        _callout("b_smelter", "B Smelter", "B-Smelter", 870, 195, "elevation", "B"),
        _callout("b_gate", "B Gate", "B-Gate", 690, 560, "room", "B"),
        _callout("b_link", "B Link", "B-Link", 625, 300, "room", "B"),
        _callout("east_relay", "East Relay", "Relay-E", 850, 745, "room"),
        _callout("atk_spawn", "Attacker Spawn", "ATK Spawn", 500, 930, "spawn"),
        _callout("def_spawn", "Defender Spawn", "DEF Spawn", 500, 90, "spawn"),
    ],
    walls=[
        _wall([(70, 150), (190, 150), (190, 240)]),
        _wall([(70, 150), (70, 510)]),
        _wall([(70, 510), (80, 510), (80, 800), (130, 800), (130, 890), (390, 890)]),
        _wall([(930, 150), (810, 150), (810, 240)]),
        _wall([(930, 150), (930, 510)]),
        _wall([(930, 510), (920, 510), (920, 800), (870, 800), (870, 890), (610, 890)]),
        _wall([(390, 40), (610, 40)]),
        _wall([(390, 40), (390, 100), (320, 100), (320, 260), (310, 260)]),
        _wall([(610, 40), (610, 100), (680, 100), (680, 260), (690, 260)]),
        _wall([(450, 560), (550, 560), (550, 660), (450, 660), (450, 560)], thickness=3, style="inner"),
        _wall([(390, 560), (390, 620)], thickness=4, style="inner"),
        _wall([(610, 560), (610, 620)], thickness=4, style="inner"),
    ],
    cover=[
        _cover(110, 330, 44, 44, "crate", "A Default"),
        _cover(220, 320, 48, 36, "crate"),
        _cover(270, 420, 36, 40, "box"),
        _cover(150, 450, 50, 28, "barrier"),
        _cover(120, 650, 36, 44, "crate"),
        _cover(100, 560, 36, 30, "barrier"),
        _cover(300, 548, 36, 30, "crate"),
        _cover(420, 660, 44, 40, "crate"),
        _cover(540, 470, 40, 36, "crate"),
        _cover(500, 740, 50, 30, "barrier"),
        _cover(450, 310, 34, 34, "crate"),
        _cover(530, 215, 36, 30, "box"),
        _cover(720, 330, 44, 44, "crate", "B Default"),
        _cover(830, 320, 48, 36, "crate"),
        _cover(880, 420, 36, 40, "box"),
        _cover(760, 450, 50, 28, "barrier"),
        _cover(840, 650, 36, 44, "crate"),
        _cover(870, 560, 36, 30, "barrier"),
        _cover(660, 548, 36, 30, "crate"),
        _cover(300, 830, 44, 30, "crate"),
        _cover(640, 830, 44, 30, "crate"),
    ],
    teleporters=[
        TeleporterDef(
            id="rail_relay",
            name="Rail Relay",
            entry=Point(x=150, y=745),
            exit=Point(x=850, y=745),
            bidirectional=True,
        ),
        TeleporterDef(
            id="crucible_lift",
            name="Crucible Lift",
            entry=Point(x=500, y=690),
            exit=Point(x=500, y=300),
            bidirectional=True,
        ),
    ],
    spawns=SpawnDef(attack=Point(x=500, y=930), defense=Point(x=500, y=90)),
)


MAPS: dict[str, MapDefinition] = {
    "citadel": _CITADEL,
    "harborline": _HARBORLINE,
    "foundry": _FOUNDRY,
}

MAP_ALIASES: dict[str, str] = {
    "citadel": "citadel",
    "c9 citadel": "citadel",
    "harborline": "harborline",
    "foundry": "foundry",
}

# Rooms that sit above an elevation zone (bridge over the sunken canal).
_GROUND_OVERRIDES: dict[str, list[tuple[float, float, float, float]]] = {
    "harborline": [(440, 590, 120, 60)],
}


def get_map(map_id: str) -> MapDefinition:
    key = (map_id or "citadel").strip().lower()
    return MAPS[MAP_ALIASES.get(key, "citadel")]


def raw_bounds_dict(map_def: MapDefinition) -> dict[str, float]:
    return map_def.raw_bounds.model_dump()


def elevation_at(map_id: str, x: float, y: float) -> str:
    """Return the elevation tag for a normalised point."""
    for ox, oy, ow, oh in _GROUND_OVERRIDES.get(map_id, []):
        if ox <= x <= ox + ow and oy <= y <= oy + oh:
            return "Ground"
    map_def = MAPS.get(map_id, _CITADEL)
    for elev in map_def.elevations:
        if elev.x <= x <= elev.x + elev.w and elev.y <= y <= elev.y + elev.h:
            return "Elevated/Heaven" if elev.kind == "Heaven" else "Lower/Underpass"
    return "Ground"


def site_at(map_id: str, x: float, y: float, pad: float = 20.0) -> str | None:
    map_def = MAPS.get(map_id, _CITADEL)
    for site in map_def.sites:
        if site.x - pad <= x <= site.x + site.w + pad and site.y - pad <= y <= site.y + site.h + pad:
            return site.id
    return None


def nearest_callout(map_id: str, x: float, y: float, site: str | None = None) -> CalloutDef:
    """Nearest architectural callout, optionally biased to a site."""
    map_def = MAPS.get(map_id, _CITADEL)
    best = map_def.callouts[0]
    best_score = float("inf")
    for c in map_def.callouts:
        if c.kind == "spawn" and (x < 120 or 880 < x or 120 < y < 880):
            continue
        score = math.hypot(c.x - x, c.y - y)
        if site and c.site == site:
            score *= 0.78
        if score < best_score:
            best_score = score
            best = c
    return best


def callout_name_at(map_id: str, x: float, y: float, site: str | None = None) -> str:
    return nearest_callout(map_id, x, y, site=site).name


def site_center(map_id: str, site: str) -> Point:
    map_def = MAPS.get(map_id, _CITADEL)
    for s in map_def.sites:
        if s.id == site:
            return s.center
    return map_def.sites[0].center


# ---------------------------------------------------------------------------
# Tactical playbooks used by the deterministic generator.
# Coordinates are normalised [0, 1000].
# ---------------------------------------------------------------------------

TACTICAL: dict[str, dict[str, Any]] = {
    "citadel": {
        "anchors": {
            "a_site": (200, 400),
            "mid": (500, 520),
            "b_site": (810, 400),
            "a_heaven": (130, 200),
            "b_heaven": (880, 200),
        },
        "routes": {
            "A": [(300, 835), (165, 720), (165, 610), (175, 520), (200, 400)],
            "B": [(700, 835), (835, 720), (835, 610), (825, 520), (800, 400)],
        },
        "site_slots": {
            "A": [(200, 380), (245, 430), (155, 445), (280, 360), (130, 470)],
            "B": [(800, 380), (755, 430), (850, 445), (720, 360), (870, 470)],
        },
        "execute_utility": {
            "A": [
                {"type": "recon", "callout": "A Main", "x": 165, "y": 640, "prefer": "Initiator"},
                {"type": "smoke", "callout": "A Heaven", "x": 125, "y": 225, "prefer": "Controller"},
                {"type": "smoke", "callout": "A Site", "x": 215, "y": 360, "prefer": "Controller"},
                {"type": "flash", "callout": "A Main", "x": 185, "y": 500, "prefer": "Duelist"},
                {"type": "flash", "callout": "A Site", "x": 235, "y": 415, "prefer": "Initiator"},
            ],
            "B": [
                {"type": "recon", "callout": "B Main", "x": 835, "y": 640, "prefer": "Initiator"},
                {"type": "smoke", "callout": "B Heaven", "x": 885, "y": 225, "prefer": "Controller"},
                {"type": "smoke", "callout": "B Site", "x": 795, "y": 360, "prefer": "Controller"},
                {"type": "flash", "callout": "B Main", "x": 820, "y": 500, "prefer": "Duelist"},
                {"type": "flash", "callout": "B Site", "x": 775, "y": 415, "prefer": "Initiator"},
            ],
        },
        "fake_utility": {
            "A": [
                {"type": "recon", "callout": "A Main", "x": 165, "y": 625, "prefer": "Initiator"},
                {"type": "flash", "callout": "A Main", "x": 190, "y": 565, "prefer": "Duelist"},
            ],
            "B": [
                {"type": "recon", "callout": "B Main", "x": 835, "y": 625, "prefer": "Initiator"},
                {"type": "flash", "callout": "B Main", "x": 810, "y": 565, "prefer": "Duelist"},
            ],
        },
        "mid_callout": "Mid Courtyard",
        "retake_points": {"A": (230, 420), "B": (770, 420)},
    },
    "harborline": {
        "anchors": {
            "a_site": (210, 395),
            "mid": (500, 618),
            "b_site": (790, 395),
            "a_heaven": (125, 200),
            "b_heaven": (875, 200),
        },
        "routes": {
            "A": [(320, 835), (305, 720), (310, 600), (295, 500), (215, 405)],
            "B": [(680, 835), (695, 720), (690, 600), (705, 500), (785, 405)],
        },
        "site_slots": {
            "A": [(205, 380), (250, 430), (160, 445), (280, 370), (135, 470)],
            "B": [(795, 380), (750, 430), (840, 445), (720, 370), (865, 470)],
        },
        "execute_utility": {
            "A": [
                {"type": "recon", "callout": "A Long", "x": 150, "y": 650, "prefer": "Initiator"},
                {"type": "smoke", "callout": "A Heaven", "x": 125, "y": 225, "prefer": "Controller"},
                {"type": "smoke", "callout": "A Site", "x": 210, "y": 360, "prefer": "Controller"},
                {"type": "flash", "callout": "A Long", "x": 140, "y": 505, "prefer": "Duelist"},
                {"type": "flash", "callout": "A Short", "x": 300, "y": 500, "prefer": "Initiator"},
            ],
            "B": [
                {"type": "recon", "callout": "B Long", "x": 860, "y": 650, "prefer": "Initiator"},
                {"type": "smoke", "callout": "B Heaven", "x": 875, "y": 225, "prefer": "Controller"},
                {"type": "smoke", "callout": "B Site", "x": 790, "y": 360, "prefer": "Controller"},
                {"type": "flash", "callout": "B Long", "x": 850, "y": 505, "prefer": "Duelist"},
                {"type": "flash", "callout": "B Site", "x": 725, "y": 425, "prefer": "Initiator"},
            ],
        },
        "fake_utility": {
            "A": [
                {"type": "recon", "callout": "A Long", "x": 150, "y": 625, "prefer": "Initiator"},
                {"type": "flash", "callout": "A Long", "x": 160, "y": 565, "prefer": "Duelist"},
            ],
            "B": [
                {"type": "recon", "callout": "B Long", "x": 860, "y": 625, "prefer": "Initiator"},
                {"type": "flash", "callout": "B Long", "x": 850, "y": 565, "prefer": "Duelist"},
            ],
        },
        "mid_callout": "Canal Bridge",
        "retake_points": {"A": (250, 430), "B": (750, 430)},
    },
    "foundry": {
        "anchors": {
            "a_site": (200, 400),
            "mid": (500, 470),
            "b_site": (800, 400),
            "a_heaven": (130, 200),
            "b_heaven": (870, 200),
        },
        "routes": {
            "A": [(300, 840), (170, 760), (150, 640), (160, 520), (200, 400)],
            "B": [(700, 840), (830, 760), (850, 640), (840, 520), (800, 400)],
        },
        "site_slots": {
            "A": [(200, 380), (245, 430), (155, 445), (280, 360), (130, 470)],
            "B": [(800, 380), (755, 430), (850, 445), (720, 360), (870, 470)],
        },
        "execute_utility": {
            "A": [
                {"type": "recon", "callout": "A Rail", "x": 150, "y": 650, "prefer": "Initiator"},
                {"type": "smoke", "callout": "A Smelter", "x": 130, "y": 225, "prefer": "Controller"},
                {"type": "smoke", "callout": "A Site", "x": 205, "y": 360, "prefer": "Controller"},
                {"type": "flash", "callout": "A Rail", "x": 145, "y": 505, "prefer": "Duelist"},
                {"type": "flash", "callout": "A Gate", "x": 285, "y": 505, "prefer": "Initiator"},
            ],
            "B": [
                {"type": "recon", "callout": "B Rail", "x": 850, "y": 650, "prefer": "Initiator"},
                {"type": "smoke", "callout": "B Smelter", "x": 870, "y": 225, "prefer": "Controller"},
                {"type": "smoke", "callout": "B Site", "x": 795, "y": 360, "prefer": "Controller"},
                {"type": "flash", "callout": "B Rail", "x": 855, "y": 505, "prefer": "Duelist"},
                {"type": "flash", "callout": "B Gate", "x": 715, "y": 505, "prefer": "Initiator"},
            ],
        },
        "fake_utility": {
            "A": [
                {"type": "recon", "callout": "A Rail", "x": 150, "y": 625, "prefer": "Initiator"},
                {"type": "flash", "callout": "A Rail", "x": 160, "y": 565, "prefer": "Duelist"},
            ],
            "B": [
                {"type": "recon", "callout": "B Rail", "x": 850, "y": 625, "prefer": "Initiator"},
                {"type": "flash", "callout": "B Rail", "x": 840, "y": 565, "prefer": "Duelist"},
            ],
        },
        "mid_callout": "Furnace",
        "retake_points": {"A": (245, 430), "B": (755, 430)},
    },
}

# Utility cast ordering inside an execute window (seconds before site entry).
EXECUTE_CAST_OFFSETS: tuple[float, ...] = (-3.2, -2.5, -1.9, -1.2, -0.5)
FAKE_CAST_OFFSETS: tuple[float, ...] = (-6.5, -5.8)


def tactical_for(map_id: str) -> dict[str, Any]:
    return TACTICAL.get(map_id, TACTICAL["citadel"])
