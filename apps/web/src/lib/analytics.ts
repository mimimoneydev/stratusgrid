import type {
  BuyTier,
  ExecuteSequence,
  FilterState,
  KillEvent,
  MatchPayload,
  OutcomeFilter,
  Role,
  RoundSummary,
  Side,
  Trajectory,
} from "./types";

export const FOCUS_COLOR = "#00AEEF";
export const OPP_COLOR = "#F43F5E";
export const EMERALD = "#10B981";
export const AMBER = "#F59E0B";
export const VIOLET = "#8B5CF6";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function fmtClock(t: number, decimals = 1): string {
  const safe = Math.max(0, t);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  const whole = Math.floor(s);
  const frac = Math.floor((s - whole) * 10);
  return `${m}:${whole.toString().padStart(2, "0")}${decimals > 0 ? `.${frac}` : ""}`;
}

export function fmtClockShort(t: number): string {
  return fmtClock(t, 0);
}

export function fmtMoney(n: number): string {
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
}

export function fmtDiff(n: number): string {
  if (n === 0) return "$0";
  return `${n > 0 ? "+" : "-"}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
}

export function fmtPct(n: number, digits = 0): string {
  return `${(n * 100).toFixed(digits)}%`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function teamColor(payload: MatchPayload, teamId: string | null | undefined): string {
  return teamId === payload.match.focus_team_id ? FOCUS_COLOR : OPP_COLOR;
}

export function teamShort(payload: MatchPayload, teamId: string | null | undefined): string {
  return payload.match.teams.find((t) => t.id === teamId)?.short_name ?? (teamId ? teamId.toUpperCase() : "—");
}

export function teamName(payload: MatchPayload, teamId: string | null | undefined): string {
  return payload.match.teams.find((t) => t.id === teamId)?.name ?? (teamId ?? "—");
}

export function opponentOf(payload: MatchPayload): { id: string; name: string; short: string } {
  const t = payload.match.teams.find((x) => x.id === payload.match.opponent_team_id);
  return { id: payload.match.opponent_team_id, name: t?.name ?? "Opponent", short: t?.short_name ?? "OPP" };
}

export function focusOf(payload: MatchPayload): { id: string; name: string; short: string } {
  const t = payload.match.teams.find((x) => x.id === payload.match.focus_team_id);
  return { id: payload.match.focus_team_id, name: t?.name ?? "Cloud9", short: t?.short_name ?? "C9" };
}

export function weaponShort(category: string): string {
  if (category === "Long-Range Sniper") return "SNIPER";
  if (category === "Heavy Rifle") return "RIFLE";
  if (category === "Tactical Sidearm") return "PISTOL";
  if (category === "SMG") return "SMG";
  return category.toUpperCase().slice(0, 7);
}

export function interpolateTrajectory(traj: Trajectory | undefined | null, t: number): { x: number; y: number } {
  if (!traj || !traj.xs.length || !traj.ys.length) return { x: 500, y: 500 };
  const last = Math.min(traj.xs.length, traj.ys.length) - 1;
  if (t <= 0) return { x: traj.xs[0], y: traj.ys[0] };
  if (t >= last) return { x: traj.xs[last], y: traj.ys[last] };
  const i = Math.floor(t);
  const j = Math.min(i + 1, last);
  const u = t - i;
  return { x: traj.xs[i] + (traj.xs[j] - traj.xs[i]) * u, y: traj.ys[i] + (traj.ys[j] - traj.ys[i]) * u };
}

export function roundMatchesOutcome(r: RoundSummary, outcome: OutcomeFilter): boolean {
  if (outcome === "c9_win") return r.c9_won;
  if (outcome === "opp_win") return !r.c9_won;
  if (outcome === "planted") return r.planted;
  return true;
}

export function filterRounds(rounds: RoundSummary[], filters: FilterState): RoundSummary[] {
  return rounds.filter(
    (r) =>
      r.c9_side === filters.perspective &&
      filters.buyTiers.includes(r.buy_tier_c9) &&
      roundMatchesOutcome(r, filters.outcome),
  );
}

/** Target rounds for the counter-strat evaluator: opponent attack rounds (C9 defending) under buy/outcome filters. */
export function counterScopeRounds(payload: MatchPayload, filters: FilterState): number[] {
  const target = payload.match.opponent_team_id;
  const primary = payload.rounds
    .filter(
      (r) =>
        r.attack_team_id === target &&
        filters.buyTiers.includes(r.buy_tier_c9) &&
        roundMatchesOutcome(r, filters.outcome),
    )
    .map((r) => r.round);
  if (primary.length) return primary;
  return payload.rounds.filter((r) => r.attack_team_id === target).map((r) => r.round);
}

export function defaultRoundFor(payload: MatchPayload): RoundSummary {
  const withExecute = payload.rounds.filter(
    (r) =>
      r.c9_side === "attack" &&
      payload.sequences.some((s) => s.round === r.round && s.side === "attack" && s.phase === "execute" && s.size >= 5),
  );
  const preferred = withExecute.find((r) => r.round === 4) ?? withExecute[0] ?? payload.rounds.find((r) => r.c9_side === "attack") ?? payload.rounds[0];
  return preferred;
}

export function defaultSequenceFor(payload: MatchPayload, roundNo: number): string | null {
  const seqs = payload.sequences.filter((s) => s.round === roundNo);
  const preferred = seqs.find((s) => s.side === "attack" && s.phase === "execute") ?? seqs.find((s) => s.side === "attack") ?? seqs[0];
  return preferred?.id ?? null;
}

export function filterKillsByRoles(kills: KillEvent[], roles: Role[]): KillEvent[] {
  if (roles.length === 0) return [];
  const set = new Set(roles);
  return kills.filter((k) => set.has(k.killer_role) || set.has(k.victim_role));
}

export function filterSequencesByRoles(sequences: ExecuteSequence[], roles: Role[]): ExecuteSequence[] {
  if (roles.length === 0) return [];
  const set = new Set(roles);
  return sequences.filter((s) => s.casts.some((c) => set.has(c.role)));
}

export function sideLabel(side: Side): string {
  return side === "attack" ? "Attack" : "Defense";
}

export function roundTypeLabel(t: string): string {
  return t
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function endReasonLabel(reason: string): string {
  if (reason === "spike") return "Spike detonated";
  if (reason === "defuse") return "Spike defused";
  if (reason === "time") return "Time expired";
  return "Elimination";
}

export interface FeedItem {
  id: string;
  t: number;
  kind: "kill" | "utility" | "plant" | "round_end";
  title: string;
  detail: string;
  color: string;
  teamId?: string | null;
  order: number;
}

export function buildRoundFeed(payload: MatchPayload, round: RoundSummary): FeedItem[] {
  const items: FeedItem[] = [];
  for (const k of payload.kills.filter((x) => x.round === round.round)) {
    items.push({
      id: k.id,
      t: k.t,
      kind: "kill",
      title: `${k.killer_name} → ${k.victim_name}`,
      detail: `${k.weapon} · ${Math.round(k.distance)}px · ${k.callout}${k.first_duel ? " · FIRST BLOOD" : ""}${k.traded ? " · TRADED" : ""}`,
      color: k.traded ? EMERALD : teamColor(payload, k.killer_team_id),
      teamId: k.killer_team_id,
      order: 2,
    });
  }
  for (const s of payload.sequences.filter((x) => x.round === round.round)) {
    const isAtk = s.side === "attack";
    const label =
      s.phase === "execute" ? "Execute utility" : s.phase === "fake" ? "Fake utility" : s.phase === "retake" ? "Retake utility" : "Setup utility";
    items.push({
      id: s.id,
      t: s.start_t,
      kind: "utility",
      title: `${label} · ${s.size} casts`,
      detail: s.name,
      color: isAtk ? AMBER : "#38BDF8",
      teamId: s.team_id,
      order: 1,
    });
  }
  for (const p of payload.plants.filter((x) => x.round === round.round)) {
    items.push({
      id: `plant-${p.round}`,
      t: p.t,
      kind: "plant",
      title: `${p.player_name} plants the spike`,
      detail: `${p.site}-Site · ${p.callout}`,
      color: AMBER,
      teamId: p.team_id,
      order: 3,
    });
  }
  items.push({
    id: `end-${round.round}`,
    t: round.round_end_time,
    kind: "round_end",
    title: `Round over — ${round.c9_won ? focusOf(payload).name : opponentOf(payload).name} win`,
    detail: `${endReasonLabel(round.end_reason)} · MVP ${round.mvp_name}${round.clutch ? " · CLUTCH" : ""}`,
    color: round.c9_won ? FOCUS_COLOR : OPP_COLOR,
    teamId: round.winner_team_id,
    order: 4,
  });
  return items.sort((a, b) => a.t - b.t || a.order - b.order);
}

export interface PatternGroup {
  name: string;
  site: string;
  phase: string;
  times: number;
  rounds: number[];
  avgStart: number;
  avgCasts: number;
  plantLinked: boolean;
}

export function groupSequences(sequences: ExecuteSequence[], side: "attack" | "defense" = "attack"): PatternGroup[] {
  const map = new Map<string, { name: string; site: string; phase: string; rounds: number[]; starts: number[]; sizes: number[]; plant: boolean }>();
  for (const s of sequences) {
    if (s.side !== side) continue;
    if (side === "attack" && s.phase === "fake") continue;
    const key = `${s.name}|${s.site ?? ""}|${s.phase}`;
    const cur =
      map.get(key) ??
      { name: s.name, site: s.site ?? "—", phase: s.phase, rounds: [], starts: [], sizes: [], plant: false };
    cur.rounds.push(s.round);
    cur.starts.push(s.start_t);
    cur.sizes.push(s.size);
    cur.plant = cur.plant || s.plant_linked;
    map.set(key, cur);
  }
  return Array.from(map.values())
    .map((g) => ({
      name: g.name,
      site: g.site,
      phase: g.phase,
      times: g.rounds.length,
      rounds: [...g.rounds].sort((a, b) => a - b),
      avgStart: g.starts.reduce((a, b) => a + b, 0) / g.starts.length,
      avgCasts: g.sizes.reduce((a, b) => a + b, 0) / g.sizes.length,
      plantLinked: g.plant,
    }))
    .sort((a, b) => b.times - a.times || a.avgStart - b.avgStart);
}

export function buyTierColor(tier: BuyTier | string): string {
  switch (tier) {
    case "Pistol":
      return "#94A3B8";
    case "Eco":
      return "#64748B";
    case "Force":
      return "#F59E0B";
    case "Bonus":
      return "#A78BFA";
    case "Full Buy":
      return "#00AEEF";
    default:
      return "#94A3B8";
  }
}
