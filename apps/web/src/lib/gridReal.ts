import rawBundle from "./fallback/grid-scouting.json";
import type {
  GridAbilityRow,
  GridBundle,
  GridHolder,
  GridInsight,
  GridMapMeta,
  GridOperatorHeatRow,
  GridOperatorProfile,
  GridOverview,
  GridUtilityProfile,
  GridUtilityRow,
  GridZoneRow,
} from "./gridTypes";

export const GRID_BUNDLE = rawBundle as unknown as GridBundle;

export const CATEGORY_LABELS: Record<string, string> = {
  placeable: "Placeable utility",
  recon: "Recon",
  smoke: "Smokes",
  stall: "Reactive stall",
  flash: "Flashes",
};

export const CATEGORY_ORDER = ["placeable", "recon", "smoke", "stall", "flash"];
export const BUCKET_ORDER = ["0-20s", "20-40s", "40s+"];
export const SIDE_LABELS: Record<string, string> = { attacker: "Attack", defender: "Defense" };
export const TIMING_HINTS: Record<string, string> = { "0-20s": "8–12s", "20-40s": "22–28s", "40s+": "after 40s" };

export const CATEGORY_COLORS: Record<string, string> = {
  placeable: "#F59E0B",
  recon: "#A78BFA",
  smoke: "#38BDF8",
  stall: "#FB7185",
  flash: "#FDE047",
  operator: "#F43F5E",
};

export function pct(value: number | null | undefined, digits = 0): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function wilson(successes: number, trials: number, z = 1.96): [number, number] {
  if (trials <= 0) return [0, 0];
  const p = Math.max(0, Math.min(1, successes / trials));
  const denom = 1 + (z * z) / trials;
  const centre = (p + (z * z) / (2 * trials)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / trials + (z * z) / (4 * trials * trials))) / denom;
  return [Math.max(0, centre - margin), Math.min(1, centre + margin)];
}

export function mapLabel(mapId: string): string {
  return GRID_BUNDLE.mapMeta[mapId]?.label ?? mapId.replace(/^\w/, (c) => c.toUpperCase());
}

export function mapMeta(mapId: string): GridMapMeta | undefined {
  return GRID_BUNDLE.mapMeta[mapId];
}

