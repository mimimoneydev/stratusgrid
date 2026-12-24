"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StratusMark, Wordmark } from "@/components/StratusMark";
import { getHealth, getMatch, getMatches } from "@/lib/api";
import { evaluateCounterStratClient, suggestCounterUtilities } from "@/lib/counterStrat";
import {
  AMBER,
  cn,
  EMERALD,
  endReasonLabel,
  fmtClock,
  fmtDiff,
  fmtMoney,
  focusOf,
  FOCUS_COLOR,
  groupSequences,
  OPP_COLOR,
  opponentOf,
  roundTypeLabel,
  teamShort,
  weaponShort,
} from "@/lib/analytics";
import { FALLBACK_MATCHES, FALLBACK_MATCH_LIST } from "@/lib/fallbackData";
import { ROLE_COLORS } from "@/lib/types";
import type { ExecuteSequence, MatchListItem, MatchPayload, PlacedUtility } from "@/lib/types";

function DossierMapSvg({ payload, sequences, utilities }: { payload: MatchPayload; sequences: ExecuteSequence[]; utilities: PlacedUtility[] }) {
  const map = payload.map;
  return (
    <svg viewBox="0 0 1000 1000" className="h-auto w-full rounded-lg border border-slate-300 bg-slate-100" role="img" aria-label={`${map.name} counter-strat blueprint`}>
      <rect x="0" y="0" width="1000" height="1000" fill="#F1F5F9" />
      <g opacity="0.45" stroke="#CBD5E1" strokeWidth="1">
        {Array.from({ length: 19 }, (_, i) => (
          <g key={i}>
            <line x1={(i + 1) * 50} y1="0" x2={(i + 1) * 50} y2="1000" />
            <line x1="0" y1={(i + 1) * 50} x2="1000" y2={(i + 1) * 50} />
          </g>
        ))}
      </g>
      {map.rooms.map((r) => (
        <rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} rx={9} fill={r.kind === "site" ? "#E2E8F0" : r.kind === "spawn" ? "#E8EEF5" : "#EDF2F7"} stroke="#CBD5E1" strokeWidth="1.5" />
      ))}
      {map.sites.map((s) => (
        <g key={s.id}>
          <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={10} fill="rgba(245,158,11,0.10)" stroke="#D97706" strokeWidth="2" strokeDasharray="10 7" />
          <text x={s.center.x} y={s.center.y + 22} textAnchor="middle" fontSize="72" fontWeight="800" fill="rgba(217,119,6,0.22)" fontFamily="Inter, sans-serif">{s.id}</text>
          <text x={s.x + 14} y={s.y + 28} fontSize="17" fontWeight="700" fill="#B45309" fontFamily="JetBrains Mono, monospace">{s.id}-SITE</text>
        </g>
      ))}
      {map.cover.map((c, i) => (
        <rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} rx={3} fill="#CBD5E1" stroke="#94A3B8" strokeWidth="1.4" />
      ))}
      {map.walls.map((w, i) => (
        <polyline key={i} points={w.points.map((p) => p.join(",")).join(" ")} fill="none" stroke={w.style === "outer" ? "#1E293B" : "#64748B"} strokeWidth={w.style === "outer" ? 6 : 3.5} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {map.callouts
        .filter((c) => c.kind !== "spawn" && c.kind !== "elevation")
        .map((c) => (
          <text key={c.id} x={c.x} y={c.y + 5} textAnchor="middle" fontSize={c.kind === "site" ? 0 : 17} fontWeight={c.kind === "lane" ? 700 : 500} fill="#64748B" fontFamily="JetBrains Mono, monospace" letterSpacing="1">
            {c.kind === "site" ? "" : c.name.toUpperCase()}
          </text>
        ))}
      {/* Opponent execute paths */}
      {sequences.map((s) => (
        <g key={s.id}>
          <polyline points={s.path.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#E11D48" strokeWidth="5" strokeDasharray="12 8" strokeLinecap="round" strokeLinejoin="round" opacity="0.5" />
          {s.casts.map((c, i) => (
            <g key={c.id}>
              <circle cx={c.x} cy={c.y} r="14" fill="#FFFFFF" stroke="#E11D48" strokeWidth="3" />
              <text x={c.x} y={c.y + 5} textAnchor="middle" fontSize="15" fontWeight="700" fill="#9F1239" fontFamily="JetBrains Mono, monospace">{i + 1}</text>
            </g>
          ))}
        </g>
      ))}
      {/* Suggested counter utility */}
      {utilities.map((u) => {
        const color = u.type === "smoke" ? "#0284C7" : "#D97706";
        const fill = u.type === "smoke" ? "rgba(2,132,199,0.16)" : "rgba(245,158,11,0.18)";
        return (
          <g key={u.id}>
            <circle cx={u.x} cy={u.y} r={u.radius} fill={fill} stroke={color} strokeWidth="6" strokeDasharray="16 10" />
            <rect x={u.x - 66} y={u.y - u.radius - 40} width="132" height="30" rx="8" fill="#0F172A" />
            <text x={u.x} y={u.y - u.radius - 20} textAnchor="middle" fontSize="16" fontWeight="700" fill="#F8FAFC" fontFamily="JetBrains Mono, monospace">{u.label.toUpperCase()}</text>
          </g>
        );
      })}
      <text x="24" y="972" fontSize="20" fontWeight="800" fill="#334155" fontFamily="Inter, sans-serif">{map.name.toUpperCase()} · {map.layout.toUpperCase()}</text>
      <text x="976" y="972" textAnchor="end" fontSize="15" fill="#64748B" fontFamily="JetBrains Mono, monospace">RED = OPP EXECUTE · BLUE/AMBER = COUNTER-STRAT</text>
    </svg>
  );
}

function Badge({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "cyan" | "rose" | "amber" | "emerald" | "violet" }) {
  const tones: Record<string, string> = {
    slate: "border-slate-300 bg-slate-100 text-slate-600",
    cyan: "border-sky-300 bg-sky-50 text-sky-700",
    rose: "border-rose-300 bg-rose-50 text-rose-700",
    amber: "border-amber-300 bg-amber-50 text-amber-700",
    emerald: "border-emerald-300 bg-emerald-50 text-emerald-700",
    violet: "border-violet-300 bg-violet-50 text-violet-700",
  };
  return <span className={cn("inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider", tones[tone])}>{children}</span>;
}

function DossierSectionTitle({ index, title, kicker }: { index: string; title: string; kicker?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between border-b-2 border-slate-900 pb-2">
      <div className="flex items-baseline gap-2.5">
        <span className="font-mono text-[11px] font-bold text-sky-700">{index}</span>
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">{title}</h2>
      </div>
      {kicker && <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-slate-500">{kicker}</span>}
    </div>
  );
}

export default function DossierPage() {
  const [payload, setPayload] = useState<MatchPayload | null>(null);
  const [matches, setMatches] = useState<MatchListItem[]>(FALLBACK_MATCH_LIST);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initRef = useRef(false);

  const loadMatch = useCallback(async (id: string, online: boolean) => {
    try {
      if (!online) throw new Error("offline");
      const p = await getMatch(id);
      setPayload(p);
      setError(null);
    } catch {
      const fb = FALLBACK_MATCHES[id] ?? FALLBACK_MATCHES[FALLBACK_MATCH_LIST[0]?.id ?? ""];
      if (fb) {
        setPayload(fb);
        setError(null);
      } else {
        setError("No dossier data is available for this match.");
      }
    }
  }, []);

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;
    (async () => {
      const requested = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("match") : null;
      try {
        const [h, m] = await Promise.all([getHealth(), getMatches()]);
        setConnected(Boolean(h?.status));
        setMatches(m.length ? m : FALLBACK_MATCH_LIST);
        const target = m.find((x) => x.id === requested) ?? m.find((x) => x.id === "c9-vs-neb-citadel") ?? m[0];
        if (target) await loadMatch(target.id, true);
        else throw new Error("empty");
      } catch {
        setConnected(false);
        setMatches(FALLBACK_MATCH_LIST);
        const target = FALLBACK_MATCHES[requested ?? ""] ? (requested as string) : FALLBACK_MATCH_LIST[0]?.id ?? "c9-vs-neb-citadel";
        await loadMatch(target, false);
      }
    })();
  }, [loadMatch]);

  const focus = payload ? focusOf(payload) : null;
  const opp = payload ? opponentOf(payload) : null;

  const derived = useMemo(() => {
    if (!payload || !focus || !opp) return null;
    const oppPatterns = groupSequences(payload.sequences.filter((s) => s.team_id === opp.id), "attack");
    const focusPatterns = groupSequences(payload.sequences.filter((s) => s.team_id === focus.id), "attack");
    const topPattern = oppPatterns[0];
    const topOppSeq = payload.sequences.filter((s) => s.team_id === opp.id && s.side === "attack" && s.phase === "execute" && (!topPattern || s.name === topPattern.name));
    const rotationOpp = payload.rotation.profiles.filter((p) => p.team_id === opp.id && p.rounds_evaluated > 0).sort((a, b) => b.over_rotation_rate - a.over_rotation_rate || b.avg_speed_px_s - a.avg_speed_px_s);
    const rotationFocus = payload.rotation.profiles.filter((p) => p.team_id === focus.id && p.rounds_evaluated > 0).sort((a, b) => b.over_rotation_rate - a.over_rotation_rate || b.avg_speed_px_s - a.avg_speed_px_s);
    const topOppRot = rotationOpp.find((p) => p.over_rotation_count > 0);
    const topFocusRot = rotationFocus.find((p) => p.over_rotation_count > 0);
    const snipers = payload.summary.player_stats.filter((s) => s.sniper_kills > 0).sort((a, b) => b.sniper_kills - a.sniper_kills);
    const firstDuels = payload.kills.filter((k) => k.first_duel);
    const c9Fd = firstDuels.filter((k) => k.killer_team_id === focus.id).length;
    const sniperKills = payload.sightlines.filter((k) => k.weapon_category === "Long-Range Sniper");
    const avgDuelDist = payload.sightlines.length ? Math.round(payload.sightlines.reduce((s, k) => s + k.distance, 0) / payload.sightlines.length) : 0;
    const tradedRate = payload.sightlines.length ? Math.round((payload.sightlines.filter((k) => k.traded).length / payload.sightlines.length) * 100) : 0;
    const notableDuels = [...payload.sightlines]
      .sort((a, b) => Number(b.first_duel) - Number(a.first_duel) || Number(b.weapon_category === "Long-Range Sniper") - Number(a.weapon_category === "Long-Range Sniper") || b.distance - a.distance)
      .slice(0, 8);
    const suggested = suggestCounterUtilities(payload);
    const blueprint = evaluateCounterStratClient(payload, suggested);
    const playerStats = payload.summary.player_stats;
    const c9Stats = playerStats.filter((s) => s.team_id === focus.id);
    const oppStats = playerStats.filter((s) => s.team_id === opp.id);
    const siteRows = payload.summary.site_split;
    return { oppPatterns, focusPatterns, topPattern, topOppSeq, rotationOpp, rotationFocus, topOppRot, topFocusRot, snipers, firstDuels, c9Fd, sniperKills, avgDuelDist, tradedRate, notableDuels, suggested, blueprint, c9Stats, oppStats, siteRows };
  }, [payload, focus, opp]);

  if (!payload || !focus || !opp || !derived) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-obsidian px-6 text-center">
        <StratusMark size={54} className="animate-pulse-dot" />
        <div className="text-[14px] font-semibold text-white">{error ?? "Compiling coach dossier…"}</div>
        <p className="max-w-[420px] text-[11.5px] leading-relaxed text-slate-500">Loading round evidence, execute patterns, sightlines and rotation profiles.</p>
        <Link href="/" className="btn mt-1">Back to war room</Link>
      </div>
    );
  }

  const s = payload.summary;
  const d = derived;
  const dateLabel = new Date(payload.match.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const topPattern = d.topPattern;
  const topSniper = d.snipers[0];
  const blueprint = d.blueprint;

  return (
    <div className="min-h-screen print-root">
      {/* Screen-only command bar */}
      <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-edge bg-[#080E1A]/90 px-4 backdrop-blur-xl">
        <Link href="/" className="transition-opacity hover:opacity-90">
          <Wordmark compact />
        </Link>
        <div className="hidden h-8 w-px bg-edge sm:block" />
        <div className="hidden sm:block">
          <div className="text-[12px] font-semibold text-white">Pre-Match Coach Dossier</div>
          <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-slate-500">Print-ready · one-page-per-section layout</div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden items-center gap-1 rounded-lg border border-edge-2 bg-[#0B1424] p-1 md:flex">
            {matches.slice(0, 5).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => void loadMatch(m.id, connected)}
                className={cn(
                  "rounded-md px-2.5 py-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider transition-colors",
                  payload.match.id === m.id ? "bg-cyan/20 text-cyan-soft" : "text-slate-500 hover:text-slate-300",
                )}
              >
                {m.map_name}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => window.print()} className="btn-primary h-9">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4.5 5.5V2h7v3.5M4.5 11.5H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1h-1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="4.5" y="9.5" width="7" height="4.5" rx="0.8" stroke="currentColor" strokeWidth="1.4" />
            </svg>
            Print / Save PDF
          </button>
          <Link href="/" className="btn-ghost h-9">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9.5 3 4.5 8l5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            War Room
          </Link>
        </div>
      </header>

      <div className="no-print mx-auto flex max-w-[1080px] items-center justify-between px-4 pb-1 pt-5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-slate-500">
        <span>{connected ? "Engine synced · DuckDB evidence" : "Offline snapshot · embedded telemetry"}</span>
        <span>Print hint: A4 portrait · background graphics on</span>
      </div>

      <article className="dossier-sheet mx-auto my-4 max-w-[1040px] overflow-hidden rounded-2xl shadow-[0_30px_80px_rgba(0,0,0,.55)]">
        {/* Cover band */}
        <div className="relative overflow-hidden bg-[#0B1424] px-9 pb-7 pt-7 text-white">
          <div className="pointer-events-none absolute inset-0 opacity-[0.18]" style={{ backgroundImage: "linear-gradient(rgba(56,189,248,.35) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,.35) 1px, transparent 1px)", backgroundSize: "32px 32px" }} />
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-cyan/20 blur-3xl" />
          <div className="relative flex items-start justify-between gap-6">
            <div className="flex items-center gap-3.5">
              <StratusMark size={46} />
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[21px] font-extrabold tracking-[0.14em] text-white">STRATUS</span>
                  <span className="text-[21px] font-extrabold tracking-[0.14em] text-cyan-soft">GRID</span>
                </div>
                <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.2em] text-slate-400">Tactical Telemetry &amp; Counter-Strat War Room</div>
              </div>
            </div>
            <div className="text-right">
              <div className="inline-flex items-center gap-2 rounded-md border border-cyan/40 bg-cyan/10 px-2.5 py-1 font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-cyan-soft">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan" /> Pre-Match Coach Dossier
              </div>
              <div className="mt-2 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">Prepared for {focus.name} coaching staff</div>
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-500">{dateLabel} · Patch {payload.match.patch}</div>
            </div>
          </div>

          <div className="relative mt-7 flex items-end justify-between gap-6">
            <div>
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-300">{payload.map.tagline} · original vector floorplan</div>
              <h1 className="mt-1.5 text-[46px] font-black leading-none tracking-tight text-white">{payload.map.name}</h1>
              <div className="mt-2 text-[12px] text-slate-300">{payload.match.tournament} <span className="text-slate-600">·</span> {payload.match.stage} <span className="text-slate-600">·</span> {payload.match.source_label}</div>
            </div>
            <div className="shrink-0 rounded-xl border border-white/15 bg-white/[0.05] px-5 py-3 text-right backdrop-blur">
              <div className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-slate-400">Final score · {payload.match.round_count} rounds</div>
              <div className="mt-1 flex items-baseline justify-end gap-2">
                <span className="text-[13px] font-bold text-cyan-soft">{focus.short}</span>
                <span className="font-mono text-[34px] font-semibold leading-none text-white">{s.c9_score}</span>
                <span className="text-slate-500">—</span>
                <span className="font-mono text-[34px] font-semibold leading-none text-white">{s.opp_score}</span>
                <span className="text-[13px] font-bold text-rose-400">{opp.short}</span>
              </div>
              <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.12em] text-slate-400">{payload.match.teams.find((t) => t.id === focus.id)?.name} vs {payload.match.teams.find((t) => t.id === opp.id)?.name}</div>
            </div>
          </div>
        </div>
        <div className="h-1 w-full bg-gradient-to-r from-cyan via-cyan-soft to-rose-500" />

        <div className="space-y-8 px-9 py-8">
          {/* Executive summary */}
          <section>
            <DossierSectionTitle index="01" title="Executive Brief" kicker="What wins this map" />
            <div className="grid grid-cols-[1.25fr_1fr] gap-5">
              <div className="space-y-2.5 text-[12.5px] leading-relaxed text-slate-700">
                <p>
                  <strong className="text-slate-900">{focus.name} edged {opp.name} {s.c9_score}–{s.opp_score}</strong> on {payload.map.name}, attacking at <strong>{Math.round(s.c9_attack_win_rate * 100)}%</strong> and defending at <strong>{Math.round(s.c9_defense_win_rate * 100)}%</strong>. The round sample planted on <strong>{Math.round(s.plant_rate * 100)}%</strong> of rounds with an average plant at <strong>{s.avg_plant_time?.toFixed(1) ?? "—"}s</strong>, and {focus.short} claimed <strong>{s.c9_first_duel_wins} of {s.first_duels}</strong> opening duels.
                </p>
                {topPattern && (
                  <p>
                    <strong className="text-slate-900">Signature {opp.name} execute:</strong> <span className="rounded bg-amber-50 px-1 py-0.5 font-mono text-[11px] text-amber-800">{topPattern.name}</span> — called <strong>{topPattern.times}×</strong> on {topPattern.site}-Site (Rounds {topPattern.rounds.join(", ")}), with the utility window opening at <strong>{Math.round(topPattern.avgStart)}s</strong> on average ({topPattern.avgCasts.toFixed(1)} casts per execute).
                  </p>
                )}
                {topSniper && (
                  <p>
                    <strong className="text-slate-900">Sniper threat:</strong> {topSniper.name} ({topSniper.team_short}) leads the long-range column with <strong>{topSniper.sniper_kills} sniper kills</strong> and {topSniper.first_kills} opening kills. Across all {payload.sightlines.length} tracked angles, average engagement distance is <strong>{d.avgDuelDist}px</strong> and only <strong>{d.tradedRate}%</strong> of opening deaths are traded inside 180px / 3.5s.
                  </p>
                )}
                {d.topOppRot && (
                  <p>
                    <strong className="text-slate-900">Rotation leak to attack:</strong> {d.topOppRot.player_name} ({opp.short}) is flagged <strong>{d.topOppRot.over_rotation_count}×</strong> in {d.topOppRot.rounds_evaluated} evaluated rotations at <strong>{Math.round(d.topOppRot.avg_speed_px_s)} px/s</strong> (threshold {payload.rotation.threshold_px_s} px/s), leaving the opposite site anchor early after first utility.
                  </p>
                )}
                {d.topFocusRot && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11.5px] text-rose-900">
                    <strong>Self-scout warning:</strong> {d.topFocusRot.player_name} ({focus.short}) is also flagged {d.topFocusRot.over_rotation_count}× in {d.topFocusRot.rounds_evaluated} evaluated rotations at {Math.round(d.topFocusRot.avg_speed_px_s)} px/s. Tighten the trigger rule or hold the anchor until the hit is confirmed by a second utility cue.
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">Round sample · key numbers</div>
                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
                  {[
                    { k: "First duels", v: `${s.c9_first_duel_wins}–${s.first_duels - s.c9_first_duel_wins}`, s: `${focus.short} vs ${opp.short}` },
                    { k: "Sniper kills", v: `${s.c9_sniper_kills}–${s.opp_sniper_kills}`, s: "long-range duels" },
                    { k: "Traded kills", v: `${Math.round(s.traded_kill_rate * 100)}%`, s: "of all deaths" },
                    { k: "Execute sequences", v: `${s.attack_execute_sequences}`, s: `of ${s.execute_sequences} clusters` },
                    { k: "Plant rate", v: `${Math.round(s.plant_rate * 100)}%`, s: `avg ${s.avg_plant_time?.toFixed(1) ?? "—"}s` },
                    { k: "Total kills", v: `${s.total_kills}`, s: `${s.total_utility_casts} utility casts` },
                  ].map((x) => (
                    <div key={x.k}>
                      <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-slate-500">{x.k}</div>
                      <div className="font-mono text-[20px] font-semibold leading-tight text-slate-900">{x.v}</div>
                      <div className="text-[9.5px] text-slate-500">{x.s}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Win conditions */}
          <section>
            <DossierSectionTitle index="02" title="Three Win Conditions" kicker="Actionable game plan" />
            <div className="grid grid-cols-3 gap-3">
              {[
                {
                  n: "A",
                  tone: "amber",
                  title: "Break the signature execute",
                  body: topPattern
                    ? `Pre-place a Defensive Smoke at the entry choke of "${topPattern.name}" (${topPattern.site}-Site, avg window ${Math.round(topPattern.avgStart)}s). Layer a Counter-Flash at the site pop to blind the entry pair. Projected disruption: ${blueprint.score.toFixed(0)}% (Grade ${blueprint.grade}).`
                    : "No repeated execute pattern cleared the cluster threshold; keep default site utility and react to the first recon.",
                },
                {
                  n: "B",
                  tone: "rose",
                  title: "Deny the opening sightline",
                  body: topSniper
                    ? `${topSniper.name}'s ${topSniper.sniper_kills} sniper kills anchor the long-range threat. Break the angle with recon + entry flash before crossing, and send a trade partner within 180px — ${Math.max(0, 100 - d.tradedRate)}% of tracked opening deaths went untraded.`
                    : "No sniper kill was recorded in the sample; still respect default Heaven angles with a recon before entry.",
                },
                {
                  n: "C",
                  tone: "emerald",
                  title: d.topOppRot ? "Punish the early rotator" : "Hold anchor discipline",
                  body: d.topOppRot
                    ? `When you hit ${d.topOppRot.anchor_site === "A" ? "B" : "A"}-Site, ${d.topOppRot.player_name} vacates the ${d.topOppRot.anchor_site} anchor at ${Math.round(d.topOppRot.avg_speed_px_s)} px/s. Hold a late lurk or split toward ${d.topOppRot.anchor_site}-Site after the first utility to convert the over-rotation.`
                    : "Opponent anchors stayed below the 55 px/s threshold; use late-round map control rather than relying on rotation mistakes.",
                },
              ].map((card) => (
                <div key={card.n} className="print-avoid-break rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                  <div className="flex items-center gap-2">
                    <span className={cn("flex h-6 w-6 items-center justify-center rounded-md font-mono text-[11px] font-bold", card.tone === "amber" ? "bg-amber-100 text-amber-800" : card.tone === "rose" ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700")}>{card.n}</span>
                    <div className="text-[12.5px] font-bold text-slate-900">{card.title}</div>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-600">{card.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Execute tendencies */}
          <section className="print-avoid-break">
            <DossierSectionTitle index="03" title={`${opp.name} Execute Tendencies`} kicker="4.0s / 220px clustered choreography" />
            <div className="grid grid-cols-[1.55fr_1fr] gap-5">
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-[10.5px]">
                  <thead className="bg-slate-900 text-[8.5px] uppercase tracking-[0.12em] text-slate-200">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Execute pattern</th>
                      <th className="px-2 py-2 text-center font-semibold">Site</th>
                      <th className="px-2 py-2 text-center font-semibold">×</th>
                      <th className="px-2 py-2 font-semibold">Rounds</th>
                      <th className="px-2 py-2 text-right font-semibold">Window</th>
                      <th className="px-3 py-2 text-right font-semibold">Casts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.oppPatterns.slice(0, 6).map((p, i) => (
                      <tr key={p.name} className={cn("border-t border-slate-200", i % 2 === 1 && "bg-slate-50")}>
                        <td className="px-3 py-2 font-medium leading-snug text-slate-800">
                          {p.name} {p.plantLinked && <span className="ml-1 rounded bg-amber-100 px-1 py-0.5 font-mono text-[8px] font-bold text-amber-800">PLANT</span>}
                        </td>
                        <td className="px-2 py-2 text-center font-mono font-bold text-amber-700">{p.site}</td>
                        <td className="px-2 py-2 text-center font-mono font-bold text-slate-900">{p.times}</td>
                        <td className="px-2 py-2 font-mono text-[9.5px] text-slate-600">{p.rounds.join(", ")}</td>
                        <td className="px-2 py-2 text-right font-mono text-slate-700">{Math.round(p.avgStart)}s</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-700">{p.avgCasts.toFixed(1)}</td>
                      </tr>
                    ))}
                    {d.oppPatterns.length === 0 && (
                      <tr><td colSpan={6} className="px-3 py-4 text-center text-slate-500">No clustered attacker executes in this sample.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">Site pressure</div>
                  {d.siteRows.map((row) => (
                    <div key={row.site} className="mt-2.5">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="font-semibold text-slate-800">{row.site}-Site</span>
                        <span className="font-mono text-[9.5px] text-slate-500">{row.rounds} rounds · plant {Math.round(row.plant_rate * 100)}%</span>
                      </div>
                      <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full bg-sky-600" style={{ width: `${(row.c9_attack_wins / Math.max(1, row.c9_attack_rounds)) * 100}%` }} title={`C9 attack ${row.c9_attack_wins}/${row.c9_attack_rounds}`} />
                        <div className="h-full bg-rose-400" style={{ width: `${((row.c9_attack_rounds - row.c9_attack_wins) / Math.max(1, row.c9_attack_rounds)) * 100}%` }} />
                      </div>
                      <div className="mt-1 flex justify-between font-mono text-[8.5px] text-slate-500">
                        <span>C9 attack {row.c9_attack_wins}/{row.c9_attack_rounds}</span>
                        <span>C9 defense {row.c9_defense_wins}/{row.c9_defense_rounds}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">{focus.name} attack reference</div>
                  <div className="mt-2 space-y-1.5">
                    {d.focusPatterns.slice(0, 3).map((p) => (
                      <div key={p.name} className="text-[10px] leading-snug text-slate-600">
                        <span className="font-mono font-bold text-sky-700">{p.times}×</span> {p.name} <span className="text-slate-400">({p.site}-Site · {p.rounds.join(", ")})</span>
                      </div>
                    ))}
                    {d.focusPatterns.length === 0 && <div className="text-[10px] text-slate-500">No clustered Cloud9 executes.</div>}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Counter-strat blueprint */}
          <section className="print-avoid-break">
            <DossierSectionTitle index="04" title="Counter-Strat Blueprint" kicker={`Projected disruption ${blueprint.score.toFixed(0)}% · Grade ${blueprint.grade}`} />
            <div className="grid grid-cols-[1fr_1fr] gap-5">
              <div>
                <DossierMapSvg payload={payload} sequences={d.topOppSeq.slice(0, 6)} utilities={d.suggested} />
                <div className="mt-1.5 flex items-center justify-between font-mono text-[8.5px] uppercase tracking-[0.1em] text-slate-500">
                  <span>Fig. 1 — {payload.map.name} counter-strat overlay</span>
                  <span>{d.suggested.length} utilities · {blueprint.affected_sequences.length} sequences cut</span>
                </div>
              </div>
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-white">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-slate-400">Recommended defensive layer</div>
                      <div className="mt-1 text-[15px] font-bold leading-snug">{blueprint.headline}</div>
                    </div>
                    <div className="flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full border-4" style={{ borderColor: blueprint.score >= 70 ? EMERALD : blueprint.score >= 40 ? AMBER : OPP_COLOR }}>
                      <span className="font-mono text-[18px] font-bold">{blueprint.grade}</span>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-center">
                    <div><div className="font-mono text-[17px] font-semibold text-amber-300">{blueprint.breakdown.execute_disruption.toFixed(0)}%</div><div className="font-mono text-[8px] uppercase tracking-wider text-slate-400">Execute cut</div></div>
                    <div><div className="font-mono text-[17px] font-semibold text-rose-300">{blueprint.breakdown.sightline_denial.toFixed(0)}%</div><div className="font-mono text-[8px] uppercase tracking-wider text-slate-400">Sightline denial</div></div>
                    <div><div className="font-mono text-[17px] font-semibold text-emerald-300">{blueprint.breakdown.round_coverage.toFixed(0)}%</div><div className="font-mono text-[8px] uppercase tracking-wider text-slate-400">Round coverage</div></div>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">Placement sheet</div>
                  <div className="mt-2 space-y-2">
                    {blueprint.utilities.map((u) => (
                      <div key={u.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                        <div>
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                            <span className={cn("h-2 w-2 rounded-full", u.type === "smoke" ? "bg-sky-600" : "bg-amber-500")} />
                            {payload.map.callouts.reduce((best, c) => (Math.hypot(c.x - u.x, c.y - u.y) < Math.hypot(best.x - u.x, best.y - u.y) ? c : best), payload.map.callouts[0]).name} · {u.type === "smoke" ? "Defensive Smoke" : "Counter-Flash"}
                          </div>
                          <div className="mt-0.5 font-mono text-[9px] text-slate-500">x={u.x.toFixed(0)} y={u.y.toFixed(0)} · r={u.radius}px · cuts {u.sequences_intersected} seq / {u.sightlines_intersected} angles</div>
                        </div>
                        <div className="shrink-0 text-right font-mono text-[9px] text-slate-600">
                          <div>EXEC {u.execute_disruption.toFixed(0)}%</div>
                          <div>SIGHT {u.sightline_denial.toFixed(0)}%</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">Coaching readout</div>
                  <ol className="mt-2 space-y-1.5">
                    {blueprint.recommendations.slice(0, 3).map((r, i) => (
                      <li key={i} className="flex gap-2 text-[10.5px] leading-relaxed text-slate-700">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-slate-900 font-mono text-[8px] font-bold text-white">{i + 1}</span>
                        {r}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </section>

          {/* Sightline matrix */}
          <section className="print-avoid-break">
            <DossierSectionTitle index="05" title="Sightline & Opening Duel Matrix" kicker="First duels · sniper angles · trade spacing" />
            <div className="grid grid-cols-4 gap-3">
              {[
                { k: "First-duel split", v: `${s.c9_first_duel_wins}–${s.first_duels - s.c9_first_duel_wins}`, s: `${focus.short} vs ${opp.short}` },
                { k: "Sniper kills", v: `${s.c9_sniper_kills}–${s.opp_sniper_kills}`, s: "C9 vs opponent" },
                { k: "Avg engagement", v: `${d.avgDuelDist}px`, s: `${payload.sightlines.length} tracked angles` },
                { k: "Traded opening deaths", v: `${d.tradedRate}%`, s: "mate ≤180px · ≤3.5s" },
              ].map((x) => (
                <div key={x.k} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-slate-500">{x.k}</div>
                  <div className="mt-0.5 font-mono text-[21px] font-semibold leading-tight text-slate-900">{x.v}</div>
                  <div className="text-[9.5px] text-slate-500">{x.s}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-[1fr_1.45fr] gap-4">
              <div className="space-y-2">
                {d.snipers.slice(0, 3).map((sn) => (
                  <div key={sn.player_id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-bold text-white" style={{ backgroundColor: sn.team_id === focus.id ? "#0284C7" : "#E11D48" }}>{sn.name.slice(0, 2).toUpperCase()}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11.5px] font-bold text-slate-900">{sn.name} <span className="font-normal text-slate-500">· {sn.team_short} · {sn.role}</span></div>
                      <div className="font-mono text-[9px] text-slate-500">{sn.kills}/{sn.deaths} K/D · {sn.first_kills} opening kills · {sn.kast_pct.toFixed(0)}% KAST</div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-[17px] font-bold text-amber-700">{sn.sniper_kills}</div>
                      <div className="font-mono text-[8px] uppercase tracking-wider text-slate-500">sniper K</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-[10px]">
                  <thead className="bg-slate-100 text-[8.5px] uppercase tracking-[0.12em] text-slate-600">
                    <tr><th className="px-3 py-1.5">Round</th><th className="px-2 py-1.5">Duel</th><th className="px-2 py-1.5">Weapon</th><th className="px-2 py-1.5 text-right">Dist.</th><th className="px-3 py-1.5 text-right">Trade</th></tr>
                  </thead>
                  <tbody>
                    {d.notableDuels.map((k) => (
                      <tr key={k.id} className="border-t border-slate-200">
                        <td className="px-3 py-1.5 font-mono text-slate-600">R{k.round} · {fmtClock(k.t)}</td>
                        <td className="px-2 py-1.5 text-slate-800"><strong>{k.killer_name}</strong> <span className="text-slate-400">→</span> {k.victim_name} <span className="text-slate-400">· {k.callout}</span></td>
                        <td className="px-2 py-1.5 font-mono text-[9px] text-slate-600">{k.weapon}</td>
                        <td className="px-2 py-1.5 text-right font-mono text-slate-700">{Math.round(k.distance)}px</td>
                        <td className="px-3 py-1.5 text-right">{k.traded ? <Badge tone="emerald">traded</Badge> : <Badge>spacing {Math.round(k.trade_spacing_score)}</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Rotation & anchors */}
          <section className="print-avoid-break">
            <DossierSectionTitle index="06" title="Rotation Velocity & Anchor Discipline" kicker={`6.0s window after first opposite-site trigger · threshold ${payload.rotation.threshold_px_s} px/s`} />
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left text-[10.5px]">
                <thead className="bg-slate-900 text-[8.5px] uppercase tracking-[0.12em] text-slate-200">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Defender</th>
                    <th className="px-2 py-2 font-semibold">Team · anchor</th>
                    <th className="px-2 py-2 font-semibold">Verdict</th>
                    <th className="px-2 py-2 text-right font-semibold">Rounds</th>
                    <th className="px-2 py-2 text-right font-semibold">Avg speed</th>
                    <th className="px-2 py-2 text-right font-semibold">Peak</th>
                    <th className="px-2 py-2 text-right font-semibold">Over-rot.</th>
                    <th className="px-3 py-2 text-right font-semibold">Reaction</th>
                  </tr>
                </thead>
                <tbody>
                  {[...d.rotationOpp, ...d.rotationFocus].map((p, i) => {
                    const tone = p.label === "Early Rotator" ? "rose" : p.label === "Aggressive Rotator" ? "amber" : p.label === "Sniper Anchor" ? "violet" : p.label === "Mid Flex" ? "cyan" : "emerald";
                    return (
                      <tr key={p.player_id} className={cn("border-t border-slate-200", i % 2 === 1 && "bg-slate-50")}>
                        <td className="px-3 py-1.5 font-semibold text-slate-800">{p.player_name} <span className="font-normal text-slate-500">· {p.role}</span></td>
                        <td className="px-2 py-1.5 font-mono text-[9.5px] text-slate-600">{teamShort(payload, p.team_id)} · {p.anchor_site}</td>
                        <td className="px-2 py-1.5"><Badge tone={tone as "rose" | "amber" | "violet" | "cyan" | "emerald"}>{p.label}</Badge></td>
                        <td className="px-2 py-1.5 text-right font-mono text-slate-700">{p.rounds_evaluated}</td>
                        <td className="px-2 py-1.5 text-right font-mono font-semibold text-slate-900">{p.rounds_evaluated ? `${Math.round(p.avg_speed_px_s)} px/s` : "—"}</td>
                        <td className="px-2 py-1.5 text-right font-mono text-slate-700">{p.rounds_evaluated ? `${Math.round(p.max_speed_px_s)} px/s` : "—"}</td>
                        <td className={cn("px-2 py-1.5 text-right font-mono font-semibold", p.over_rotation_count > 0 ? "text-rose-700" : "text-slate-500")}>{p.over_rotation_count}/{p.rounds_evaluated}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-600">{p.avg_reaction_time != null ? `${p.avg_reaction_time.toFixed(1)}s` : "holds"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Player scouting board */}
          <section className="print-avoid-break">
            <DossierSectionTitle index="07" title="Player Scouting Board" kicker="Impact index, opening duels & KAST" />
            <div className="grid grid-cols-2 gap-4">
              {[
                { label: `${focus.name} · ${focus.short}`, rows: d.c9Stats, tone: "sky" },
                { label: `${opp.name} · ${opp.short}`, rows: d.oppStats, tone: "rose" },
              ].map((group) => (
                <div key={group.label} className="overflow-hidden rounded-xl border border-slate-200">
                  <div className={cn("px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-white", group.tone === "sky" ? "bg-sky-700" : "bg-rose-700")}>{group.label}</div>
                  <table className="w-full text-left text-[10px]">
                    <thead className="bg-slate-100 text-[8px] uppercase tracking-[0.1em] text-slate-500">
                      <tr><th className="px-3 py-1.5">Player</th><th className="px-2 py-1.5">Role · Agent</th><th className="px-2 py-1.5 text-right">Rating</th><th className="px-2 py-1.5 text-right">K/D</th><th className="px-2 py-1.5 text-right">FK</th><th className="px-2 py-1.5 text-right">SNP</th><th className="px-3 py-1.5 text-right">KAST</th></tr>
                    </thead>
                    <tbody>
                      {group.rows.map((p, i) => (
                        <tr key={p.player_id} className={cn("border-t border-slate-200", i === 0 && "bg-amber-50/60")}>
                          <td className="px-3 py-1.5 font-bold text-slate-900">{p.name}</td>
                          <td className="px-2 py-1.5 text-[9.5px] text-slate-600"><span style={{ color: ROLE_COLORS[p.role] }}>●</span> {p.role} · {p.agent}</td>
                          <td className="px-2 py-1.5 text-right font-mono font-bold text-slate-900">{p.rating.toFixed(2)}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-slate-700">{p.kills}/{p.deaths}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-slate-700">{p.first_kills}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-slate-700">{p.sniper_kills}</td>
                          <td className="px-3 py-1.5 text-right font-mono text-slate-700">{p.kast_pct.toFixed(0)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </section>

          {/* Round appendix */}
          <section className="print-avoid-break">
            <DossierSectionTitle index="08" title="Round-by-Round Appendix" kicker="Full 24-round evidence trail" />
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left text-[9.5px]">
                <thead className="bg-slate-900 text-[8px] uppercase tracking-[0.1em] text-slate-200">
                  <tr>
                    <th className="px-2.5 py-1.5">R</th><th className="px-2 py-1.5">C9 side</th><th className="px-2 py-1.5">Buy (C9 vs OPP)</th><th className="px-2 py-1.5 text-right">Diff</th><th className="px-2 py-1.5 text-center">Site</th><th className="px-2 py-1.5">Result</th><th className="px-2 py-1.5">End</th><th className="px-2 py-1.5 text-right">Plant</th><th className="px-2 py-1.5">MVP</th><th className="px-2.5 py-1.5 text-right">Win prob</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.rounds.map((r, i) => (
                    <tr key={r.round} className={cn("border-t border-slate-200", i % 2 === 1 && "bg-slate-50")}>
                      <td className="px-2.5 py-1.5 font-mono font-bold text-slate-900">R{String(r.round).padStart(2, "0")}</td>
                      <td className="px-2 py-1.5 text-slate-600">{r.c9_side === "attack" ? "Attack" : "Defense"}</td>
                      <td className="px-2 py-1.5 text-slate-700">{r.buy_tier_c9} <span className="text-slate-400">vs</span> {r.buy_tier_opp} <span className="font-mono text-[8.5px] text-slate-400">({fmtMoney(r.loadout_c9)} / {fmtMoney(r.loadout_opp)})</span></td>
                      <td className={cn("px-2 py-1.5 text-right font-mono font-semibold", r.buy_diff_c9 > 0 ? "text-emerald-700" : r.buy_diff_c9 < 0 ? "text-rose-700" : "text-slate-500")}>{fmtDiff(r.buy_diff_c9)}</td>
                      <td className="px-2 py-1.5 text-center font-mono font-bold text-amber-700">{r.site ?? "—"}</td>
                      <td className="px-2 py-1.5"><span className={cn("font-mono font-bold", r.c9_won ? "text-sky-700" : "text-rose-700")}>{r.c9_won ? `${focus.short} W` : `${opp.short} W`}</span> <span className="font-mono text-slate-500">{r.score_c9}–{r.score_opp}</span></td>
                      <td className="px-2 py-1.5 text-slate-600">{endReasonLabel(r.end_reason)} <span className="font-mono text-[8.5px] text-slate-400">· {roundTypeLabel(r.round_type)}</span></td>
                      <td className="px-2 py-1.5 text-right font-mono text-slate-700">{r.planted && r.plant_time != null ? fmtClock(r.plant_time) : "—"}</td>
                      <td className="px-2 py-1.5 text-slate-700">{r.mvp_name} <span className="text-slate-400">({r.mvp_agent})</span></td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-slate-600">{Math.round(r.win_prob_post * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <footer className="flex items-center justify-between border-t border-slate-200 pt-3 font-mono text-[8.5px] uppercase tracking-[0.12em] text-slate-500">
            <span>StratusGrid · {payload.match.tournament} · {payload.match.date}</span>
            <span>Deterministic 24-round scrim / uploaded GRID JSONL · Original IP only · No third-party assets</span>
          </footer>
        </div>
      </article>

      <div className="no-print h-8" />
    </div>
  );
}
