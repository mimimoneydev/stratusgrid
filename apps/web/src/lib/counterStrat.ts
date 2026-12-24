import type {
  CounterSequenceHit,
  CounterSightlineHit,
  CounterStratResponse,
  CounterUtility,
  CounterUtilityResult,
  CounterRoundDisruption,
  KillEvent,
  MatchPayload,
  PlacedUtility,
  Point,
  RoundSummary,
} from "./types";

const EXEC_FACTOR: Record<string, number> = { smoke: 1.0, flash: 0.9, wall: 0.86, incendiary: 0.74 };
const SIGHT_FACTOR: Record<string, number> = { smoke: 1.0, wall: 1.0, flash: 0.56, incendiary: 0.36 };

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function pointAtFraction(points: Point[], fraction: number): Point {
  if (!points.length) return { x: 500, y: 500 };
  if (points.length === 1) return points[0];
  const segs = points.slice(1).map((p, i) => dist(points[i], p));
  const total = segs.reduce((a, b) => a + b, 0);
  if (total <= 1e-9) return points[0];
  let remaining = Math.max(0, Math.min(1, fraction)) * total;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (remaining <= seg || i === segs.length - 1) {
      const u = seg > 0 ? remaining / seg : 1;
      return { x: points[i].x + (points[i + 1].x - points[i].x) * u, y: points[i].y + (points[i + 1].y - points[i].y) * u };
    }
    remaining -= seg;
  }
  return points[points.length - 1];
}

export function segmentCircleFraction(a: Point, b: Point, c: Point, radius: number): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx = a.x - c.x;
  const fy = a.y - c.y;
  const qa = dx * dx + dy * dy;
  if (qa < 1e-9) return fx * fx + fy * fy <= radius * radius ? 1 : 0;
  const qb = 2 * (fx * dx + fy * dy);
  const qc = fx * fx + fy * fy - radius * radius;
  const disc = qb * qb - 4 * qa * qc;
  if (disc <= 0) {
    const mx = (a.x + b.x) / 2 - c.x;
    const my = (a.y + b.y) / 2 - c.y;
    return mx * mx + my * my <= radius * radius ? 1 : 0;
  }
  const root = Math.sqrt(disc);
  const u1 = (-qb - root) / (2 * qa);
  const u2 = (-qb + root) / (2 * qa);
  const lo = Math.max(0, Math.min(u1, u2));
  const hi = Math.min(1, Math.max(u1, u2));
  return Math.max(0, hi - lo);
}

function polylineLength(points: Point[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) total += dist(points[i], points[i + 1]);
  return total;
}

export function polylineCircleFraction(points: Point[], c: Point, radius: number): number {
  const total = polylineLength(points);
  if (total <= 1e-9) return 0;
  let covered = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const seg = dist(points[i], points[i + 1]);
    if (seg > 1e-9) covered += seg * segmentCircleFraction(points[i], points[i + 1], c, radius);
  }
  return Math.max(0, Math.min(1, covered / total));
}

function polylineUnionCoverage(points: Point[], utilities: CounterUtility[]): number {
  const total = polylineLength(points);
  if (total <= 1e-9 || !utilities.length) return 0;
  const samples = Math.max(24, Math.floor(total / 4));
  let hit = 0;
  for (let i = 0; i < samples; i++) {
    const p = pointAtFraction(points, i / samples);
    if (utilities.some((u) => dist(p, u) <= u.radius)) hit += 1;
  }
  return hit / samples;
}

function castUnionCoverage(casts: { x: number; y: number }[], utilities: CounterUtility[]): number {
  if (!casts.length) return 0;
  let hit = 0;
  for (const c of casts) {
    if (utilities.some((u) => dist(c, u) <= u.radius)) hit += 1;
  }
  return hit / casts.length;
}

export function gradeForScore(score: number): string {
  if (score >= 85) return "S";
  if (score >= 70) return "A";
  if (score >= 55) return "B";
  if (score >= 40) return "C";
  if (score >= 20) return "D";
  return "F";
}

