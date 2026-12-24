"""Grounded AI tactical analyst.

Every answer is assembled from DuckDB aggregations first (round, economy,
first-duel, sniper, utility, rotation and player views). When OPENAI_API_KEY is
configured the LLM only rewrites that evidence into a coach-friendly brief and
must cite rounds as [Round N]. Without a key, a deterministic synthesis engine
produces the same evidence-cited brief instantly.
"""

from __future__ import annotations

import json
import os
import time
from collections import defaultdict
from typing import Any

import httpx

from .analytics import TelemetryWarehouse, evaluate_counter_strat
from .maps import nearest_callout, site_center
from .models import (
    AnalystQueryRequest,
    AnalystResponse,
    Citation,
    CounterStratRequest,
    CounterUtility,
    MatchPayload,
)

SUPPORTED_INTENTS = ("counter", "sightline", "rotation", "utility", "economy", "plant", "player", "site", "overview")


def _clause(round_ids: list[int] | None, column: str = "round_no") -> tuple[str, list[Any]]:
    if not round_ids:
        return "", []
    clean = sorted({int(r) for r in round_ids if 1 <= int(r) <= 60})
    if not clean:
        return "", []
    placeholders = ", ".join("?" for _ in clean)
    return f" AND {column} IN ({placeholders})", clean


def _fmt_pct(value: float | None) -> str:
    return f"{round(float(value or 0))}%"


def _team_name(payload: MatchPayload, team_id: str) -> str:
    return next((t.name for t in payload.match.teams if t.id == team_id), team_id)


def _team_short(payload: MatchPayload, team_id: str) -> str:
    return next((t.short_name for t in payload.match.teams if t.id == team_id), team_id)


def _rounds_from_agg(raw: Any) -> list[int]:
    if raw is None:
        return []
    if isinstance(raw, (list, tuple)):
        return [int(x) for x in raw]
    out: list[int] = []
    for part in str(raw).replace(" ", "").split(","):
        if part.isdigit():
            out.append(int(part))
    return sorted(set(out))


def _cite(round_no: int, detail: str, t: float | None = None, kind: str = "round") -> Citation:
    return Citation(round=int(round_no), label=f"Round {int(round_no)}", detail=detail, t=t, kind=kind)


def _point_along_path(points: list[tuple[float, float]], fraction: float) -> tuple[float, float]:
    """Return the point at `fraction` of a polyline's arc length."""
    if not points:
        return (500.0, 500.0)
    if len(points) == 1:
        return points[0]
    seg_lengths = [((points[i + 1][0] - points[i][0]) ** 2 + (points[i + 1][1] - points[i][1]) ** 2) ** 0.5 for i in range(len(points) - 1)]
    total = sum(seg_lengths)
    if total <= 1e-9:
        return points[0]
    remaining = max(0.0, min(1.0, fraction)) * total
    for i, seg in enumerate(seg_lengths):
        if remaining <= seg or i == len(seg_lengths) - 1:
            u = remaining / seg if seg > 0 else 1.0
            return (
                points[i][0] + (points[i + 1][0] - points[i][0]) * u,
                points[i][1] + (points[i + 1][1] - points[i][1]) * u,
            )
        remaining -= seg
    return points[-1]


