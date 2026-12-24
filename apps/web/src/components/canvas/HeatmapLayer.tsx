"use client";

import { useMemo } from "react";
import { Circle, Group } from "react-konva";
import type { HeatmapMode, KillEvent, MatchPayload, Role, Trajectory } from "@/lib/types";
import { EMERALD, FOCUS_COLOR, hexToRgba, interpolateTrajectory, OPP_COLOR } from "@/lib/analytics";

interface Props {
  payload: MatchPayload;
  roundIds: number[];
  roles: Role[];
  mode: HeatmapMode;
}

interface WeightedPoint {
  x: number;
  y: number;
  w: number;
}

interface Hotspot {
  x: number;
  y: number;
  rel: number;
}

const CELL = 50;
const GRID = 20;

function gaussianKde(points: WeightedPoint[], sigmaCells: number, topN: number): Hotspot[] {
  if (!points.length) return [];
  const raw = new Float64Array(GRID * GRID);
  for (const p of points) {
    const i = Math.max(0, Math.min(GRID - 1, Math.floor(p.x / CELL)));
    const j = Math.max(0, Math.min(GRID - 1, Math.floor(p.y / CELL)));
    raw[j * GRID + i] += p.w;
  }
  const radius = Math.max(2, Math.ceil(sigmaCells * 2.4));
  const kernel: number[] = [];
  for (let d = -radius; d <= radius; d++) kernel.push(Math.exp(-(d * d) / (2 * sigmaCells * sigmaCells)));
  // Separable blur: rows then columns.
  const tmp = new Float64Array(GRID * GRID);
  const out = new Float64Array(GRID * GRID);
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      let sum = 0;
      for (let d = -radius; d <= radius; d++) {
        const ii = i + d;
        if (ii >= 0 && ii < GRID) sum += raw[j * GRID + ii] * kernel[d + radius];
      }
      tmp[j * GRID + i] = sum;
    }
  }
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      let sum = 0;
      for (let d = -radius; d <= radius; d++) {
        const jj = j + d;
        if (jj >= 0 && jj < GRID) sum += tmp[jj * GRID + i] * kernel[d + radius];
      }
      out[j * GRID + i] = sum;
    }
  }
  let max = 0;
  for (let k = 0; k < out.length; k++) if (out[k] > max) max = out[k];
  if (max <= 0) return [];
  const cells: { i: number; j: number; v: number }[] = [];
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) cells.push({ i, j, v: out[j * GRID + i] / max });
  cells.sort((a, b) => b.v - a.v);
  const picked: { i: number; j: number; v: number }[] = [];
  for (const c of cells) {
    if (picked.length >= topN) break;
    if (c.v < 0.16) break;
    if (picked.some((p) => Math.hypot(p.i - c.i, p.j - c.j) < 2.0)) continue;
    picked.push(c);
  }
  return picked.map((p) => ({ x: (p.i + 0.5) * CELL, y: (p.j + 0.5) * CELL, rel: p.v }));
}

function presencePoints(payload: MatchPayload, roundIds: number[], roles: Role[], teamId: string): WeightedPoint[] {
  const roleSet = new Set(roles);
  const playerIds = new Set(payload.match.players.filter((p) => p.team_id === teamId && roleSet.has(p.role)).map((p) => p.id));
  const pts: WeightedPoint[] = [];
  for (const rn of roundIds) {
    const traj = payload.trajectories[String(rn)];
    if (!traj) continue;
    for (const pid of playerIds) {
      const t: Trajectory | undefined = traj[pid];
      if (!t) continue;
      for (let s = 0; s < t.xs.length; s += 4) {
        pts.push({ x: t.xs[s], y: t.ys[s], w: 1 });
      }
    }
  }
  return pts;
}

export function HeatmapLayer({ payload, roundIds, roles, mode }: Props) {
  const data = useMemo(() => {
    const roundSet = new Set(roundIds);
    const roleSet = new Set(roles);
    const focusId = payload.match.focus_team_id;
    if (mode === "presence") {
      return {
        focus: gaussianKde(presencePoints(payload, roundIds, roles, focusId), 1.45, 10),
        opp: gaussianKde(presencePoints(payload, roundIds, roles, payload.match.opponent_team_id), 1.45, 10),
        traded: [] as KillEvent[],
        totalFocus: 0,
        totalOpp: 0,
      };
    }
    const kills = payload.kills.filter(
      (k) => roundSet.has(k.round) && (roleSet.has(k.killer_role) || roleSet.has(k.victim_role)),
    );
    const toPts = (list: KillEvent[]): WeightedPoint[] =>
      list.map((k) => ({ x: k.victim_x, y: k.victim_y, w: 1 + (k.first_duel ? 0.55 : 0) + (k.traded ? 0.25 : 0) }));
    const focusKills = kills.filter((k) => k.killer_team_id === focusId);
    const oppKills = kills.filter((k) => k.killer_team_id !== focusId);
    return {
      focus: gaussianKde(toPts(focusKills), 1.18, 9),
      opp: gaussianKde(toPts(oppKills), 1.18, 9),
      traded: kills.filter((k) => k.traded).slice(0, 18),
      totalFocus: focusKills.length,
      totalOpp: oppKills.length,
    };
  }, [payload, roundIds, roles, mode]);

  const baseAlpha = mode === "presence" ? 0.22 : 0.42;

  return (
    <Group listening={false}>
      {data.focus.map((h, i) => {
        const alpha = baseAlpha * (0.35 + 0.65 * h.rel);
        return (
          <Circle
            key={`f-${i}`}
            x={h.x}
            y={h.y}
            radius={CELL * (mode === "presence" ? 2.2 : 2.05)}
            fillRadialGradient={[0, hexToRgba(FOCUS_COLOR, alpha), 0.42, hexToRgba(FOCUS_COLOR, alpha * 0.5), 0.78, hexToRgba(FOCUS_COLOR, alpha * 0.14), 1, hexToRgba(FOCUS_COLOR, 0)]}
            globalCompositeOperation="screen"
          />
        );
      })}
      {data.opp.map((h, i) => {
        const alpha = baseAlpha * (0.35 + 0.65 * h.rel);
        return (
          <Circle
            key={`o-${i}`}
            x={h.x}
            y={h.y}
            radius={CELL * (mode === "presence" ? 2.2 : 2.05)}
            fillRadialGradient={[0, hexToRgba(OPP_COLOR, alpha), 0.42, hexToRgba(OPP_COLOR, alpha * 0.5), 0.78, hexToRgba(OPP_COLOR, alpha * 0.14), 1, hexToRgba(OPP_COLOR, 0)]}
            globalCompositeOperation="screen"
          />
        );
      })}
      {data.traded.map((k) => (
        <Circle
          key={`t-${k.id}`}
          x={k.victim_x}
          y={k.victim_y}
          radius={9}
          stroke={EMERALD}
          strokeWidth={1.6}
          opacity={0.6}
          dash={[3, 3]}
        />
      ))}
    </Group>
  );
}