export function targetRoundsFor(payload: MatchPayload, roundIds?: number[]): RoundSummary[] {
  const target = payload.match.opponent_team_id;
  const all = payload.rounds.filter((r) => r.attack_team_id === target);
  if (roundIds && roundIds.length) {
    const wanted = new Set(roundIds);
    const subset = all.filter((r) => wanted.has(r.round));
    if (subset.length) return subset;
  }
  return all;
}

export function evaluateCounterStratClient(
  payload: MatchPayload,
  rawUtilities: CounterUtility[],
  roundIds?: number[],
): CounterStratResponse {
  const targetTeam = payload.match.opponent_team_id;
  const targetRounds = targetRoundsFor(payload, roundIds);
  const evaluatedRounds = targetRounds.map((r) => r.round);
  const roundSet = new Set(evaluatedRounds);
  const sequences = payload.sequences.filter(
    (s) => s.side === "attack" && s.team_id === targetTeam && roundSet.has(s.round),
  );
  const sightlines = payload.sightlines.filter(
    (k) => roundSet.has(k.round) && k.killer_team_id === targetTeam,
  );
  const utilities: CounterUtility[] = rawUtilities.map((u, i) => ({ ...u, id: u.id ?? `util-${i + 1}` }));
  const base = {
    match_id: payload.match.id,
    evaluated_rounds: evaluatedRounds,
    total_target_sequences: sequences.length,
    total_target_sightlines: sightlines.length,
  };

  if (!evaluatedRounds.length) {
    return {
      ...base,
      score: 0,
      grade: "F",
      headline: "No target rounds in scope — widen the round filter.",
      breakdown: { execute_disruption: 0, sightline_denial: 0, round_coverage: 0 },
      utilities: [],
      affected_sequences: [],
      blocked_sightlines: [],
      round_disruptions: [],
      recommendations: ["Select at least one round where the opponent attacks, then place a smoke on their execute path."],
      source: "local",
    };
  }

  if (!utilities.length) {
    return {
      ...base,
      score: 0,
      grade: "F",
      headline: "No counter-utility placed — arm the tool and click the map.",
      breakdown: { execute_disruption: 0, sightline_denial: 0, round_coverage: 0 },
      utilities: [],
      affected_sequences: [],
      blocked_sightlines: [],
      round_disruptions: targetRounds.map((r) => ({
        round: r.round,
        site: r.site,
        disruption: 0,
        sequences_hit: [],
        sightlines_blocked: 0,
        planted: r.planted,
      })),
      recommendations: [
        "Drop a Defensive Smoke on the execute choke (e.g. A Main / B Main) to cut entry paths and plant-linked utility.",
        "Layer a Counter-Flash on the site entry to deny first-duel sightlines.",
        "Aim for 1 smoke + 1 flash per contested site to maximise round coverage.",
      ],
      source: "local",
    };
  }

  const weightOf = (s: (typeof sequences)[number]) => (s.phase === "fake" ? 0.32 : 1.0) * (s.plant_linked ? 1.1 : 1.0);
  const totalWeight = sequences.reduce((sum, s) => sum + weightOf(s), 0) || 1;

  const seqUnionCov = new Map<string, number>();
  const seqUnionCast = new Map<string, number>();
  const seqFactor = new Map<string, number>();
  const seqHit = new Map<string, boolean>();
  const seqPerUtil = new Map<string, Map<string, number>>();

  for (const s of sequences) {
    const pts: Point[] = s.path.map((p) => ({ x: p.x, y: p.y }));
    const unionPath = polylineUnionCoverage(pts, utilities);
    const unionCast = castUnionCoverage(s.casts, utilities);
    const combined = Math.max(unionPath, unionCast);
    const covering = utilities.filter(
      (u) =>
        polylineCircleFraction(pts, u, u.radius) > 0.02 || s.casts.some((c) => dist(c, u) <= u.radius),
    );
    const factor = covering.length ? Math.max(...covering.map((u) => EXEC_FACTOR[u.type] ?? 0.8)) : 0;
    seqUnionCov.set(s.id, combined);
    seqUnionCast.set(s.id, unionCast);
    seqFactor.set(s.id, factor);
    seqHit.set(s.id, combined >= 0.18);
    const per = new Map<string, number>();
    for (const u of utilities) {
      const pCov = polylineCircleFraction(pts, u, u.radius);
      const cCov = castUnionCoverage(s.casts, [u]);
      per.set(u.id as string, Math.max(pCov, cCov));
    }
    seqPerUtil.set(s.id, per);
  }

  const seqEffect = (s: (typeof sequences)[number]): number => {
    if (!seqHit.get(s.id)) return 0;
    return (seqUnionCov.get(s.id) ?? 0) * weightOf(s) * (seqFactor.get(s.id) ?? 0);
  };
  const executeDisruption = Math.max(
    0,
    Math.min(100, (sequences.reduce((sum, s) => sum + seqEffect(s), 0) / totalWeight) * 100),
  );

  const sightBlocked = new Map<string, number>();
  const sightPerUtil = new Map<string, Map<string, number>>();
  let totalSightWeight = 0;
  let weightedSight = 0;
  for (const k of sightlines) {
    const w = k.weapon_category === "Long-Range Sniper" ? 1.35 : 1.0;
    totalSightWeight += w;
    const per = new Map<string, number>();
    for (const u of utilities) {
      const frac = segmentCircleFraction({ x: k.killer_x, y: k.killer_y }, { x: k.victim_x, y: k.victim_y }, u, u.radius);
      per.set(u.id as string, frac * (SIGHT_FACTOR[u.type] ?? 0.5));
    }
    sightPerUtil.set(k.id, per);
    const best = Math.max(0, ...Array.from(per.values()));
    sightBlocked.set(k.id, Math.max(0, Math.min(1, best)));
    weightedSight += (sightBlocked.get(k.id) ?? 0) * w;
  }
  const sightlineDenial = totalSightWeight > 0 ? Math.max(0, Math.min(100, (weightedSight / totalSightWeight) * 100)) : 0;

  const roundDisruptions: CounterRoundDisruption[] = [];
  let covered = 0;
  for (const r of targetRounds) {
    const rSeqs = sequences.filter((s) => s.round === r.round);
    const rSights = sightlines.filter((k) => k.round === r.round);
    let seqComponent = 0;
    if (rSeqs.length) {
      const sw = rSeqs.reduce((sum, s) => sum + weightOf(s), 0) || 1;
      seqComponent = rSeqs.reduce((sum, s) => sum + seqEffect(s), 0) / sw;
    }
    let sightComponent = 0;
    if (rSights.length) {
      const ww = rSights.reduce((sum, k) => sum + (k.weapon_category === "Long-Range Sniper" ? 1.35 : 1.0), 0);
      sightComponent =
        rSights.reduce((sum, k) => sum + (sightBlocked.get(k.id) ?? 0) * (k.weapon_category === "Long-Range Sniper" ? 1.35 : 1.0), 0) / ww;
    }
    const disruption = !rSeqs.length && !rSights.length ? 0 : Math.max(0, Math.min(100, (0.66 * seqComponent + 0.34 * sightComponent) * 100));
    if (disruption >= 20) covered += 1;
    roundDisruptions.push({
      round: r.round,
      site: r.site,
      disruption: Math.round(disruption * 10) / 10,
      sequences_hit: rSeqs.filter((s) => seqHit.get(s.id)).map((s) => s.id),
      sightlines_blocked: rSights.filter((k) => (sightBlocked.get(k.id) ?? 0) >= 0.25).length,
      planted: r.planted,
    });
  }
  const roundCoverage = (covered / Math.max(1, targetRounds.length)) * 100;
  const score = Math.round(Math.max(0, Math.min(100, 0.48 * executeDisruption + 0.34 * sightlineDenial + 0.18 * roundCoverage)) * 10) / 10;
  const grade = gradeForScore(score);

  const utilityResults: CounterUtilityResult[] = utilities.map((u) => {
    const uid = u.id as string;
    const utilExec =
      (sequences.reduce((sum, s) => sum + (seqPerUtil.get(s.id)?.get(uid) ?? 0) * weightOf(s) * (EXEC_FACTOR[u.type] ?? 0.8), 0) / totalWeight) * 100;
    const utilSight =
      totalSightWeight > 0
        ? (sightlines.reduce(
            (sum, k) => sum + (sightPerUtil.get(k.id)?.get(uid) ?? 0) * (k.weapon_category === "Long-Range Sniper" ? 1.35 : 1.0),
            0,
          ) /
            totalSightWeight) *
          100
        : 0;
    const seqN = sequences.filter((s) => (seqPerUtil.get(s.id)?.get(uid) ?? 0) >= 0.18).length;
    const sightN = sightlines.filter((k) => (sightPerUtil.get(k.id)?.get(uid) ?? 0) >= 0.25).length;
    const roundSetUtil = new Set<number>();
    sequences.forEach((s) => {
      if ((seqPerUtil.get(s.id)?.get(uid) ?? 0) >= 0.18) roundSetUtil.add(s.round);
    });
    sightlines.forEach((k) => {
      if ((sightPerUtil.get(k.id)?.get(uid) ?? 0) >= 0.25) roundSetUtil.add(k.round);
    });
    return {
      id: uid,
      type: u.type,
      x: u.x,
      y: u.y,
      radius: u.radius,
      label: u.label ?? null,
      execute_disruption: Math.round(Math.max(0, Math.min(100, utilExec)) * 10) / 10,
      sightline_denial: Math.round(Math.max(0, Math.min(100, utilSight)) * 10) / 10,
      sequences_intersected: seqN,
      sightlines_intersected: sightN,
      rounds_covered: roundSetUtil.size,
    };
  });

  const affectedSequences: CounterSequenceHit[] = sequences
    .filter((s) => seqHit.get(s.id))
    .map((s) => ({
      sequence_id: s.id,
      name: s.name,
      round: s.round,
      site: s.site,
      phase: s.phase,
      path_coverage: Math.round((seqUnionCov.get(s.id) ?? 0) * 1000) / 1000,
      cast_coverage: Math.round((seqUnionCast.get(s.id) ?? 0) * 1000) / 1000,
      weight: Math.round(weightOf(s) * 100) / 100,
      start_t: s.start_t,
      end_t: s.end_t,
    }))
    .sort((a, b) => b.path_coverage - a.path_coverage || b.weight - a.weight || a.round - b.round);

  const blockedSightlines: CounterSightlineHit[] = sightlines
    .filter((k) => (sightBlocked.get(k.id) ?? 0) >= 0.25)
    .map((k) => ({
      kill_id: k.id,
      round: k.round,
      t: k.t,
      killer_name: k.killer_name,
      victim_name: k.victim_name,
      weapon: k.weapon,
      weapon_category: k.weapon_category,
      blocked_fraction: Math.round((sightBlocked.get(k.id) ?? 0) * 1000) / 1000,
      distance: k.distance,
    }))
    .sort((a, b) => b.blocked_fraction - a.blocked_fraction || a.round - b.round);

  const recommendations: string[] = [];
  const nearestCalloutName = (x: number, y: number): string => {
    let best = payload.map.callouts[0];
    let bestD = Infinity;
    for (const c of payload.map.callouts) {
      const d = dist(c, { x, y });
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best?.name ?? "the choke";
  };
  if (affectedSequences.length) {
    const top = affectedSequences[0];
    const topUtil = [...utilityResults].sort(
      (a, b) => b.execute_disruption + b.sightline_denial - (a.execute_disruption + a.sightline_denial),
    )[0];
    recommendations.push(
      `Your ${topUtil.type} at ${nearestCalloutName(topUtil.x, topUtil.y)} cuts ${Math.round(top.path_coverage * 100)}% of "${top.name}" (Round ${top.round}) — it hits ${topUtil.sequences_intersected} execute sequence(s) across ${topUtil.rounds_covered} round(s).`,
    );
  }
  if (blockedSightlines.length) {
    const b = blockedSightlines[0];
    recommendations.push(
      `Angle denial: ${b.killer_name}'s ${b.weapon} sightline over ${b.victim_name} (Round ${b.round}) is ${Math.round(b.blocked_fraction * 100)}% blocked — that removes a ${b.weapon_category.toLowerCase()} first-duel threat.`,
    );
  }
  const untouched = sequences.filter((s) => !seqHit.get(s.id));
  if (untouched.length) {
    const gap = [...untouched].sort((a, b) => weightOf(b) - weightOf(a))[0];
    recommendations.push(
      `Coverage gap: ${untouched.length} execute sequence(s) remain untouched (e.g. Round ${gap.round} "${gap.name}"). A second utility near ${nearestCalloutName(gap.centroid_x, gap.centroid_y)} would close rounds ${Array.from(new Set(untouched.map((s) => s.round))).sort((a, b) => a - b).slice(0, 4).join(", ")}.`,
    );
  }
  if (utilityResults.length > 1) {
    const bestSight = [...utilityResults].sort((a, b) => b.sightline_denial - a.sightline_denial)[0];
    const bestExec = [...utilityResults].sort((a, b) => b.execute_disruption - a.execute_disruption)[0];
    if (bestSight.id !== bestExec.id) {
      recommendations.push(
        `Split your setup: ${bestExec.type} is doing the path denial (${Math.round(bestExec.execute_disruption)}%) while ${bestSight.type} owns the sightline denial (${Math.round(bestSight.sightline_denial)}%). Keep both layers.`,
      );
    }
  }
  if (score >= 70) {
    recommendations.push(
      `Keep this setup: it disrupts ${covered}/${targetRounds.length} target rounds. Re-test it against the opposite site to build a full map veto package.`,
    );
  } else if (!recommendations.length) {
    recommendations.push("Try moving your utility onto the execute choke or the first-duel sightline; current placement barely intersects the opponent's paths.");
  }

  return {
    ...base,
    score,
    grade,
    headline: `${grade}-tier counter-strat · ${Math.round(score)}% projected disruption across ${targetRounds.length} target rounds`,
    breakdown: {
      execute_disruption: Math.round(executeDisruption * 10) / 10,
      sightline_denial: Math.round(sightlineDenial * 10) / 10,
      round_coverage: Math.round(roundCoverage * 10) / 10,
    },
    utilities: utilityResults,
    affected_sequences: affectedSequences,
    blocked_sightlines: blockedSightlines,
    round_disruptions: roundDisruptions,
    recommendations: recommendations.slice(0, 5),
    source: "local",
  };
}

/** Auto-place a sensible smoke + counter-flash on the opponent's most repeated execute. */
export function suggestCounterUtilities(payload: MatchPayload, roundIds?: number[]): PlacedUtility[] {
  const target = payload.match.opponent_team_id;
  const scope = new Set(targetRoundsFor(payload, roundIds).map((r) => r.round));
  const seqs = payload.sequences.filter(
    (s) => s.side === "attack" && s.team_id === target && s.phase === "execute" && scope.has(s.round),
  );
  if (!seqs.length) return [];
  const counts = new Map<string, number>();
  for (const s of seqs) counts.set(s.name, (counts.get(s.name) ?? 0) + 1);
  const topName = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0][0];
  const topSeq = seqs.find((s) => s.name === topName) ?? seqs[0];
  const pts: Point[] = topSeq.path.length >= 2 ? topSeq.path : [topSeq.casts[0], { x: topSeq.centroid_x, y: topSeq.centroid_y }];
  // Prefer the actual entry choke (lane flash) for the smoke and the site-pop
  // flash for the counter-flash; fall back to path fractions if unavailable.
  const laneFlash = topSeq.casts.find((c) => c.utility_type === "flash" && !/site/i.test(c.callout));
  const siteFlash = topSeq.casts.find((c) => c.utility_type === "flash" && /site/i.test(c.callout));
  const smoke = laneFlash ? { x: laneFlash.x, y: laneFlash.y } : pointAtFraction(pts, 0.34);
  const flash = siteFlash ? { x: siteFlash.x, y: siteFlash.y } : pointAtFraction(pts, 0.74);
  return [
    {
      id: "quick-smoke",
      type: "smoke",
      x: Math.round(smoke.x * 10) / 10,
      y: Math.round(smoke.y * 10) / 10,
      radius: 125,
      label: "Quick Smoke",
    },
    {
      id: "quick-flash",
      type: "flash",
      x: Math.round(flash.x * 10) / 10,
      y: Math.round(flash.y * 10) / 10,
      radius: 105,
      label: "Quick Counter-Flash",
    },
  ];
}