class GroundedAnalyst:
    def __init__(self, warehouse: TelemetryWarehouse) -> None:
        self.wh = warehouse
        self.payload = warehouse.payload

    # -- public -------------------------------------------------------------

    def query(self, request: AnalystQueryRequest) -> AnalystResponse:
        started = time.perf_counter()
        question = request.question.strip()
        intent = self._classify(question)
        try:
            evidence = self._gather(intent, question, request.round_ids)
        except Exception as exc:  # pragma: no cover - defensive fallback
            evidence = {
                "intent": "overview",
                "answer": f"I could not complete that aggregation ({type(exc).__name__}). Try asking about executes, sniper duels, rotations, economy or a counter-strat.",
                "citations": [],
                "follow_ups": ["Give me the full match brief", "What are their A-site execute tendencies?"],
                "evidence_count": 0,
                "facts": {},
            }
        answer = evidence["answer"]
        engine: str = "heuristic"
        if os.getenv("OPENAI_API_KEY"):
            rewritten = self._llm_rewrite(question, evidence)
            if rewritten:
                answer = rewritten
                engine = "llm"
        citations = self._dedupe_citations(evidence.get("citations", []))[:6]
        elapsed = round((time.perf_counter() - started) * 1000, 1)
        return AnalystResponse(
            match_id=self.payload.match.id,
            question=question,
            answer=answer,
            citations=citations,
            follow_ups=evidence.get("follow_ups", [])[:4],
            engine=engine,  # type: ignore[arg-type]
            intent=evidence.get("intent", intent),
            grounded=True,
            evidence_count=int(evidence.get("evidence_count", 0)),
            latency_ms=elapsed,
        )

    # -- classification -----------------------------------------------------

    def _classify(self, q: str) -> str:
        s = q.lower()
        if any(k in s for k in ["counter", "what-if", "what if", "shut down", "shut them", "stop their", "stop the", "disrupt", "break their"]):
            return "counter"
        if any(k in s for k in ["sniper", "first duel", "first-duel", "first blood", "opening duel", "sightline", "long-range", "long range", "awp", "opening pick"]):
            return "sightline"
        if any(k in s for k in ["rotat", "anchor", "over-rotat", "overrotat", "over rotate", "leave site", "rotation speed"]):
            return "rotation"
        if any(k in s for k in ["execute", "utility", "combo", "smoke", "flash", "recon", "site take", "site hit", "choreography"]):
            return "utility"
        if any(k in s for k in ["economy", "buy", "eco", "pistol", "force", "bonus", "save", "spend", "loadout", "money"]):
            return "economy"
        if any(k in s for k in ["plant", "post-plant", "post plant", "spike", "defuse", "retake"]):
            return "plant"
        if any(k in s for k in ["who is", "best player", "top player", "mvp", "rating", "kast", "player", "roster", "fragger"]):
            return "player"
        if any(k in s for k in ["which site", "a site", "b site", "site preference", "site tendency", "site split", "map tendency", "site"]):
            return "site"
        return "overview"

    def _focus_team(self, q: str) -> str:
        s = q.lower()
        if any(k in s for k in ["cloud9", " c9", "our ", "we ", "ours"]):
            return self.payload.match.focus_team_id
        return self.payload.match.opponent_team_id

    # -- evidence gathering -------------------------------------------------

    def _gather(self, intent: str, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        dispatch = {
            "counter": self._counter,
            "sightline": self._sightline,
            "rotation": self._rotation,
            "utility": self._utility,
            "economy": self._economy,
            "plant": self._plant,
            "player": self._player,
            "site": self._site,
            "overview": self._overview,
        }
        return dispatch[intent](question, round_ids)

    # -- 1. Utility / execute tendencies -----------------------------------

    def _utility(self, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        p = self.payload
        target = self._focus_team(question)
        target_name = _team_name(p, target)
        clause, params = _clause(round_ids)
        rows = self.wh.rows(
            f"""
            SELECT name, site, phase, COUNT(*) AS times,
                   STRING_AGG(CAST(round_no AS VARCHAR), ',' ORDER BY round_no) AS rounds,
                   ROUND(AVG(start_t), 1) AS avg_start,
                   ROUND(AVG(round_size), 1) AS avg_casts,
                   MAX(plant_linked) AS plant_linked
            FROM sequences
            WHERE side = 'attack' AND team_id = ? {clause}
            GROUP BY name, site, phase
            ORDER BY times DESC, avg_start ASC
            """,
            [target, *params],
        )
        if not rows:
            return self._overview(question, round_ids)
        executes = [r for r in rows if r["phase"] == "execute"] or rows
        total = sum(int(r["times"]) for r in rows)
        by_site: dict[str, int] = defaultdict(int)
        for r in rows:
            if r["site"]:
                by_site[r["site"]] += int(r["times"])
        top = executes[:3]
        earliest = min(float(r["avg_start"]) for r in executes)
        latest = max(float(r["avg_start"]) for r in executes)
        top_site = max(by_site, key=by_site.get) if by_site else "A"
        site_share = round(by_site.get(top_site, 0) / max(1, sum(by_site.values())) * 100)

        lines = [f"**{target_name} attack executes — {total} clustered sequences**"]
        for r in top:
            rounds = _rounds_from_agg(r["rounds"])
            rounds_txt = ", ".join(str(x) for x in rounds[:6]) + ("…" if len(rounds) > 6 else "")
            lines.append(
                f"- **{r['name']}** — {r['times']}x on {r['site']}-Site (Rounds {rounds_txt}); utility window opens at **{float(r['avg_start']):.0f}s** with {float(r['avg_casts']):.1f} casts."
            )
        lines.append(
            f"- Site lean: **{top_site}-Site {site_share}%** of tracked executes; first utility lands between **{earliest:.0f}s and {latest:.0f}s**."
        )
        best = top[0]
        best_rounds = _rounds_from_agg(best["rounds"])
        lines.append(
            f"**Coaching action:** pre-place a smoke on the {best['site']}-Site entry choke and hold a counter-flash for the **{float(best['avg_start']):.0f}s** window — that is the exact timing of \"{best['name']}\"."
        )
        citations = [
            _cite(
                rounds[0] if rounds else 1,
                f"{r['name']} — {r['times']}x on {r['site']}-Site, avg start {float(r['avg_start']):.1f}s",
                t=float(r["avg_start"]),
                kind="sequence",
            )
            for r in top
            if (rounds := _rounds_from_agg(r["rounds"]))
        ]
        follow = [
            f"Build a counter-strat for their {top_site}-Site execute",
            "How do their defenders rotate when we hit the opposite site?",
            "Who wins the opening duels on this map?",
        ]
        return {
            "intent": "utility",
            "answer": "\n".join(lines),
            "citations": citations,
            "follow_ups": follow,
            "evidence_count": total + len(rows),
            "facts": {"target_team": target_name, "top_executes": rows[:6], "site_counts": dict(by_site), "total_sequences": total},
        }

    # -- 2. Sightlines / first duels ---------------------------------------

    def _sightline(self, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        p = self.payload
        clause, params = _clause(round_ids)
        fd_summary = self.wh.rows(
            f"""
            SELECT killer_team_id, COUNT(*) AS first_duels,
                   SUM(CASE WHEN weapon_category = 'Long-Range Sniper' THEN 1 ELSE 0 END) AS sniper_fds,
                   ROUND(AVG(distance), 1) AS avg_distance,
                   ROUND(AVG(CASE WHEN traded THEN 1.0 ELSE 0.0 END) * 100, 1) AS traded_rate
            FROM v_first_duels WHERE 1 = 1 {clause}
            GROUP BY killer_team_id
            """,
            params,
        )
        fd_rows = self.wh.rows(
            f"""
            SELECT round_no, t, killer_name, killer_team_id, killer_role, victim_name, victim_team_id, weapon, weapon_category, distance, traded, trade_spacing_score, callout, site
            FROM v_first_duels WHERE 1 = 1 {clause}
            ORDER BY round_no
            """,
            params,
        )
        snipers = self.wh.rows(
            f"""
            SELECT killer_id, killer_name, killer_team_id, COUNT(*) AS kills,
                   ROUND(AVG(distance), 1) AS avg_distance,
                   SUM(CASE WHEN first_duel THEN 1 ELSE 0 END) AS first_duel_kills,
                   STRING_AGG(DISTINCT callout, ', ') AS callouts
            FROM v_sniper_kills WHERE 1 = 1 {clause}
            GROUP BY killer_id, killer_name, killer_team_id
            ORDER BY kills DESC
            """,
            params,
        )
        sniper_rows = self.wh.rows(
            f"""
            SELECT round_no, t, killer_name, killer_team_id, victim_name, weapon, distance, first_duel, callout, traded
            FROM v_sniper_kills WHERE 1 = 1 {clause}
            ORDER BY round_no
            """,
            params,
        )
        if not fd_rows:
            return self._overview(question, round_ids)
        focus = p.match.focus_team_id
        opp = p.match.opponent_team_id
        focus_name = _team_name(p, focus)
        opp_name = _team_name(p, opp)
        fd_by_team = {r["killer_team_id"]: r for r in fd_summary}
        focus_fd = int(fd_by_team.get(focus, {}).get("first_duels", 0) or 0)
        opp_fd = int(fd_by_team.get(opp, {}).get("first_duels", 0) or 0)
        total_fd = focus_fd + opp_fd or 1
        traded_rate = round(sum(1 for r in fd_rows if r["traded"]) / len(fd_rows) * 100)
        avg_dist = round(sum(float(r["distance"]) for r in fd_rows) / len(fd_rows), 1)

        lines = [f"**Opening duels & sightlines — {focus_name} {focus_fd} · {opp_fd} {opp_name}**"]
        lines.append(
            f"- First-duel split: **{focus_name} {round(focus_fd / total_fd * 100)}%** vs **{opp_name} {round(opp_fd / total_fd * 100)}%** across {len(fd_rows)} opening duels. Average engagement distance: **{avg_dist}px**; only **{traded_rate}%** of opening deaths are traded."
        )
        if snipers:
            for s in snipers[:2]:
                lines.append(
                    f"- **{s['killer_name']} ({_team_short(p, s['killer_team_id'])})** — **{s['kills']} sniper kills** ({s['first_duel_kills']} opening), avg distance **{float(s['avg_distance']):.0f}px**, working {s['callouts']}."
                )
            top_sniper = snipers[0]
            sniper_rounds = [r for r in sniper_rows if r["killer_name"] == top_sniper["killer_name"]]
            worst = max(sniper_rounds, key=lambda r: float(r["distance"])) if sniper_rounds else None
            if worst:
                lines.append(
                    f"- Longest punishing angle: **{worst['killer_name']}** eliminated **{worst['victim_name']}** at {worst['callout']} from **{float(worst['distance']):.0f}px** in Round {worst['round_no']} ({worst['weapon']})."
                )
        untraded_snipers = [r for r in sniper_rows if not r["traded"]]
        lines.append(
            f"**Coaching action:** do not dry-peek the {snipers[0]['callouts'].split(',')[0] if snipers else 'Heaven'} angle. Break it with recon + entry flash and send a trade partner within 180px — {len(untraded_snipers)} of {len(sniper_rows)} sniper kills were untraded."
        )
        citations: list[Citation] = []
        if snipers:
            lead = snipers[0]
            for r in [x for x in sniper_rows if x["killer_name"] == lead["killer_name"]][:2]:
                citations.append(
                    _cite(
                        r["round_no"],
                        f"{r['killer_name']} ({r['weapon']}) over {r['victim_name']} at {r['callout']} — {float(r['distance']):.0f}px, {'traded' if r['traded'] else 'untraded'}",
                        t=float(r["t"]),
                        kind="sniper",
                    )
                )
        for r in fd_rows:
            if len(citations) >= 4:
                break
            citations.append(
                _cite(
                    r["round_no"],
                    f"Opening duel: {r['killer_name']} ({r['weapon']}) over {r['victim_name']} at {r['callout']} — {float(r['distance']):.0f}px, {'traded' if r['traded'] else 'untraded'}",
                    t=float(r["t"]),
                    kind="first_duel",
                )
            )
        follow = [
            "How fast do their defenders rotate after first utility?",
            "What is their most repeated execute pattern?",
            "Build a counter-strat against their opening picks",
        ]
        return {
            "intent": "sightline",
            "answer": "\n".join(lines),
            "citations": citations,
            "follow_ups": follow,
            "evidence_count": len(fd_rows) + len(sniper_rows),
            "facts": {
                "first_duel_summary": fd_summary,
                "snipers": snipers[:4],
                "opening_duels": fd_rows[:10],
                "sniper_kills": sniper_rows[:10],
            },
        }

    # -- 3. Rotations -------------------------------------------------------

    def _rotation(self, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        p = self.payload
        target = self._focus_team(question)
        clause, params = _clause(round_ids)
        profiles = self.wh.rows(
            """
            SELECT player_id, player_name, team_id, role, anchor_site, rounds_evaluated,
                   avg_speed_px_s, max_speed_px_s, over_rotation_count, over_rotation_rate_pct, label
            FROM v_rotation_profiles
            WHERE rounds_evaluated > 0 AND team_id = ?
            ORDER BY over_rotation_rate_pct DESC, avg_speed_px_s DESC
            """,
            [target],
        )
        events = self.wh.rows(
            f"""
            SELECT round_no, player_name, team_id, role, anchor_site, hit_site, trigger_t, trigger_kind, trigger_callout,
                   displacement_px, avg_speed_px_s, delay_s
            FROM v_rotation_events
            WHERE over_rotated = TRUE AND team_id = ? {clause}
            ORDER BY round_no, avg_speed_px_s DESC
            """,
            [target, *params],
        )
        if not profiles:
            return self._overview(question, round_ids)
        over_profiles = [r for r in profiles if int(r["over_rotation_count"] or 0) > 0]
        lines = ["**Rotation velocity & anchor discipline**"]
        if over_profiles:
            for r in over_profiles[:3]:
                lines.append(
                    f"- **{r['player_name']} ({_team_short(p, r['team_id'])}, {r['role']})** — flagged **{r['over_rotation_count']}x** in {r['rounds_evaluated']} evaluated rounds ({_fmt_pct(r['over_rotation_rate_pct'])}); avg window speed **{float(r['avg_speed_px_s']):.0f} px/s**, peak **{float(r['max_speed_px_s']):.0f} px/s** (threshold {int(p.rotation.threshold_px_s)} px/s)."
                )
        else:
            lines.append("- No defender crossed the 55 px/s early-rotation threshold in the selected rounds.")
        disciplined = [r for r in profiles if r["label"] == "Disciplined Anchor" and r["rounds_evaluated"] > 0]
        if disciplined:
            d = max(disciplined, key=lambda r: int(r["rounds_evaluated"] or 0))
            lines.append(
                f"- Anchor contrast: **{d['player_name']}** stays home — {d['rounds_evaluated']} evaluated rotations, avg **{float(d['avg_speed_px_s']):.0f} px/s**, zero early leaves."
            )
        if events:
            ev = events[0]
            delay_txt = f"after {float(ev['delay_s']):.1f}s" if ev["delay_s"] is not None else "immediately"
            lines.append(
                f"- Trigger chain: in Round {ev['round_no']}, {ev['trigger_callout']} utility/contact at **{float(ev['trigger_t']):.1f}s** pulled **{ev['player_name']}** off the {ev['anchor_site']}-Site anchor {delay_txt} — **{float(ev['displacement_px']):.0f}px** covered in 6s at **{float(ev['avg_speed_px_s']):.0f} px/s**."
            )
            lines.append(
                f"**Coaching action:** when you hit {ev['hit_site']}-Site, their {ev['anchor_site']}-Site anchor vacates early. Hold a late lurk or split toward {ev['anchor_site']} after the first utility to punish the over-rotation."
            )
        citations = [
            _cite(
                e["round_no"],
                f"{e['player_name']} ({e['anchor_site']} anchor) moved {float(e['displacement_px']):.0f}px at {float(e['avg_speed_px_s']):.0f} px/s after {e['hit_site']}-Site {e['trigger_kind']} at {float(e['trigger_t']):.1f}s",
                t=float(e["trigger_t"]),
                kind="rotation",
            )
            for e in events[:5]
        ]
        follow = [
            "Which site do they execute most often?",
            "How do we punish their early rotator?",
            "What do their sniper angles look like?",
        ]
        return {
            "intent": "rotation",
            "answer": "\n".join(lines),
            "citations": citations,
            "follow_ups": follow,
            "evidence_count": len(profiles) + len(events),
            "facts": {"profiles": profiles, "over_rotations": events[:10], "threshold_px_s": p.rotation.threshold_px_s, "window_s": p.rotation.window_s},
        }

    # -- 4. Counter-strat ---------------------------------------------------

    def _counter(self, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        p = self.payload
        target = p.match.opponent_team_id
        clause, params = _clause(round_ids)
        seqs = self.wh.rows(
            f"""
            SELECT round_no, site, name, start_t, end_t, callout, centroid_x, centroid_y, plant_linked
            FROM sequences
            WHERE side = 'attack' AND team_id = ? AND phase = 'execute' {clause}
            ORDER BY round_no, start_t
            """,
            [target, *params],
        )
        if not seqs:
            return self._utility(question, round_ids)
        # Pick the most repeated execute pattern, then its most common site.
        counts: dict[str, int] = defaultdict(int)
        for s in seqs:
            counts[s["name"]] += 1
        top_name = max(counts, key=counts.get)
        top_instances = [s for s in seqs if s["name"] == top_name]
        top_seq = top_instances[0]
        avg_start = sum(float(s["start_t"]) for s in top_instances) / len(top_instances)
        site = top_seq["site"] or "A"
        center = site_center(p.map.id, site)
        # Suggested layer: smoke on the choke (about a third of the way along
        # the execute path) and a counter-flash deeper toward the site.
        model_seq = next(
            (s for s in p.sequences if s.round == top_seq["round_no"] and s.name == top_name and s.side == "attack"),
            None,
        )
        path_pts = [(pt.x, pt.y) for pt in model_seq.path] if model_seq and model_seq.path else [(top_seq["centroid_x"], top_seq["centroid_y"]), (center.x, center.y)]
        # Prefer the real choke (lane flash) for the smoke and the site-pop flash
        # for the counter-flash; fall back to path fractions when unavailable.
        lane_flash = None
        site_flash = None
        if model_seq:
            for cast in model_seq.casts:
                if cast.utility_type != "flash":
                    continue
                if "site" in cast.callout.lower():
                    site_flash = site_flash or cast
                else:
                    lane_flash = lane_flash or cast
        smoke_pt = (lane_flash.x, lane_flash.y) if lane_flash else _point_along_path(path_pts, 0.34)
        flash_pt = (site_flash.x, site_flash.y) if site_flash else _point_along_path(path_pts, 0.74)
        entry_x, entry_y = round(smoke_pt[0], 1), round(smoke_pt[1], 1)
        flash_x, flash_y = round(flash_pt[0], 1), round(flash_pt[1], 1)
        utilities = [
            CounterUtility(id="suggested-smoke", type="smoke", x=entry_x, y=entry_y, radius=125.0, label="Suggested Smoke"),
            CounterUtility(id="suggested-flash", type="flash", x=flash_x, y=flash_y, radius=105.0, label="Suggested Counter-Flash"),
        ]
        result = evaluate_counter_strat(
            p,
            CounterStratRequest(
                match_id=p.match.id,
                utilities=utilities,
                round_ids=[s["round_no"] for s in seqs],
                target_team_id=target,
            ),
        )
        smoke_callout = lane_flash.callout if lane_flash is not None else nearest_callout(p.map.id, entry_x, entry_y, site=site).name
        site_name = site_flash.callout if site_flash is not None else nearest_callout(p.map.id, flash_x, flash_y, site=site).name
        top_rounds = sorted({s["round_no"] for s in seqs if s["name"] == top_name})
        lines = [f"**Simulated counter-strat — {_team_name(p, target)} attack**"]
        lines.append(
            f"- Most repeated pattern: **{top_name}** ({len(top_rounds)}x, Rounds {', '.join(str(r) for r in top_rounds[:6])})."
        )
        lines.append(
            f"- Suggested layer: **Defensive Smoke at {smoke_callout}** (r={utilities[0].radius:.0f}) + **Counter-Flash at {site_name}** (r={utilities[1].radius:.0f}), timed for the average **{avg_start:.0f}s** window."
        )
        lines.append(
            f"- Projected disruption: **{result.score:.0f}% (Grade {result.grade})** — execute disruption **{result.breakdown['execute_disruption']:.0f}%**, sightline denial **{result.breakdown['sightline_denial']:.0f}%**, round coverage **{result.breakdown['round_coverage']:.0f}%** across {len(result.evaluated_rounds)} target rounds."
        )
        if result.affected_sequences:
            hit = result.affected_sequences[0]
            lines.append(
                f"- Hardest hit sequence: **{hit.name}** (Round {hit.round}) — {round(hit.path_coverage * 100)}% of its execute path is covered."
            )
        if result.blocked_sightlines:
            b = result.blocked_sightlines[0]
            lines.append(
                f"- Sightline bonus: {b.killer_name}'s {b.weapon} angle over {b.victim_name} (Round {b.round}) is {round(b.blocked_fraction * 100)}% denied."
            )
        if result.recommendations:
            lines.append(f"**Coaching action:** {result.recommendations[0]}")
        citations = [
            _cite(
                s["round_no"],
                f"{s['name']} starts at {float(s['start_t']):.1f}s on {s['site']}-Site",
                t=float(s["start_t"]),
                kind="counter",
            )
            for s in seqs
            if s["name"] == top_name
        ][:4]
        for hit in result.blocked_sightlines[:2]:
            citations.append(_cite(hit.round, f"{hit.killer_name} ({hit.weapon}) sightline {round(hit.blocked_fraction * 100)}% denied", t=hit.t, kind="sightline"))
        follow = [
            "Open the Counter-Strat tool to place utility yourself",
            "What other execute patterns remain uncovered?",
            "How fast do their defenders rotate?",
        ]
        return {
            "intent": "counter",
            "answer": "\n".join(lines),
            "citations": citations,
            "follow_ups": follow,
            "evidence_count": len(seqs) + len(result.affected_sequences) + len(result.blocked_sightlines),
            "facts": {
                "top_sequence": top_name,
                "top_rounds": top_rounds,
                "suggested_utilities": [u.model_dump() for u in utilities],
                "score": result.score,
                "grade": result.grade,
                "breakdown": result.breakdown,
                "affected_sequences": [h.model_dump() for h in result.affected_sequences[:5]],
                "blocked_sightlines": [h.model_dump() for h in result.blocked_sightlines[:5]],
                "recommendations": result.recommendations[:3],
            },
        }

    # -- 5. Economy ---------------------------------------------------------

    def _economy(self, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        p = self.payload
        clause, params = _clause(round_ids)
        tiers = self.wh.rows(
            f"""
            SELECT buy_tier_c9, c9_side, rounds_played, wins, win_rate_pct, avg_buy_diff
            FROM v_buy_tier_performance
            ORDER BY c9_side, rounds_played DESC
            """
        )
        rounds = self.wh.rows(
            f"""
            SELECT round_no, c9_side, buy_tier_c9, buy_tier_opp, buy_diff_c9, loadout_c9, loadout_opp, c9_won, site, round_type, end_reason
            FROM v_round_economy WHERE 1 = 1 {clause}
            ORDER BY round_no
            """,
            params,
        )
        if not rounds:
            return self._overview(question, round_ids)
        focus_name = _team_name(p, p.match.focus_team_id)
        opp_name = _team_name(p, p.match.opponent_team_id)
        pistols = [r for r in rounds if r["buy_tier_c9"] == "Pistol" and r["buy_tier_opp"] == "Pistol"]
        full_buy = [r for r in tiers if r["buy_tier_c9"] == "Full Buy"]
        eco_rounds = [r for r in rounds if r["buy_tier_c9"] in ("Eco", "Force") and r["buy_tier_opp"] == "Full Buy"]
        upsets_won = [r for r in eco_rounds if r["c9_won"]]
        upsets_lost = [r for r in rounds if r["buy_tier_c9"] == "Full Buy" and r["buy_tier_opp"] in ("Eco", "Force") and not r["c9_won"]]
        pistol_wins = sum(1 for r in pistols if r["c9_won"])

        lines = [f"**Economy read — {focus_name} vs {opp_name}**"]
        lines.append(
            f"- Pistol rounds: **{focus_name} {pistol_wins}-{len(pistols) - pistol_wins}** (Rounds {', '.join(str(r['round_no']) for r in pistols)})."
        )
        for t in sorted(full_buy, key=lambda x: -float(x["win_rate_pct"] or 0)):
            lines.append(
                f"- {focus_name} on **Full Buy ({t['c9_side']})**: {t['wins']}/{t['rounds_played']} rounds won — **{_fmt_pct(t['win_rate_pct'])}** win rate, avg buy differential {float(t['avg_buy_diff'] or 0):+.0f}."
            )
        if upsets_won:
            ur = upsets_won[0]
            lines.append(
                f"- Upset leverage: {focus_name} stole **Round {ur['round_no']}** on **{ur['buy_tier_c9']}** against a {ur['buy_tier_opp']} ({float(ur['buy_diff_c9']):+.0f} loadout diff) on {ur['site']}-Site."
            )
        if upsets_lost:
            lr = upsets_lost[0]
            lines.append(
                f"- Leak to fix: {focus_name} dropped **Round {lr['round_no']}** on Full Buy vs {lr['buy_tier_opp']} ({float(lr['buy_diff_c9']):+.0f} loadout diff) — tighten the {lr['site']}-Site default."
            )
        best_tier = max(full_buy, key=lambda x: float(x["win_rate_pct"] or 0)) if full_buy else None
        if best_tier:
            lines.append(
                f"**Coaching action:** protect the {best_tier['c9_side']} Full-Buy structure (best tier win rate) and avoid forcing on the {best_tier['c9_side']} eco rounds; convert pistol momentum into map control instead of low-percentage entries."
            )
        citations = [_cite(r["round_no"], f"{focus_name} {r['buy_tier_c9']} vs {r['buy_tier_opp']} — {'win' if r['c9_won'] else 'loss'} on {r['site']}-Site", kind="economy") for r in pistols]
        citations += [_cite(r["round_no"], f"Upset: {focus_name} {r['buy_tier_c9']} beat {r['buy_tier_opp']} ({float(r['buy_diff_c9']):+.0f} diff)", kind="economy") for r in upsets_won[:2]]
        citations += [_cite(r["round_no"], f"Leak: {focus_name} Full Buy lost to {r['buy_tier_opp']} ({float(r['buy_diff_c9']):+.0f} diff)", kind="economy") for r in upsets_lost[:2]]
        follow = [
            "How does our pistol-round conversion look by site?",
            "Which execute pattern should we anti-strat on their eco?",
            "Give me the full match brief",
        ]
        return {
            "intent": "economy",
            "answer": "\n".join(lines),
            "citations": citations,
            "follow_ups": follow,
            "evidence_count": len(rounds) + len(tiers),
            "facts": {"tier_performance": tiers, "pistol_rounds": pistols, "upsets_won": upsets_won, "upsets_lost": upsets_lost, "rounds": rounds},
        }

    # -- 6. Plant / post-plant ---------------------------------------------

    def _plant(self, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        p = self.payload
        clause, params = _clause(round_ids)
        rounds = self.wh.rows(
            f"""
            SELECT round_no, c9_side, c9_won, site, planted, plant_time, round_end_time, end_reason, round_type, attack_won
            FROM v_round_economy WHERE planted = TRUE {clause}
            ORDER BY round_no
            """,
            params,
        )
        retakes = self.wh.rows(
            f"""
            SELECT round_no, team_id, site, name, start_t, end_t, callout
            FROM sequences WHERE side = 'defense' AND phase = 'retake' {clause}
            ORDER BY round_no
            """,
            params,
        )
        if not rounds:
            return self._overview(question, round_ids)
        all_rounds = self.wh.rows(f"SELECT COUNT(*) AS n FROM v_round_economy WHERE 1 = 1 {clause}", params)
        total_rounds = int(all_rounds[0]["n"]) if all_rounds else len(p.rounds)
        avg_plant = sum(float(r["plant_time"] or 0) for r in rounds) / len(rounds)
        by_site: dict[str, int] = defaultdict(int)
        outcomes: dict[str, int] = defaultdict(int)
        for r in rounds:
            by_site[str(r["site"])] += 1
            outcomes[str(r["end_reason"])] += 1
        c9_def_plants = [r for r in rounds if r["c9_side"] == "defense"]
        c9_def_wins = sum(1 for r in c9_def_plants if r["c9_won"])
        c9_atk_plants = [r for r in rounds if r["c9_side"] == "attack"]
        c9_atk_wins = sum(1 for r in c9_atk_plants if r["c9_won"])
        site_txt = " / ".join(f"{k}-Site {v}" for k, v in sorted(by_site.items()))
        lines = [f"**Plant & post-plant picture — {len(rounds)}/{total_rounds} rounds planted ({round(len(rounds) / max(1, total_rounds) * 100)}%)**"]
        lines.append(f"- Average plant time: **{avg_plant:.1f}s**; site distribution: **{site_txt}**; outcomes: **{outcomes.get('spike', 0)} detonations, {outcomes.get('defuse', 0)} defuses, {outcomes.get('elimination', 0)} post-plant eliminations**.")
        lines.append(
            f"- When Cloud9 attacks and plants: **{c9_atk_wins}/{len(c9_atk_plants)}** converted. When Cloud9 defends a plant: **{c9_def_wins}/{len(c9_def_plants)}** retaken."
        )
        if retakes:
            rt = retakes[0]
            avg_retake = sum(float(r["start_t"]) for r in retakes) / len(retakes)
            lines.append(
                f"- Retake utility: defenders launch a 2-cast retake sequence around **{avg_retake:.1f}s** after round start (first in Round {rt['round_no']}: \"{rt['name']}\")."
            )
            lines.append(
                f"**Coaching action:** after plant, delay their retake smoke by 2-3s with an incendiary on the {rt['callout']} choke, or reposition the spike carrier to the {rt['site']}-Site crossfire before their flash pops."
            )
        else:
            lines.append("**Coaching action:** no clustered defender retake utility was detected — pressure the plant immediately before defenders can set up.")
        citations = [
            _cite(r["round_no"], f"{r['site']}-Site plant at {float(r['plant_time']):.1f}s — {r['end_reason']} ({'Cloud9 win' if r['c9_won'] else 'Cloud9 loss'})", t=float(r["plant_time"]), kind="plant")
            for r in rounds[:5]
        ]
        for rt in retakes[:2]:
            citations.append(_cite(rt["round_no"], f"Retake utility: {rt['name']} at {float(rt['start_t']):.1f}s", t=float(rt["start_t"]), kind="retake"))
        follow = [
            "How do we counter their retake smoke + flash?",
            "What is their execute timing on A-Site?",
            "How do their anchors rotate after a plant?",
        ]
        return {
            "intent": "plant",
            "answer": "\n".join(lines),
            "citations": citations,
            "follow_ups": follow,
            "evidence_count": len(rounds) + len(retakes),
            "facts": {"planted_rounds": rounds, "retake_sequences": retakes, "avg_plant_time": round(avg_plant, 1), "outcomes": dict(outcomes)},
        }

    # -- 7. Players ---------------------------------------------------------

    def _player(self, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        p = self.payload
        stats = sorted(p.summary.player_stats, key=lambda s: -s.rating)
        if not stats:
            return self._overview(question, round_ids)
        focus = p.match.focus_team_id
        top_focus = [s for s in stats if s.team_id == focus][:3]
        top_opp = [s for s in stats if s.team_id != focus][:3]
        lines = ["**Player impact leaderboard**"]
        for label, group in ((_team_name(p, focus), top_focus), (_team_name(p, p.match.opponent_team_id), top_opp)):
            lines.append(f"*{label}*")
            for s in group:
                lines.append(
                    f"- **{s.name}** ({s.role} · {s.agent}) — **{s.rating:.2f}** rating, {s.kills}/{s.deaths} K/D, {s.first_kills} opening kills, {s.sniper_kills} sniper kills, {s.kast_pct:.0f}% KAST."
                )
        star = stats[0]
        star_fd = self.wh.rows(
            "SELECT round_no, t, victim_name, weapon, callout FROM v_first_duels WHERE killer_id = ? ORDER BY round_no",
            [star.player_id],
        )
        sniper_lead = max(stats, key=lambda s: s.sniper_kills)
        lines.append(
            f"**Coaching action:** game-plan around **{star.name}** first — {star.first_kills} opening kills and a {star.rating:.2f} rating. If {sniper_lead.name} ({sniper_lead.sniper_kills} sniper kills) is the long-range threat, deny their primary angle with a smoke before taking the duel."
        )
        citations = [
            _cite(r["round_no"], f"{star.name} opening kill over {r['victim_name']} with {r['weapon']} at {r['callout']}", t=float(r["t"]), kind="player")
            for r in star_fd[:4]
        ]
        if not citations:
            citations = [_cite(p.rounds[0].round, f"{star.name}: {star.kills} kills, {star.rating:.2f} rating", kind="player")]
        follow = [
            f"How does {star.name} get their opening kills?",
            "Who is the biggest sniper threat?",
            "Give me the full match brief",
        ]
        return {
            "intent": "player",
            "answer": "\n".join(lines),
            "citations": citations,
            "follow_ups": follow,
            "evidence_count": len(stats),
            "facts": {"leaderboard": [s.model_dump() for s in stats], "star_first_duels": star_fd[:6]},
        }

    # -- 8. Site tendencies -------------------------------------------------

    def _site(self, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        p = self.payload
        clause, params = _clause(round_ids)
        sites = self.wh.rows(
            """
            SELECT site, rounds_played, planted_rounds, avg_plant_time, plant_rate_pct, attack_wins, attack_win_rate_pct
            FROM v_site_pressure ORDER BY site
            """
        )
        c9_by_site = self.wh.rows(
            f"""
            SELECT site,
                   SUM(CASE WHEN c9_side = 'attack' THEN 1 ELSE 0 END) AS atk_rounds,
                   SUM(CASE WHEN c9_side = 'attack' AND c9_won THEN 1 ELSE 0 END) AS atk_wins,
                   SUM(CASE WHEN c9_side = 'defense' THEN 1 ELSE 0 END) AS def_rounds,
                   SUM(CASE WHEN c9_side = 'defense' AND c9_won THEN 1 ELSE 0 END) AS def_wins
            FROM v_round_economy WHERE site IS NOT NULL {clause}
            GROUP BY site ORDER BY site
            """,
            params,
        )
        exec_by_site = self.wh.rows(
            f"""
            SELECT site, COUNT(*) AS executes, ROUND(AVG(start_t), 1) AS avg_start
            FROM sequences WHERE side = 'attack' AND phase = 'execute' AND site IS NOT NULL {clause}
            GROUP BY site ORDER BY site
            """,
            params,
        )
        if not sites:
            return self._overview(question, round_ids)
        lines = ["**Site pressure & preference**"]
        for s in sites:
            c9 = next((c for c in c9_by_site if c["site"] == s["site"]), None)
            ex = next((e for e in exec_by_site if e["site"] == s["site"]), None)
            extra = ""
            if c9:
                extra = f" Cloud9 attacking {c9['site']}: **{c9['atk_wins']}/{c9['atk_rounds']}**; defending: **{c9['def_wins']}/{c9['def_rounds']}**."
            if ex:
                extra += f" {ex['executes']} tracked execute(s), avg utility start {float(ex['avg_start']):.0f}s."
            lines.append(
                f"- **{s['site']}-Site** — {s['rounds_played']} rounds, plant rate **{_fmt_pct(s['plant_rate_pct'])}**, attack win rate **{_fmt_pct(s['attack_win_rate_pct'])}**, avg plant {float(s['avg_plant_time'] or 0):.1f}s.{extra}"
            )
        strongest = max(sites, key=lambda s: float(s["attack_win_rate_pct"] or 0))
        most_played = max(sites, key=lambda s: int(s["rounds_played"] or 0))
        lines.append(
            f"**Coaching action:** {most_played['site']}-Site is the volume site; {strongest['site']}-Site is the highest-conversion attack site ({_fmt_pct(strongest['attack_win_rate_pct'])}). Skew your pre-round utility and recon toward {most_played['site']}-Site first, then keep a retake layer for {strongest['site']}-Site."
        )
        citations = []
        for s in sites:
            rlist = self.wh.rows(
                f"SELECT round_no, site, planted, plant_time FROM v_round_economy WHERE site = ? {clause} AND planted = TRUE ORDER BY round_no LIMIT 2",
                [s["site"], *params],
            )
            for r in rlist:
                citations.append(_cite(r["round_no"], f"{r['site']}-Site plant at {float(r['plant_time'] or 0):.1f}s", t=float(r["plant_time"] or 0), kind="site"))
        follow = [
            "Build a counter-strat for their A-Site execute",
            "What are their retake tendencies after a plant?",
            "How does our economy look by site?",
        ]
        return {
            "intent": "site",
            "answer": "\n".join(lines),
            "citations": citations,
            "follow_ups": follow,
            "evidence_count": len(sites) + len(c9_by_site) + len(exec_by_site),
            "facts": {"site_pressure": sites, "c9_by_site": c9_by_site, "executes_by_site": exec_by_site},
        }

    # -- 9. Overview / brief ------------------------------------------------

    def _overview(self, question: str, round_ids: list[int] | None) -> dict[str, Any]:
        p = self.payload
        s = p.summary
        focus_name = _team_name(p, p.match.focus_team_id)
        opp_name = _team_name(p, p.match.opponent_team_id)
        top_exec = self.wh.rows(
            """
            SELECT name, site, COUNT(*) AS times, STRING_AGG(CAST(round_no AS VARCHAR), ',' ORDER BY round_no) AS rounds, ROUND(AVG(start_t), 1) AS avg_start
            FROM sequences WHERE side = 'attack' AND team_id = ? AND phase = 'execute'
            GROUP BY name, site ORDER BY times DESC LIMIT 1
            """,
            [p.match.opponent_team_id],
        )
        top_rot = self.wh.rows(
            "SELECT player_id, player_name, team_id, over_rotation_count, rounds_evaluated, over_rotation_rate_pct, avg_speed_px_s FROM v_rotation_profiles WHERE over_rotation_count > 0 AND team_id = ? ORDER BY over_rotation_rate_pct DESC, over_rotation_count DESC LIMIT 1",
            [p.match.opponent_team_id],
        )
        c9_rot = self.wh.rows(
            "SELECT player_id, player_name, team_id, over_rotation_count, rounds_evaluated, over_rotation_rate_pct, avg_speed_px_s FROM v_rotation_profiles WHERE over_rotation_count > 0 AND team_id = ? ORDER BY over_rotation_rate_pct DESC, over_rotation_count DESC LIMIT 1",
            [p.match.focus_team_id],
        )
        top_sniper = self.wh.rows(
            "SELECT killer_name, killer_team_id, COUNT(*) AS kills FROM v_sniper_kills GROUP BY killer_name, killer_team_id ORDER BY kills DESC LIMIT 1"
        )
        fd_split = self.wh.rows(
            "SELECT killer_team_id, COUNT(*) AS n FROM v_first_duels GROUP BY killer_team_id"
        )
        fd_map = {r["killer_team_id"]: int(r["n"]) for r in fd_split}

        lines = [f"**Match brief — {focus_name} {s.c9_score}–{s.opp_score} {opp_name} on {p.map.name}**"]
        lines.append(
            f"- **{p.match.tournament}** · {p.match.stage} · {p.match.date}. {focus_name} attacked at **{_fmt_pct(s.c9_attack_win_rate * 100)}** and defended at **{_fmt_pct(s.c9_defense_win_rate * 100)}**; plant rate **{_fmt_pct(s.plant_rate * 100)}** with avg plant **{s.avg_plant_time or 0:.1f}s**."
        )
        lines.append(
            f"- Opening duels: **{focus_name} {fd_map.get(p.match.focus_team_id, 0)} – {fd_map.get(p.match.opponent_team_id, 0)} {opp_name}**. {s.total_kills} kills total; traded-kill rate **{_fmt_pct(s.traded_kill_rate * 100)}**; **{s.attack_execute_sequences}** attacker execute sequences clustered from {s.total_utility_casts} utility casts."
        )
        if top_exec:
            e = top_exec[0]
            rounds = _rounds_from_agg(e["rounds"])
            lines.append(
                f"- Signature opponent execute: **{e['name']}** ({e['times']}x on {e['site']}-Site; Rounds {', '.join(str(r) for r in rounds[:5])}), utility window opens at **{float(e['avg_start']):.0f}s**."
            )
        if top_sniper:
            sn = top_sniper[0]
            lines.append(
                f"- Sniper threat: **{sn['killer_name']} ({_team_short(p, sn['killer_team_id'])})** with **{sn['kills']} long-range kills**."
            )
        if top_rot:
            tr = top_rot[0]
            lines.append(
                f"- Opponent rotation leak: **{tr['player_name']} ({_team_short(p, tr['team_id'])})** over-rotates **{tr['over_rotation_count']}x** in {tr['rounds_evaluated']} evaluated rounds at **{float(tr['avg_speed_px_s']):.0f} px/s**."
            )
        if c9_rot:
            cr = c9_rot[0]
            lines.append(
                f"- Self-scout warning: **{cr['player_name']} ({_team_short(p, cr['team_id'])})** is flagged **{cr['over_rotation_count']}x** in {cr['rounds_evaluated']} evaluated rounds at **{float(cr['avg_speed_px_s']):.0f} px/s** — tighten the trigger rule."
            )
        lines.append(
            "**Coaching priority:** layer pre-placed utility on the signature execute timing, deny the sniper's first-duel angle, and punish the early rotator with a late split. Use the Counter-Strat tab to test exact placements."
        )
        citations: list[Citation] = []
        if top_exec:
            rounds = _rounds_from_agg(top_exec[0]["rounds"])
            for r in rounds[:2]:
                citations.append(_cite(r, f"{top_exec[0]['name']} — {top_exec[0]['times']}x pattern", t=float(top_exec[0]["avg_start"]), kind="sequence"))
        for rnd in (p.rounds[0], p.rounds[-1]):
            citations.append(_cite(rnd.round, f"Round {rnd.round}: {'Cloud9 win' if rnd.c9_won else 'Cloud9 loss'} on {rnd.site or '—'}-Site ({rnd.end_reason})", t=rnd.round_end_time))
        if top_rot:
            ev = self.wh.rows(
                "SELECT round_no, trigger_t FROM v_rotation_events WHERE player_id = ? AND over_rotated = TRUE ORDER BY round_no LIMIT 1",
                [top_rot[0]["player_id"]],
            )
            if ev:
                citations.append(_cite(ev[0]["round_no"], f"{top_rot[0]['player_name']} early rotation at {float(ev[0]['trigger_t']):.1f}s trigger", t=float(ev[0]["trigger_t"]), kind="rotation"))
        follow = [
            "What are their A-Site execute tendencies?",
            "Who wins the opening duels and where?",
            "How fast do their defenders rotate?",
            "Build a counter-strat for their main execute",
        ]
        return {
            "intent": "overview",
            "answer": "\n".join(lines),
            "citations": citations,
            "follow_ups": follow,
            "evidence_count": s.total_kills + s.total_utility_casts + len(p.sequences),
            "facts": {
                "score": f"{s.c9_score}-{s.opp_score}",
                "c9_attack_win_rate": s.c9_attack_win_rate,
                "c9_defense_win_rate": s.c9_defense_win_rate,
                "plant_rate": s.plant_rate,
                "first_duel_split": fd_map,
                "top_execute": top_exec,
                "top_sniper": top_sniper,
                "top_rotation_leak": top_rot,
            },
        }

    # -- LLM rewrite (optional) --------------------------------------------

    def _llm_rewrite(self, question: str, evidence: dict[str, Any]) -> str | None:
        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key:
            return None
        base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
        model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
        system = (
            "You are StratusGrid's grounded tactical analyst for a professional 5v5 hero-shooter coach. "
            "Use ONLY the EVIDENCE JSON supplied by the user. Never invent rounds, players, weapons or numbers. "
            "Cite every factual claim with [Round N] using only rounds present in the evidence. "
            "Return a compact markdown brief: a bold headline, 3-5 bullets, and one bold Coaching action. "
            "Maximum 210 words. If evidence is thin, say so."
        )
        user_payload = {
            "question": question,
            "intent": evidence.get("intent"),
            "facts": evidence.get("facts", {}),
            "citations": [c.model_dump() for c in evidence.get("citations", [])],
            "draft": evidence.get("answer", ""),
        }
        try:
            response = httpx.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": model,
                    "temperature": 0.2,
                    "max_tokens": 420,
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": json.dumps(user_payload, default=str)[:12000]},
                    ],
                },
                timeout=12.0,
            )
            response.raise_for_status()
            data = response.json()
            text = data["choices"][0]["message"]["content"].strip()
            return text or None
        except Exception:
            return None

    @staticmethod
    def _dedupe_citations(citations: list[Citation]) -> list[Citation]:
        seen: set[tuple[int, str]] = set()
        out: list[Citation] = []
        for c in sorted(citations, key=lambda c: (c.round, c.t or 0.0)):
            key = (c.round, c.detail)
            if key in seen:
                continue
            seen.add(key)
            out.append(c)
        return out