export function zoneFor(mapId: string, bx: number, by: number): string {
  const callouts = GRID_BUNDLE.mapMeta[mapId]?.callouts ?? [];
  if (!callouts.length) return `cell ${bx},${by}`;
  const x = (bx + 0.5) / 12;
  const y = (by + 0.5) / 12;
  let best = callouts[0];
  let bestD = Infinity;
  for (const c of callouts) {
    const d = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best.name;
}

const DENOMS = new Map<string, number>();
for (const r of GRID_BUNDLE.teamSideRounds) DENOMS.set(`${r.team}|${r.map}|${r.side}`, r.rounds);

export function denominatorFor(team: string, mapId: string, side: string | null | undefined): number | null {
  if (!side) return null;
  return DENOMS.get(`${team}|${mapId}|${side}`) ?? null;
}

const ABILITY_LABELS = new Map<string, string>();
for (const r of GRID_BUNDLE.utility) if (r.ability && r.abilityLabel) ABILITY_LABELS.set(r.ability, r.abilityLabel);
const LABEL_TO_ABILITY = new Map<string, string>();
for (const r of GRID_BUNDLE.utility) if (r.ability && r.abilityLabel) LABEL_TO_ABILITY.set(r.abilityLabel, r.ability);
const AGENT_LOOKUP = new Map<string, string>();
for (const r of GRID_BUNDLE.utility) {
  if (r.topAgent && r.topAgent !== "unknown") AGENT_LOOKUP.set(`${r.team}|${r.map}|${r.ability}|${r.category}`, r.topAgent);
}

function enrichCurated(ins: GridInsight): GridInsight {
  const team = ins.team;
  const statement = ins.statement;
  const sideMatch = statement.match(/its (attacker|defender) rounds/) ?? statement.match(/of (attacker|defender) rounds/);
  const side = sideMatch ? sideMatch[1] : null;
  let ability: string | null = ins.ability ?? null;
  let player: string | null = ins.player ?? null;
  let category = ins.category;
  if (ins.title.includes("Sniper possession")) {
    ability = "operator";
    category = "operator";
    const m = ins.title.match(/Sniper possession · ([^·]+) ·/);
    player = m ? m[1].trim() : null;
  } else if (ins.title.includes("Sniper damage zone")) {
    ability = "operator";
    category = "operator";
  } else if (!ability) {
    const m = ins.title.match(/^(.+?) tendency ·/);
    ability = m ? LABEL_TO_ABILITY.get(m[1].trim()) ?? m[1].trim().toLowerCase().replace(/\s+/g, "-") : null;
  }
  const agent = ability ? AGENT_LOOKUP.get(`${team}|${ins.map}|${ability}|${category}`) ?? null : null;
  const ev = { ...ins.evidence };
  ev.rounds = ev.rounds ?? 0;
  ev.matches = ev.matches ?? 0;
  ev.denominator = ev.denominator ?? 0;
  ev.ci = ev.ci ?? [0, 0];
  const zone = ins.zone || (ins.heat?.[0] ? zoneFor(ins.map, ins.heat[0].bx, ins.heat[0].by) : "round start");
  const rawAgent = ins.agent && ins.agent !== "unknown" ? ins.agent : null;
  const abilityLabel = ability ? ABILITY_LABELS.get(ability) ?? ins.abilityLabel ?? ability.replace(/-/g, " ") : ins.abilityLabel ?? null;
  return {
    ...ins,
    scope: team.startsWith("Cloud9") ? "self" : "opponent",
    mapLabel: mapLabel(ins.map),
    side,
    ability,
    abilityLabel,
    category,
    player,
    agent: rawAgent ?? agent,
    zone,
    evidence: ev,
    heat: ins.heat ?? [],
    curated: true,
  };
}

const CURATED: GridInsight[] = GRID_BUNDLE.insights.map(enrichCurated);

export const GRID_OVERVIEW: GridOverview = (() => {
  const b = GRID_BUNDLE;
  const abilities = new Map<string, { id: string; label: string; category: string }>();
  for (const r of b.utility) {
    if (r.kind !== "cast") continue;
    if (!abilities.has(r.ability)) abilities.set(r.ability, { id: r.ability, label: r.abilityLabel, category: r.category });
  }
  const sortedAbilities = Array.from(abilities.values()).sort(
    (a, c) => (CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(c.category)) || a.label.localeCompare(c.label),
  );
  return {
    generatedAt: b.generatedAt,
    assembledAt: b.assembledAt,
    source: b.source,
    selection: b.selection,
    note: b.note,
    coverage: b.coverage,
    cloud9Coverage: b.cloud9Coverage,
    denominatorCoverage: b.denominatorCoverage,
    maps: Object.keys(b.maps)
      .map((id) => ({ id, label: mapLabel(id), bounds: b.maps[id], meta: b.mapMeta[id] }))
      .sort((a, c) => a.label.localeCompare(c.label)),
    teams: b.teams,
    categories: CATEGORY_ORDER.map((id) => ({
      id,
      label: CATEGORY_LABELS[id],
      abilityCount: sortedAbilities.filter((a) => a.category === id).length,
    })),
    abilities: sortedAbilities,
    agents: Array.from(new Set(b.utility.map((r) => r.topAgent).filter((a): a is string => Boolean(a) && a !== "unknown"))).sort(),
    players: Array.from(new Set(b.operatorBuy.map((r) => r.player))).sort(),
    buckets: BUCKET_ORDER,
    counts: {
      utilityRows: b.utility.length,
      castRows: b.utility.filter((r) => r.kind === "cast").length,
      landingRows: b.utility.filter((r) => r.kind === "landing").length,
      operatorHeatRows: b.operatorHeat.length,
      operatorBuyRows: b.operatorBuy.length,
      handoffRows: b.operatorHandoffs.length,
      insights: CURATED.length,
      teamSideRounds: b.teamSideRounds.length,
      teams: b.teams.length,
    },
  };
})();

/* -------------------------------------------------------------------------- */
/* Utility placement profile                                                  */
/* -------------------------------------------------------------------------- */

export interface UtilityFilter {
  team: string;
  map: string | null;
  opponent?: string | null;
  side?: string | null;
  category?: string | null;
  ability?: string | null;
  bucket?: string | null;
  agent?: string | null;
  kind?: "cast" | "landing";
}

export function computeUtilityProfile(f: UtilityFilter): GridUtilityProfile {
  const kind = f.kind ?? "cast";
  // The bundle stores one row per (team, opponent, map, side, ability, bucket, cell).
  // When no opponent filter is active, merge those rows into a single team-level row:
  // casts add up, rounds/matches take the maximum (distinct rounds across opponents
  // are not additive) and the opponent label becomes "multiple".
  const merged = new Map<string, GridUtilityRow>();
  for (const r of GRID_BUNDLE.utility) {
    if (r.kind !== kind) continue;
    if (r.team !== f.team) continue;
    if (f.map && r.map !== f.map) continue;
    if (f.opponent && r.opponent !== f.opponent) continue;
    if (f.side && r.side !== f.side) continue;
    if (f.category && r.category !== f.category) continue;
    if (f.ability && r.ability !== f.ability) continue;
    if (f.bucket && r.bucket !== f.bucket) continue;
    if (f.agent && r.topAgent !== f.agent) continue;
    const key = `${r.map}|${r.side}|${r.ability}|${r.bucket}|${r.bx}|${r.by}`;
    const cur = merged.get(key);
    if (cur) {
      cur.casts += r.casts;
      cur.rounds = Math.max(cur.rounds, r.rounds);
      cur.matches = Math.max(cur.matches, r.matches);
      cur.landingEstimates = (cur.landingEstimates ?? 0) + (r.landingEstimates ?? 0);
      if (cur.opponent !== r.opponent) cur.opponent = "multiple";
      if (!cur.topAgent && r.topAgent) cur.topAgent = r.topAgent;
    } else {
      merged.set(key, { ...r });
    }
  }
  const rows: GridUtilityRow[] = [];
  for (const r of merged.values()) {
    const zone = zoneFor(r.map, r.bx, r.by);
    const denom = denominatorFor(r.team, r.map, r.side);
    let share: number | null = null;
    let ci: [number, number] | null = null;
    if (denom && denom > 0 && r.rounds <= denom) {
      share = round3(r.rounds / denom);
      ci = wilson(r.rounds, denom).map(round3) as [number, number];
    }
    rows.push({ ...r, zone, denominator: denom, share, ci });
  }
  rows.sort((a, b) => b.casts - a.casts || b.rounds - a.rounds || (a.zone ?? "").localeCompare(b.zone ?? ""));
  const totalCasts = rows.reduce((s, r) => s + r.casts, 0) || 1;

  const zoneMap = new Map<string, { zone: string; casts: number; rounds: number; matches: number; rows: number; weightedBx: number; weightedBy: number; abilities: Record<string, number> }>();
  for (const r of rows) {
    const z = zoneMap.get(r.zone as string) ?? { zone: r.zone as string, casts: 0, rounds: 0, matches: 0, rows: 0, weightedBx: 0, weightedBy: 0, abilities: {} };
    z.casts += r.casts;
    z.rounds = Math.max(z.rounds, r.rounds);
    z.matches = Math.max(z.matches, r.matches);
    z.rows += 1;
    z.weightedBx += r.bx * r.casts;
    z.weightedBy += r.by * r.casts;
    z.abilities[r.abilityLabel] = (z.abilities[r.abilityLabel] ?? 0) + r.casts;
    zoneMap.set(z.zone, z);
  }
  const zones: GridZoneRow[] = Array.from(zoneMap.values())
    .map((z) => {
      const topAbility = Object.entries(z.abilities).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      return {
        zone: z.zone,
        casts: z.casts,
        rounds: z.rounds,
        matches: z.matches,
        rows: z.rows,
        share: round3(z.casts / totalCasts),
        bx: z.casts ? Math.round((z.weightedBx / z.casts) * 100) / 100 : 0,
        by: z.casts ? Math.round((z.weightedBy / z.casts) * 100) / 100 : 0,
        topAbility,
        abilities: z.abilities,
      };
    })
    .sort((a, b) => b.casts - a.casts || a.zone.localeCompare(b.zone));

  const abilityMap = new Map<string, GridAbilityRow>();
  for (const r of rows) {
    const a = abilityMap.get(r.ability) ?? {
      ability: r.ability,
      abilityLabel: r.abilityLabel,
      category: r.category,
      casts: 0,
      rounds: 0,
      matches: 0,
      topAgent: r.topAgent ?? null,
      landingEstimates: 0,
      share: 0,
    };
    a.casts += r.casts;
    a.rounds = Math.max(a.rounds, r.rounds);
    a.matches = Math.max(a.matches, r.matches);
    a.landingEstimates += r.landingEstimates ?? 0;
    abilityMap.set(r.ability, a);
  }
  const abilities = Array.from(abilityMap.values())
    .map((a) => ({ ...a, share: round3(a.casts / totalCasts) }))
    .sort((a, b) => b.casts - a.casts);

  return {
    rows,
    zones,
    abilities,
    totals: {
      casts: rows.reduce((s, r) => s + r.casts, 0),
      roundsWithCast: rows.reduce((m, r) => Math.max(m, r.rounds), 0),
      matches: rows.reduce((m, r) => Math.max(m, r.matches), 0),
      landingEstimates: rows.reduce((s, r) => s + (r.landingEstimates ?? 0), 0),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Operator / sniper profile                                                  */
/* -------------------------------------------------------------------------- */

export interface OperatorFilter {
  team: string;
  map: string | null;
  side?: string | null;
  player?: string | null;
  bucket?: string | null;
}

export function computeOperatorProfile(f: OperatorFilter): GridOperatorProfile {
  const heat: GridOperatorHeatRow[] = [];
  for (const r of GRID_BUNDLE.operatorHeat) {
    if (r.team !== f.team) continue;
    if (f.map && r.map !== f.map) continue;
    if (f.side && r.side !== f.side) continue;
    if (f.player && r.player !== f.player) continue;
    if (f.bucket && r.bucket !== f.bucket) continue;
    heat.push({ ...r, zone: zoneFor(r.map, r.bx, r.by), depth: r.by >= 6 ? "forward" : "deep" });
  }
  const buy = GRID_BUNDLE.operatorBuy.filter(
    (r) => r.team === f.team && (!f.map || r.map === f.map) && (!f.side || r.side === f.side) && (!f.player || r.player === f.player),
  ).map((r) => ({ ...r, ci: wilson(r.possessionRounds, r.roundsPlayed).map(round3) as [number, number] }));
  const handoffs = GRID_BUNDLE.operatorHandoffs.filter((r) => r.team === f.team && (!f.map || r.map === f.map)).sort((a, b) => b.changes - a.changes);
  const handoffTotal = handoffs.reduce((s, h) => s + h.changes, 0);

  const playerSamples = new Map<string, number>();
  const playerRounds = new Map<string, number>();
  const playerMatches = new Map<string, number>();
  for (const r of heat) {
    playerSamples.set(r.player, (playerSamples.get(r.player) ?? 0) + r.samples);
    playerRounds.set(r.player, Math.max(playerRounds.get(r.player) ?? 0, r.rounds));
    playerMatches.set(r.player, Math.max(playerMatches.get(r.player) ?? 0, r.matches));
  }
  const buyByPlayer = new Map<string, { possessionRounds: number; roundsPlayed: number; maps: Set<string>; sides: Set<string>; bestMap: string; bestBuyRate: number }>();
  for (const r of buy) {
    const cur = buyByPlayer.get(r.player) ?? { possessionRounds: 0, roundsPlayed: 0, maps: new Set<string>(), sides: new Set<string>(), bestMap: r.map, bestBuyRate: 0 };
    cur.possessionRounds += r.possessionRounds;
    cur.roundsPlayed += r.roundsPlayed;
    cur.maps.add(r.map);
    cur.sides.add(r.side);
    if (r.buyRate > cur.bestBuyRate) {
      cur.bestBuyRate = r.buyRate;
      cur.bestMap = r.map;
    }
    buyByPlayer.set(r.player, cur);
  }
  const holderNames = Array.from(new Set([...buyByPlayer.keys(), ...playerSamples.keys()])).sort(
    (a, b) => (buyByPlayer.get(b)?.possessionRounds ?? 0) - (buyByPlayer.get(a)?.possessionRounds ?? 0) || (playerSamples.get(b) ?? 0) - (playerSamples.get(a) ?? 0),
  );
  const holders: GridHolder[] = holderNames.slice(0, 16).map((player) => {
    const row = buyByPlayer.get(player);
    if (row) {
      const rate = row.roundsPlayed ? row.possessionRounds / row.roundsPlayed : 0;
      return {
        player,
        possessionRounds: row.possessionRounds,
        roundsPlayed: row.roundsPlayed,
        buyRate: round3(rate),
        ci: wilson(row.possessionRounds, row.roundsPlayed).map(round3) as [number, number],
        bestMap: row.bestMap,
        bestMapBuyRate: round3(row.bestBuyRate),
        maps: Array.from(row.maps).sort(),
        sides: Array.from(row.sides).sort(),
        damageSamples: playerSamples.get(player) ?? 0,
        damageRounds: playerRounds.get(player) ?? 0,
        damageMatches: playerMatches.get(player) ?? 0,
      };
    }
    return {
      player,
      possessionRounds: 0,
      roundsPlayed: 0,
      buyRate: null,
      ci: null,
      bestMap: null,
      bestMapBuyRate: null,
      maps: [],
      sides: [],
      damageSamples: playerSamples.get(player) ?? 0,
      damageRounds: playerRounds.get(player) ?? 0,
      damageMatches: playerMatches.get(player) ?? 0,
    };
  });

  const totalSamples = heat.reduce((s, r) => s + r.samples, 0) || 1;
  const timingMap = new Map<string, { samples: number; rounds: number }>();
  const depthMap = new Map<string, { samples: number; rounds: number }>();
  const zoneMap = new Map<string, { zone: string; samples: number; rounds: number; matches: number; weightedBx: number; weightedBy: number; players: Record<string, number> }>();
  for (const r of heat) {
    const t = timingMap.get(r.bucket) ?? { samples: 0, rounds: 0 };
    t.samples += r.samples;
    t.rounds = Math.max(t.rounds, r.rounds);
    timingMap.set(r.bucket, t);
    const d = r.depth as string;
    const dd = depthMap.get(d) ?? { samples: 0, rounds: 0 };
    dd.samples += r.samples;
    dd.rounds = Math.max(dd.rounds, r.rounds);
    depthMap.set(d, dd);
    const z = zoneMap.get(r.zone as string) ?? { zone: r.zone as string, samples: 0, rounds: 0, matches: 0, weightedBx: 0, weightedBy: 0, players: {} };
    z.samples += r.samples;
    z.rounds = Math.max(z.rounds, r.rounds);
    z.matches = Math.max(z.matches, r.matches);
    z.weightedBx += r.bx * r.samples;
    z.weightedBy += r.by * r.samples;
    z.players[r.player] = (z.players[r.player] ?? 0) + r.samples;
    zoneMap.set(z.zone, z);
  }
  const timing = BUCKET_ORDER.map((bucket) => {
    const t = timingMap.get(bucket) ?? { samples: 0, rounds: 0 };
    return { bucket, samples: t.samples, rounds: t.rounds, share: round3(t.samples / totalSamples) };
  });
  const setupDepth = (["forward", "deep"] as const).map((depth) => {
    const d = depthMap.get(depth) ?? { samples: 0, rounds: 0 };
    return { depth, label: depth === "forward" ? "Forward setup" : "Deep / passive setup", samples: d.samples, rounds: d.rounds, share: round3(d.samples / totalSamples) };
  });
  const zones = Array.from(zoneMap.values())
    .map((z) => {
      const ci = wilson(z.samples, totalSamples).map(round3) as [number, number];
      const topPlayer = Object.entries(z.players).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      return {
        zone: z.zone,
        samples: z.samples,
        rounds: z.rounds,
        matches: z.matches,
        share: round3(z.samples / totalSamples),
        ci,
        bx: z.samples ? Math.round((z.weightedBx / z.samples) * 100) / 100 : 0,
        by: z.samples ? Math.round((z.weightedBy / z.samples) * 100) / 100 : 0,
        topPlayer,
      };
    })
    .sort((a, b) => b.samples - a.samples || a.zone.localeCompare(b.zone));

  return {
    heat: heat.sort((a, b) => b.samples - a.samples || b.rounds - a.rounds),
    buy: buy.sort((a, b) => b.possessionRounds - a.possessionRounds || b.buyRate - a.buyRate),
    holders,
    handoffs,
    handoffTotal,
    timing,
    setupDepth,
    zones,
    totals: {
      samples: heat.reduce((s, r) => s + r.samples, 0),
      rounds: heat.reduce((m, r) => Math.max(m, r.rounds), 0),
      matches: heat.reduce((m, r) => Math.max(m, r.matches), 0),
      possessionRounds: buy.reduce((s, r) => s + r.possessionRounds, 0),
      roundsPlayed: buy.reduce((s, r) => s + r.roundsPlayed, 0),
      holders: new Set(buy.map((r) => r.player)).size,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Insights: curated + deterministic dynamic cards                            */
/* -------------------------------------------------------------------------- */

export function counterText(category: string, zone: string, bucket: string, side: string | null | undefined, agent: string | null | undefined, handoff = 0, selfScout = false): string {
  const timing = TIMING_HINTS[bucket] ?? "the utility window";
  const agentName = agent && agent !== "unknown" ? agent : null;
  const sentinel = ["cypher", "killjoy", "chamber", "vyse", "deadlock", "sage"].includes((agentName ?? "").toLowerCase());
  if (selfScout) {
    if (category === "operator") return `Cloud9's sniper pattern through ${zone} is readable. Expect a smoke and double flash at ${timing}; vary the angle or hold a late rotate instead of repeating the setup.`;
    return `Cloud9's ${agentName ?? "utility"} pattern at ${zone} is predictable. Opponents can burn it with flash or recon at ${timing}; vary the timing or add a fake before the next match.`;
  }
  if (category === "placeable") {
    if (sentinel) return `The ${agentName ?? "Sentinel"} setup favours ${zone}. Cloud9 should burn it with a flash or recon at ${timing}, then cross as a two-player pair; never send a lone player into the cleared line.`;
    if (side === "defender") return `They anchor ${zone} early on defense. Delay the hit until ${timing}, clear the utility first, then execute with a two-player trade toward site.`;
    return `They place utility into ${zone} on attack. Hold an off-angle, smoke the line once it is spent, and rotate only after the first contact is confirmed.`;
  }
  if (category === "operator") {
    if (handoff > 2) return `The sniper role shifts between holders (${handoff} handoffs). Do not target one player: smoke ${zone} early, double-flash at ${timing}, and force repeated repositioning.`;
    if (side === "attacker") return `Their sniper favours ${zone} while attacking. Smoke ${zone} at round start, double-flash at ${timing}, and deny the opening pick before committing to site.`;
    return `Their sniper favours ${zone} on defense. Smoke the angle at ${timing}, double-flash, and avoid dry peeks into the established line.`;
  }
  if (category === "recon") return `Do not repeat the same cross into ${zone}; smoke the info line at ${timing} or rotate after the first ping.`;
  if (category === "smoke") return `Either fight before the smoke settles at ${timing} or force a late rotate through ${zone}.`;
  if (category === "flash") return `Pre-aim the flash line from ${zone}, play off sound cues, and keep a trade partner within flash range.`;
  return `Delay ${timing} by five seconds, burn the stall in ${zone} with utility, then re-clear.`;
}

function dynamicInsights(team: string, mapId: string | null, limit = 6): GridInsight[] {
  const out: GridInsight[] = [];
  const isSelf = team.startsWith("Cloud9");
  const priority: Record<string, number> = { placeable: 4, operator: 3, recon: 2, stall: 2, smoke: 1, flash: 1 };
  const groups = new Map<string, { map: string; side: string; ability: string; abilityLabel: string; category: string; bucket: string; zone: string; casts: number; rounds: number; matches: number; topAgent: string | null; bx: number; by: number }>();
  for (const r of GRID_BUNDLE.utility) {
    if (r.kind !== "cast" || r.team !== team) continue;
    if (mapId && r.map !== mapId) continue;
    const zone = zoneFor(r.map, r.bx, r.by);
    const key = [r.map, r.side, r.ability, r.category, r.bucket, zone].join("|");
    const g = groups.get(key) ?? { map: r.map, side: r.side, ability: r.ability, abilityLabel: r.abilityLabel, category: r.category, bucket: r.bucket, zone, casts: 0, rounds: 0, matches: 0, topAgent: r.topAgent ?? null, bx: 0, by: 0 };
    g.casts += r.casts;
    g.rounds = Math.max(g.rounds, r.rounds);
    g.matches = Math.max(g.matches, r.matches);
    g.bx += r.bx * r.casts;
    g.by += r.by * r.casts;
    groups.set(key, g);
  }
  const sorted = Array.from(groups.values())
    .map((g) => ({ ...g, bx: Math.round((g.bx / Math.max(1, g.casts)) * 100) / 100, by: Math.round((g.by / Math.max(1, g.casts)) * 100) / 100 }))
    .sort((a, b) => (priority[b.category] ?? 1) - (priority[a.category] ?? 1) || b.casts - a.casts || b.rounds - a.rounds);
  for (const g of sorted.slice(0, Math.max(1, limit - 2))) {
    const denom = denominatorFor(team, g.map, g.side);
    let shareTxt = "";
    let pctTxt = "";
    let ci: [number, number] = [0, 0];
    let denominator = 0;
    if (denom && denom > 0 && g.rounds <= denom) {
      const w = wilson(g.rounds, denom);
      ci = w.map(round3) as [number, number];
      shareTxt = ` in ${pct(g.rounds / denom)} of its ${g.side} rounds`;
      pctTxt = `; 95% CI ${pct(w[0])}–${pct(w[1])}`;
      denominator = denom;
    }
    const label = ABILITY_LABELS.get(g.ability) ?? g.abilityLabel;
    out.push({
      id: `dyn-utility-${team}-${g.map}-${g.ability}-${g.bucket}-${g.zone}-${g.side}`.replace(/\s+/g, "_"),
      type: isSelf ? "self" : "utility",
      scope: isSelf ? "self" : "opponent",
      team,
      opponent: "multiple",
      map: g.map,
      mapLabel: mapLabel(g.map),
      title: `${label} tendency · ${g.map} · ${g.bucket}`,
      statement: `${team} casts ${label} toward ${g.zone} on ${g.map} during ${g.bucket}${shareTxt} (n=${g.rounds} rounds across ${g.matches} matches${pctTxt}).`,
      evidence: { casts: g.casts, rounds: g.rounds, matches: g.matches, denominator, ci },
      counter: counterText(g.category, g.zone, g.bucket, g.side, g.topAgent, 0, isSelf),
      zone: g.zone,
      bucket: g.bucket,
      category: g.category,
      ability: g.ability,
      abilityLabel: label,
      side: g.side,
      agent: g.topAgent && g.topAgent !== "unknown" ? g.topAgent : null,
      heat: [{ bx: Math.round(g.bx), by: Math.round(g.by), weight: g.casts }],
      curated: false,
    });
  }
  const buys = GRID_BUNDLE.operatorBuy
    .filter((r) => r.team === team && (!mapId || r.map === mapId))
    .sort((a, b) => b.possessionRounds - a.possessionRounds || b.buyRate - a.buyRate);
  for (const r of buys.slice(0, 2)) {
    const w = wilson(r.possessionRounds, r.roundsPlayed);
    out.push({
      id: `dyn-buy-${team}-${r.player}-${r.map}-${r.side}`.replace(/\s+/g, "_"),
      type: isSelf ? "self" : "operator",
      scope: isSelf ? "self" : "opponent",
      team,
      opponent: "multiple",
      map: r.map,
      mapLabel: mapLabel(r.map),
      title: `Sniper possession · ${r.player} · ${r.map}`,
      statement: `${r.player} started ${pct(r.buyRate)} of ${r.side} rounds on ${r.map} with a high-impact sniper (n=${r.possessionRounds}/${r.roundsPlayed} rounds; 95% CI ${pct(w[0])}–${pct(w[1])}).`,
      evidence: { possessionRounds: r.possessionRounds, roundsPlayed: r.roundsPlayed, ci: w.map(round3) },
      counter: counterText("operator", "the opening angle", "0-20s", r.side, null, 0, isSelf),
      zone: "round start",
      bucket: "all",
      category: "operator",
      ability: "operator",
      abilityLabel: "Sniper possession",
      side: r.side,
      player: r.player,
      heat: [],
      curated: false,
    });
  }
  return out.slice(0, limit);
}

export function getGridInsights(team?: string | null, mapId?: string | null, limit = 8): GridInsight[] {
  let rows = CURATED.filter((ins) => (!team || ins.team === team) && (!mapId || ins.map === mapId));
  if (team && rows.length < Math.min(4, limit)) {
    const sig = (c: GridInsight) => [c.team, c.map, c.ability, c.bucket, c.zone, c.side, c.category, c.player].join("|");
    const ids = new Set(rows.map((r) => r.id));
    const sigs = new Set(rows.map(sig));
    for (const card of dynamicInsights(team, mapId ?? null, limit)) {
      if (ids.has(card.id) || sigs.has(sig(card))) continue;
      ids.add(card.id);
      sigs.add(sig(card));
      rows.push(card);
    }
  }
  rows = rows.sort((a, b) => {
    const selfA = a.type === "self" ? 1 : 0;
    const selfB = b.type === "self" ? 1 : 0;
    return selfA - selfB || (b.evidence.rounds ?? 0) - (a.evidence.rounds ?? 0);
  });
  return rows.slice(0, limit);
}

/** Offline deterministic analyst for the real-data page. */
export function gridOfflineAnswer(question: string, team: string, mapId: string | null): import("./gridTypes").GridAnalystResponse {
  const q = question.toLowerCase();
  const mapTxt = mapId ? mapLabel(mapId) : "all maps";
  const insights = getGridInsights(team, mapId, 5);
  const util = computeUtilityProfile({ team, map: mapId });
  const op = computeOperatorProfile({ team, map: mapId });
  const isSelf = team.startsWith("Cloud9");
  const lines: string[] = [];
  let intent = "overview";
  if (/(operator|sniper|possession|handoff|hold)/.test(q)) {
    intent = "operator";
    lines.push(`**Sniper / Operator profile — ${team} · ${mapTxt}**`);
    const h = op.holders[0];
    if (h?.possessionRounds) lines.push(`- **Primary holder:** ${h.player} started **${h.possessionRounds}/${h.roundsPlayed}** rounds with a sniper (**${pct(h.buyRate)}**, 95% CI ${pct(h.ci?.[0])}–${pct(h.ci?.[1])}); best map ${h.bestMap} at ${pct(h.bestMapBuyRate)}.`);
    else if (h?.damageSamples) lines.push(`- **Primary damage threat:** ${h.player} recorded **${h.damageSamples}** sniper damage events across ${h.damageRounds} rounds.`);
    if (op.zones.length) lines.push(`- **Setup:** ${op.zones[0].zone} leads with ${op.zones[0].samples} damage events (${pct(op.zones[0].share)} of samples); forward ${pct(op.setupDepth[0].share)} vs deep ${pct(op.setupDepth[1].share)}.`);
    lines.push(`- **Handoffs:** ${op.handoffTotal} recorded sniper holder changes across ${op.handoffs.length} team-map rows.`);
    lines.push(`**Coaching action:** ${counterText("operator", op.zones[0]?.zone ?? "the main angle", "0-20s", null, null, op.handoffTotal, isSelf)}`);
  } else if (/(utility|trapwire|turret|smoke|recon|flash|placeable|setup)/.test(q) || isSelf) {
    intent = isSelf ? "self" : "utility";
    lines.push(`**${isSelf ? "Self-scout" : "Opponent scouting"} — ${team} · ${mapTxt}**`);
    for (const ins of insights.slice(0, 3)) lines.push(`- ${ins.statement}`);
    if (insights[0]) lines.push(`**Coaching action:** ${insights[0].counter}`);
    else if (util.zones[0]) lines.push(`- Top zone: **${util.zones[0].zone}** — ${util.zones[0].casts} casts across ${util.zones[0].rounds} rounds (${pct(util.zones[0].share)} of casts in slice).`);
  } else {
    lines.push(`**Scouting brief — ${team} · ${mapTxt}**`);
    for (const ins of insights.slice(0, 2)) lines.push(`- ${ins.statement}`);
    const h = op.holders[0];
    if (h?.possessionRounds) lines.push(`- **Sniper possession:** ${h.player} — ${h.possessionRounds}/${h.roundsPlayed} rounds (${pct(h.buyRate)}); ${op.handoffTotal} handoff(s).`);
    if (op.zones[0]) lines.push(`- **Sniper setup:** ${op.zones[0].zone} leads with ${op.zones[0].samples} damage events.`);
    if (insights[0]) lines.push(`**Coaching action:** ${insights[0].counter}`);
  }
  const citations = insights.slice(0, 4).map((ins) => ({
    label: `[${ins.team} · ${mapLabel(ins.map)}]`,
    detail: ins.statement,
    kind: ins.category,
  }));
  return {
    team,
    map: mapId,
    question,
    answer: lines.join("\n"),
    citations,
    follow_ups: [`What is ${team}'s most repeated utility setup on ${mapTxt}?`, `Where does ${team}'s sniper hold and when?`, "How should Cloud9 counter this?"],
    engine: "heuristic",
    intent,
    grounded: true,
    evidence_count: insights.length + util.rows.length + op.heat.length,
    latency_ms: 1.0,
  };
}

export function teamDisplay(team: string): string {
  return team.replace(/\s*\(\d+\)$/, "");
}

export function computeCoverageSummary() {
  const threshold = 20;
  const sliceRounds = GRID_BUNDLE.teamSideRounds.map((row) => row.rounds).sort((a, b) => a - b);
  const insightNs = GRID_BUNDLE.insights
    .map((insight) => insight.evidence.rounds ?? insight.evidence.roundsPlayed ?? 0)
    .sort((a, b) => a - b);
  const medianOf = (values: number[]): number => {
    if (!values.length) return 0;
    const midpoint = Math.floor(values.length / 2);
    return values.length % 2 ? values[midpoint] : (values[midpoint - 1] + values[midpoint]) / 2;
  };
  const slicesWithN20 = sliceRounds.filter((n) => n >= threshold).length;
  const insightsWithN20 = insightNs.filter((n) => n >= threshold).length;
  const teamsWithInsightN20 = new Set(
    GRID_BUNDLE.insights
      .filter((insight) => insight.type !== "self" && (insight.evidence.rounds ?? insight.evidence.roundsPlayed ?? 0) >= threshold)
      .map((insight) => insight.team),
  );

  return {
    threshold,
    slices: {
      total: sliceRounds.length,
      withN20: slicesWithN20,
      shareN20: sliceRounds.length ? round3(slicesWithN20 / sliceRounds.length) : 0,
      medianRounds: medianOf(sliceRounds),
      minRounds: sliceRounds[0] ?? 0,
      maxRounds: sliceRounds.at(-1) ?? 0,
    },
    insights: {
      total: insightNs.length,
      withN20: insightsWithN20,
      shareN20: insightNs.length ? round3(insightsWithN20 / insightNs.length) : 0,
      medianN: medianOf(insightNs),
    },
    teams: {
      total: GRID_BUNDLE.teams.length,
      withInsightN20: teamsWithInsightN20.size,
    },
  };
}
