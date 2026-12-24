"use client";

import { useMemo, useState } from "react";
import type {
  CounterStratResponse,
  CounterToolType,
  ExecuteSequence,
  FilterState,
  InspectorTab,
  KillEvent,
  MapDefinition,
  MatchPayload,
  PlacedUtility,
  RoundSummary,
} from "@/lib/types";
import { ROLE_COLORS } from "@/lib/types";
import {
  AMBER,
  buildRoundFeed,
  cn,
  EMERALD,
  endReasonLabel,
  fmtClock,
  fmtClockShort,
  fmtDiff,
  fmtMoney,
  focusOf,
  OPP_COLOR,
  opponentOf,
  roundTypeLabel,
  teamColor,
  teamName,
  teamShort,
  weaponShort,
} from "@/lib/analytics";
import { WinProbChart } from "@/components/analyst/WinProbChart";
import { AiCoachChat } from "@/components/analyst/AiCoachChat";
import { RoleIcon } from "@/components/RoleIcon";

interface Props {
  payload: MatchPayload;
  selectedRound: RoundSummary;
  filteredRounds: RoundSummary[];
  filters: FilterState;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  selectedSequenceId: string | null;
  onSelectSequence: (id: string, t?: number) => void;
  onJump: (round: number, t?: number | null) => void;
  onSeek: (t: number) => void;
  counterResult: CounterStratResponse | null;
  counterSource: "engine" | "local";
  counterScopeRoundIds: number[];
  placedUtilities: PlacedUtility[];
  counterTool: CounterToolType | null;
  counterRadius: number;
  onCounterToolChange: (tool: CounterToolType | null) => void;
  onCounterRadiusChange: (r: number) => void;
  onRemoveUtility: (id: string) => void;
  onClearUtilities: () => void;
  onQuickSetup: () => void;
  connected: boolean;
}

const TABS: { key: InspectorTab; label: string; title: string; icon: React.ReactNode }[] = [
  {
    key: "overview",
    label: "Overview",
    title: "Round overview, win probability and event story",
    icon: (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
        <rect x="9" y="2" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
        <rect x="2" y="9" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
        <rect x="9" y="9" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    ),
  },
  {
    key: "sightlines",
    label: "Duels",
    title: "First-duel & sniper sightline matrix + rotation discipline",
    icon: (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="8" cy="8" r="1.4" fill="currentColor" />
        <path d="M8 1v3M8 12v3M1 8h3M12 8h3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    key: "combos",
    label: "Combos",
    title: "Utility execute choreography — 4s / 220px clusters",
    icon: (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 1.8 13.4 4.9v6.2L8 14.2 2.6 11.1V4.9L8 1.8Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        <circle cx="8" cy="8" r="2" fill="currentColor" />
      </svg>
    ),
  },
  {
    key: "counter",
    label: "Counter",
    title: "What-If counter-strat evaluator",
    icon: (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 1.8 13 3.8v3.7c0 3-2.1 5.2-5 6.5-2.9-1.3-5-3.5-5-6.5V3.8L8 1.8Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="m5.8 8 1.6 1.6 3-3.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "ai",
    label: "AI",
    title: "Grounded telemetry analyst",
    icon: (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 1.6 9.5 6l4.4 1.5L9.5 9 8 13.4 6.5 9 2.1 7.5 6.5 6 8 1.6Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M12.8 10.6 13.4 12l1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z" fill="currentColor" />
      </svg>
    ),
  },
];

function nearestCalloutName(map: MapDefinition, x: number, y: number): string {
  let best = map.callouts[0];
  let bestD = Infinity;
  for (const c of map.callouts) {
    const d = Math.hypot(c.x - x, c.y - y);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best?.name ?? "Map";
}

function ScopeToggle({ scope, onChange, roundLabel }: { scope: "round" | "slice"; onChange: (s: "round" | "slice") => void; roundLabel: string }) {
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-edge-2/80 bg-[#070D18]/80 p-0.5">
      {(["round", "slice"] as const).map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onChange(s)}
          className={cn(
            "rounded-md px-2 py-1 font-mono text-[8.5px] font-semibold uppercase tracking-[0.08em] transition-colors",
            scope === s ? "bg-cyan/20 text-cyan-soft" : "text-slate-500 hover:text-slate-300",
          )}
        >
          {s === "round" ? roundLabel : "Filtered"}
        </button>
      ))}
    </div>
  );
}

function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <span className="label-caps !text-slate-400">{children}</span>
      {right}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                   */
/* -------------------------------------------------------------------------- */

function OverviewTab({ payload, round, onSeek, onJump }: { payload: MatchPayload; round: RoundSummary; onSeek: (t: number) => void; onJump: (round: number, t?: number | null) => void }) {
  const focus = focusOf(payload);
  const opp = opponentOf(payload);
  const feed = useMemo(() => buildRoundFeed(payload, round), [payload, round]);
  const totalLoadout = Math.max(1, round.loadout_c9 + round.loadout_opp);
  const c9Share = (round.loadout_c9 / totalLoadout) * 100;
  const firstKiller = payload.match.players.find((p) => p.id === round.first_blood_killer_id);
  const metrics = [
    {
      label: "First blood",
      value: round.first_blood_killer_id ? `${firstKiller?.name ?? round.first_blood_killer_id}` : "—",
      sub: round.first_blood_time != null ? `${fmtClock(round.first_blood_time)} · ${teamShort(payload, round.first_blood_team_id)}` : "no opening kill",
      color: round.first_blood_team_id === focus.id ? "#38C8FF" : OPP_COLOR,
    },
    { label: "Trades", value: String(round.trades), sub: `${round.trades} traded death${round.trades === 1 ? "" : "s"}`, color: round.trades > 0 ? EMERALD : "#94A3B8" },
    { label: "Utility casts", value: String(round.utility_casts), sub: `${payload.sequences.filter((s) => s.round === round.round).length} clustered sequence(s)`, color: AMBER },
    {
      label: "Plant",
      value: round.planted && round.plant_time != null ? fmtClock(round.plant_time) : "No plant",
      sub: round.planted ? `${round.site ?? "?"}-Site · ${endReasonLabel(round.end_reason)}` : endReasonLabel(round.end_reason),
      color: round.planted ? AMBER : "#94A3B8",
    },
    { label: "Round length", value: fmtClock(round.round_end_time), sub: `${roundTypeLabel(round.round_type)} · ${round.c9_side === "attack" ? "C9 attack" : "C9 defense"}`, color: "#94A3B8" },
    { label: "Round MVP", value: round.mvp_name, sub: `${round.mvp_role} · ${round.mvp_agent}${round.clutch ? " · clutch" : ""}`, color: round.mvp_team_id === focus.id ? "#38C8FF" : OPP_COLOR },
  ];

  return (
    <div className="space-y-3.5">
      {/* Round hero */}
      <div className="glass-inset overflow-hidden rounded-xl">
        <div className="flex items-center justify-between border-b border-edge/70 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="mono text-[13px] font-bold tracking-wide text-amber-soft">ROUND {String(round.round).padStart(2, "0")}</span>
            <span className="chip !border-edge-2 !bg-[#0A1220] !px-1.5 !py-0.5 !text-[8.5px] !text-slate-400">{roundTypeLabel(round.round_type)}</span>
            {round.site && <span className="flex h-[18px] w-[18px] items-center justify-center rounded border border-amber/40 bg-amber/10 font-mono text-[9px] font-bold text-amber-soft">{round.site}</span>}
          </div>
          <span className={cn("chip !px-2 !py-0.5 !text-[8.5px]", round.c9_won ? "border-cyan/50 bg-cyan/10 text-cyan-soft" : "border-crimson/50 bg-crimson/10 text-crimson-soft")}>
            {round.c9_won ? `${focus.short} WIN` : `${opp.short} WIN`}
          </span>
        </div>
        <div className="px-3.5 py-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-[11px] font-semibold text-cyan-soft">{focus.short}</span>
                <span className="mono text-[24px] font-semibold leading-none text-white tabular">{round.score_c9}</span>
                <span className="text-slate-600">—</span>
                <span className="mono text-[24px] font-semibold leading-none text-white tabular">{round.score_opp}</span>
                <span className="text-[11px] font-semibold text-crimson-soft">{opp.short}</span>
              </div>
              <div className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-slate-500">
                {endReasonLabel(round.end_reason)} · {fmtClock(round.round_end_time)} · {round.c9_side === "attack" ? `${focus.short} attacked` : `${focus.short} defended`}
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono text-[9px] uppercase tracking-wider text-slate-500">Buy differential</div>
              <div className={cn("mono text-[15px] font-semibold tabular", round.buy_diff_c9 > 0 ? "text-emerald-soft" : round.buy_diff_c9 < 0 ? "text-crimson-soft" : "text-slate-300")}>{fmtDiff(round.buy_diff_c9)}</div>
            </div>
          </div>

          {/* Economy split */}
          <div className="mt-3">
            <div className="flex items-center justify-between font-mono text-[9px] text-slate-500">
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-cyan" /> {focus.short} · {round.buy_tier_c9} · {fmtMoney(round.loadout_c9)}</span>
              <span className="flex items-center gap-1.5">{round.buy_tier_opp} · {fmtMoney(round.loadout_opp)} · {opp.short} <span className="h-1.5 w-1.5 rounded-full bg-crimson" /></span>
            </div>
            <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-[#142137]">
              <div className="h-full bg-gradient-to-r from-cyan-dim to-cyan" style={{ width: `${c9Share}%` }} />
              <div className="h-full flex-1 bg-gradient-to-r from-crimson/70 to-crimson/40" />
            </div>
          </div>
        </div>
      </div>

      {/* Win probability */}
      <div className="glass-inset rounded-xl px-3 pb-2 pt-3">
        <SectionTitle right={<span className="font-mono text-[9px] text-slate-500">pre {Math.round(round.win_prob_pre * 100)}% → post {Math.round(round.win_prob_post * 100)}%</span>}>
          Win probability swing · {focus.short}
        </SectionTitle>
        <WinProbChart rounds={payload.rounds} selectedRound={round.round} onSelectRound={(r) => onJump(r, null)} height={140} />
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-2">
        {metrics.map((m) => (
          <div key={m.label} className="glass-inset rounded-lg px-2.5 py-2">
            <div className="label-caps !text-[8.5px] !text-slate-500">{m.label}</div>
            <div className="mono mt-1 truncate text-[13px] font-semibold tabular" style={{ color: m.color }} title={m.value}>
              {m.value}
            </div>
            <div className="mt-0.5 truncate text-[9.5px] text-slate-500" title={m.sub}>
              {m.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Round story */}
      <div>
        <SectionTitle right={<span className="font-mono text-[8.5px] uppercase tracking-wider text-slate-600">click to scrub timeline</span>}>Round story</SectionTitle>
        <div className="space-y-1">
          {feed.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSeek(item.t)}
              className="group flex w-full items-start gap-2.5 rounded-lg border border-transparent px-2 py-1.5 text-left transition-all hover:border-edge-2 hover:bg-white/[0.025]"
              title={`Jump timeline to ${fmtClock(item.t)}`}
            >
              <span className="mono mt-0.5 w-[34px] shrink-0 text-[9.5px] font-medium tabular text-slate-500 group-hover:text-cyan-soft">{fmtClockShort(item.t)}</span>
              <span className="mt-[5px] flex h-4 w-4 shrink-0 items-center justify-center rounded" style={{ backgroundColor: `${item.color}1c`, color: item.color }}>
                {item.kind === "kill" ? (
                  <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M1.5 1.5 8.5 8.5M8.5 1.5 1.5 8.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                ) : item.kind === "plant" ? (
                  <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor" aria-hidden="true"><path d="M4 .4 7.6 7.4H.4L4 .4Z" /></svg>
                ) : item.kind === "utility" ? (
                  <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor" aria-hidden="true"><path d="M4 0 8 4 4 8 0 4 4 0Z" /></svg>
                ) : (
                  <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="6" height="6" rx="1" /></svg>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11.5px] font-medium text-slate-200 group-hover:text-white">{item.title}</span>
                <span className="mt-0.5 block truncate font-mono text-[9px] text-slate-500" title={item.detail}>{item.detail}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Sightlines + rotation                                                      */
/* -------------------------------------------------------------------------- */

function SightlinesTab({ payload, round, filteredRoundIds, filters, onJump }: { payload: MatchPayload; round: RoundSummary; filteredRoundIds: number[]; filters: FilterState; onJump: (round: number, t?: number | null) => void }) {
  const [scope, setScope] = useState<"round" | "slice">("round");
  const focus = focusOf(payload);
  const opp = opponentOf(payload);
  const roleSet = new Set(filters.roles);
  const scopeIds = scope === "round" ? [round.round] : filteredRoundIds;
  const scopeSet = new Set(scopeIds);
  const sightlines = useMemo(
    () =>
      payload.sightlines
        .filter((k) => scopeSet.has(k.round) && (roleSet.has(k.killer_role) || roleSet.has(k.victim_role)))
        .sort((a, b) => (a.round === round.round ? -1 : 0) - (b.round === round.round ? -1 : 0) || a.round - b.round || a.t - b.t),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payload, scope, round.round, filteredRoundIds.join(","), filters.roles.join(",")],
  );
  const firstDuels = payload.kills.filter((k) => scopeSet.has(k.round) && k.first_duel);
  const c9Fd = firstDuels.filter((k) => k.killer_team_id === focus.id).length;
  const sniperKills = sightlines.filter((k) => k.weapon_category === "Long-Range Sniper");
  const avgDist = sightlines.length ? Math.round(sightlines.reduce((s, k) => s + k.distance, 0) / sightlines.length) : 0;
  const tradedRate = sightlines.length ? Math.round((sightlines.filter((k) => k.traded).length / sightlines.length) * 100) : 0;
  const sniperStats = payload.summary.player_stats.filter((p) => p.sniper_kills > 0).sort((a, b) => b.sniper_kills - a.sniper_kills).slice(0, 2);
  const rotationProfiles = payload.rotation.profiles.filter((p) => p.rounds_evaluated > 0).sort((a, b) => b.over_rotation_rate - a.over_rotation_rate || b.avg_speed_px_s - a.avg_speed_px_s);

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[12px] font-semibold text-white">Opening duels &amp; sightlines</div>
          <div className="mt-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-500">{scope === "round" ? `Round ${round.round}` : `${filteredRoundIds.length} filtered rounds`} · {sightlines.length} angles</div>
        </div>
        <ScopeToggle scope={scope} onChange={setScope} roundLabel={`R${round.round}`} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="glass-inset rounded-lg px-2.5 py-2">
          <div className="label-caps !text-[8.5px]">First duels</div>
          <div className="mono mt-1 text-[15px] font-semibold tabular text-white">
            <span className="text-cyan-soft">{c9Fd}</span>
            <span className="mx-1 text-slate-600">–</span>
            <span className="text-crimson-soft">{firstDuels.length - c9Fd}</span>
          </div>
          <div className="mt-0.5 text-[9.5px] text-slate-500">{focus.short} vs {opp.short} opening kills</div>
        </div>
        <div className="glass-inset rounded-lg px-2.5 py-2">
          <div className="label-caps !text-[8.5px]">Sniper kills</div>
          <div className="mono mt-1 text-[15px] font-semibold tabular text-white">{sniperKills.length}</div>
          <div className="mt-0.5 text-[9.5px] text-slate-500">long-range angles in scope</div>
        </div>
        <div className="glass-inset rounded-lg px-2.5 py-2">
          <div className="label-caps !text-[8.5px]">Avg engagement</div>
          <div className="mono mt-1 text-[15px] font-semibold tabular text-white">{avgDist}<span className="ml-0.5 text-[10px] text-slate-500">px</span></div>
          <div className="mt-0.5 text-[9.5px] text-slate-500">killer → victim vector</div>
        </div>
        <div className="glass-inset rounded-lg px-2.5 py-2">
          <div className="label-caps !text-[8.5px]">Traded rate</div>
          <div className="mono mt-1 text-[15px] font-semibold tabular" style={{ color: tradedRate >= 50 ? EMERALD : "#E2E8F0" }}>{tradedRate}%</div>
          <div className="mt-0.5 text-[9.5px] text-slate-500">teammate ≤180px · ≤3.5s</div>
        </div>
      </div>

      {sniperStats.length > 0 && (
        <div className="glass-inset rounded-xl px-3 py-2.5">
          <SectionTitle>Sniper threats</SectionTitle>
          <div className="space-y-2">
            {sniperStats.map((s) => (
              <div key={s.player_id} className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-[9px] font-bold" style={{ borderColor: `${teamColor(payload, s.team_id)}66`, backgroundColor: `${teamColor(payload, s.team_id)}18`, color: teamColor(payload, s.team_id) }}>
                  {s.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-semibold text-slate-100">{s.name} <span className="font-normal text-slate-500">· {s.team_short} · {s.role}</span></span>
                    <span className="mono text-[11px] font-semibold text-amber-soft">{s.sniper_kills} <span className="text-[9px] font-normal text-slate-500">SNP</span></span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#142137]">
                    <div className="h-full rounded-full bg-gradient-to-r from-amber/60 to-amber" style={{ width: `${Math.min(100, (s.sniper_kills / Math.max(1, sniperStats[0].sniper_kills)) * 100)}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <SectionTitle right={<span className="font-mono text-[8.5px] uppercase tracking-wider text-slate-600">click angle to jump</span>}>Sightline matrix</SectionTitle>
        {sightlines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-edge-2 px-4 py-6 text-center">
            <div className="text-[12px] font-medium text-slate-300">No opening duels or sniper angles in this slice</div>
            <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
              {scope === "round" ? `Round ${round.round} had no first-duel or long-range kill. Switch to Filtered rounds or widen the role overlay.` : "Widen the role overlay or round filters."}
            </p>
            {scope === "round" && (
              <button type="button" onClick={() => setScope("slice")} className="btn mt-3 !py-1 !text-[10px]">Show filtered rounds</button>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            {sightlines.map((k) => {
              const color = k.traded ? EMERALD : teamColor(payload, k.killer_team_id);
              const isSel = k.round === round.round;
              return (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => onJump(k.round, k.t)}
                  className={cn(
                    "group w-full rounded-xl border px-3 py-2.5 text-left transition-all",
                    isSel ? "border-cyan/35 bg-cyan/[0.04] hover:border-cyan/60" : "border-edge/80 bg-[#080F1B]/50 hover:border-edge-2 hover:bg-white/[0.025]",
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="chip !px-1.5 !py-0.5 !text-[8px]" style={{ borderColor: `${color}55`, backgroundColor: `${color}14`, color }}>
                      {k.sightline_kind === "both" ? "FIRST DUEL · SNIPER" : k.sightline_kind === "sniper" ? "SNIPER ANGLE" : "FIRST DUEL"}
                    </span>
                    <span className="mono text-[9px] text-slate-500">R{String(k.round).padStart(2, "0")} · {fmtClock(k.t)}</span>
                    <span className="mono ml-auto text-[9.5px] font-medium text-slate-400 tabular">{Math.round(k.distance)}px</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[12px] font-semibold">
                    <span style={{ color: teamColor(payload, k.killer_team_id) }}>{k.killer_name}</span>
                    <svg width="12" height="10" viewBox="0 0 14 10" fill="none" className="text-slate-600" aria-hidden="true"><path d="M1 5h11M8.5 1.5 12 5l-3.5 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    <span className="text-slate-300">{k.victim_name}</span>
                    <span className="ml-auto font-mono text-[9px] font-normal text-slate-500">{k.weapon}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="font-mono text-[9px] text-slate-500">{k.callout}</span>
                    <span className="ml-auto flex items-center gap-1">
                      {k.traded ? (
                        <span className="chip !border-emerald/40 !bg-emerald/10 !px-1.5 !py-0.5 !text-[8px] !text-emerald-soft">TRADED · {k.trade_killer_name} · 100</span>
                      ) : (
                        <span className="chip !border-edge-2 !bg-[#0A1220] !px-1.5 !py-0.5 !text-[8px] !text-slate-400">
                          SPACING {Math.round(k.trade_spacing_score)}{k.nearest_teammate_distance != null ? ` · ${Math.round(k.nearest_teammate_distance)}px` : ""}
                        </span>
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="glass-inset rounded-xl px-3 py-2.5">
        <SectionTitle right={<span className="font-mono text-[8.5px] text-slate-600">6s window · {payload.rotation.threshold_px_s} px/s gate</span>}>Rotation &amp; anchor discipline</SectionTitle>
        <div className="space-y-2">
          {rotationProfiles.map((p) => {
            const flagged = p.label === "Early Rotator";
            const agg = p.label === "Aggressive Rotator";
            const color = flagged ? OPP_COLOR : agg ? AMBER : p.label === "Sniper Anchor" ? "#A78BFA" : EMERALD;
            const pct = Math.min(100, (p.avg_speed_px_s / 90) * 100);
            return (
              <div key={p.player_id} className="rounded-lg border border-edge/70 bg-[#070D18]/60 px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-100">{p.player_name}</span>
                  <span className="font-mono text-[8.5px] text-slate-500">{teamShort(payload, p.team_id)} · {p.anchor_site} anchor</span>
                  <span className="chip ml-auto !px-1.5 !py-0 !text-[7.5px]" style={{ borderColor: `${color}55`, backgroundColor: `${color}14`, color }}>{p.label.toUpperCase()}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[#142137]">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
                    <span className="absolute top-0 h-full w-px bg-white/50" style={{ left: `${(payload.rotation.threshold_px_s / 90) * 100}%` }} title={`Threshold ${payload.rotation.threshold_px_s} px/s`} />
                  </div>
                  <span className="mono w-[82px] text-right text-[9px] tabular text-slate-400">
                    {p.rounds_evaluated > 0 ? `${Math.round(p.avg_speed_px_s)} px/s` : "holds angle"}
                  </span>
                  <span className="mono w-[42px] text-right text-[9px] tabular" style={{ color: p.over_rotation_count > 0 ? color : "#64748B" }}>
                    {p.over_rotation_count}/{p.rounds_evaluated}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-2 font-mono text-[8.5px] leading-relaxed text-slate-600">Left bar = average displacement speed in the 6s after first opposite-site utility/contact. Right = flagged over-rotations / evaluated rounds.</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Combos                                                                     */
/* -------------------------------------------------------------------------- */

function CombosTab({
  payload,
  round,
  filteredRoundIds,
  filters,
  selectedSequenceId,
  onSelectSequence,
}: {
  payload: MatchPayload;
  round: RoundSummary;
  filteredRoundIds: number[];
  filters: FilterState;
  selectedSequenceId: string | null;
  onSelectSequence: (id: string, t?: number) => void;
}) {
  const [scope, setScope] = useState<"round" | "slice">("round");
  const roleSet = new Set(filters.roles);
  const scopeSet = new Set(scope === "round" ? [round.round] : filteredRoundIds);
  const sequences = payload.sequences
    .filter((s) => scopeSet.has(s.round) && s.casts.some((c) => roleSet.has(c.role)))
    .sort((a, b) => {
      const sa = a.round === round.round ? 0 : 1;
      const sb = b.round === round.round ? 0 : 1;
      return sa - sb || a.round - b.round || a.start_t - b.start_t;
    });
  const attackExec = payload.sequences.filter((s) => s.round === round.round && s.side === "attack" && s.phase === "execute");

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[12px] font-semibold text-white">Utility choreography</div>
          <div className="mt-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-500">4.0s window · 220px radius · {sequences.length} sequences</div>
        </div>
        <ScopeToggle scope={scope} onChange={setScope} roundLabel={`R${round.round}`} />
      </div>

      {scope === "round" && attackExec.length === 0 && sequences.length > 0 && (
        <div className="rounded-lg border border-amber/30 bg-amber/[0.06] px-3 py-2 text-[10.5px] leading-relaxed text-amber-100/80">
          Round {round.round} had no full attacker execute cluster — showing {sequences.length} defender/setup sequence(s). Switch to Filtered to compare execute patterns across rounds.
        </div>
      )}

      {sequences.length === 0 ? (
        <div className="rounded-xl border border-dashed border-edge-2 px-4 py-7 text-center">
          <div className="text-[12px] font-medium text-slate-300">No clustered utility in Round {round.round}</div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">Casts only form a sequence when at least two land within 4.0s and 220px. Switch to Filtered rounds or widen the role overlay.</p>
          <button type="button" onClick={() => setScope("slice")} className="btn mt-3 !py-1 !text-[10px]">Show filtered rounds</button>
        </div>
      ) : (
        <div className="space-y-2">
          {sequences.map((seq) => {
            const active = seq.id === selectedSequenceId;
            const phaseColor = seq.phase === "execute" ? AMBER : seq.phase === "retake" ? "#38BDF8" : seq.phase === "fake" ? "#94A3B8" : "#64748B";
            return (
              <div
                key={seq.id}
                className={cn(
                  "overflow-hidden rounded-xl border transition-all",
                  active ? "border-amber/55 bg-amber/[0.045] shadow-[0_0_22px_rgba(245,158,11,.08)]" : "border-edge/80 bg-[#080F1B]/55 hover:border-edge-2",
                )}
              >
                <button type="button" onClick={() => onSelectSequence(seq.id, seq.start_t)} className="w-full px-3 py-2.5 text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="chip !px-1.5 !py-0.5 !text-[8px]" style={{ borderColor: `${phaseColor}55`, backgroundColor: `${phaseColor}14`, color: phaseColor }}>
                      {seq.phase.toUpperCase()}
                    </span>
                    <span className="mono text-[9px] text-slate-500">R{String(seq.round).padStart(2, "0")}{seq.site ? ` · ${seq.site}-Site` : ""}</span>
                    {seq.plant_linked && <span className="chip !border-amber/35 !bg-amber/10 !px-1.5 !py-0 !text-[7.5px] !text-amber-soft">PLANT-LINKED</span>}
                    <span className="mono ml-auto text-[9px] tabular text-slate-400">
                      {fmtClockShort(seq.start_t)} → {fmtClockShort(seq.end_t)}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[12px] font-semibold leading-snug text-slate-100">{seq.name}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {seq.casts.map((c, i) => (
                      <span key={c.id} className="inline-flex items-center gap-1 rounded-md border border-edge-2/80 bg-[#070D18]/70 py-0.5 pl-0.5 pr-1.5">
                        <span className="flex h-4 w-4 items-center justify-center rounded-full border border-amber/50 bg-[#0B1424] font-mono text-[8px] font-bold text-amber-soft">{i + 1}</span>
                        <span className="font-mono text-[8.5px] uppercase tracking-wide text-slate-400">{c.utility_type}</span>
                      </span>
                    ))}
                    <span className="ml-auto font-mono text-[8.5px] text-slate-600">{seq.duration.toFixed(1)}s · {seq.callout}</span>
                  </div>
                </button>
                {active && (
                  <div className="border-t border-amber/20 bg-[#070D18]/70 px-3 py-2.5">
                    <div className="mb-1.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-slate-500">Cast timeline · {teamName(payload, seq.team_id)} {seq.side}</div>
                    <div className="space-y-1.5">
                      {seq.casts.map((c, i) => (
                        <div key={c.id} className="flex items-start gap-2">
                          <span className="mono mt-0.5 w-[34px] shrink-0 text-[9px] tabular text-amber-soft">{fmtClock(c.t)}</span>
                          <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: phaseColor }} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[10.5px]">
                              <span className="font-semibold text-slate-100">{c.ability}</span>
                              <span className="font-mono text-[8.5px] uppercase text-slate-500">{c.utility_type}</span>
                              <span className="ml-auto font-mono text-[8.5px] text-slate-500">{c.callout}</span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[9px] text-slate-500">
                              <span style={{ color: ROLE_COLORS[c.role] }}><RoleIcon role={c.role} size={10} /></span>
                              {c.player_name} · {c.role} · {c.agent}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Counter-strat                                                              */
/* -------------------------------------------------------------------------- */

function CounterTab({
  payload,
  result,
  source,
  scopeRoundIds,
  utilities,
  tool,
  radius,
  onToolChange,
  onRadiusChange,
  onRemoveUtility,
  onClearUtilities,
  onQuickSetup,
  onJump,
}: {
  payload: MatchPayload;
  result: CounterStratResponse | null;
  source: "engine" | "local";
  scopeRoundIds: number[];
  utilities: PlacedUtility[];
  tool: CounterToolType | null;
  radius: number;
  onToolChange: (tool: CounterToolType | null) => void;
  onRadiusChange: (r: number) => void;
  onRemoveUtility: (id: string) => void;
  onClearUtilities: () => void;
  onQuickSetup: () => void;
  onJump: (round: number, t?: number | null) => void;
}) {
  const opp = opponentOf(payload);
  const score = result?.score ?? 0;
  const grade = result?.grade ?? "F";
  const color = score >= 70 ? EMERALD : score >= 40 ? AMBER : score > 0 ? OPP_COLOR : "#475569";
  const R = 42;
  const C = 2 * Math.PI * R;
  const breakdown = result?.breakdown ?? { execute_disruption: 0, sightline_denial: 0, round_coverage: 0 };

  return (
    <div className="space-y-3.5">
      {/* Score gauge */}
      <div className="glass-inset rounded-xl px-3.5 py-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="label-caps !text-[9px] !text-slate-400">What-If counter-strat</div>
            <div className="mt-1 text-[13px] font-semibold leading-snug text-white">{result?.headline ?? "Arm the tool and click the map"}</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="chip !border-edge-2 !bg-[#0A1220] !px-1.5 !py-0.5 !text-[8px] !text-slate-400">{opp.short} attack · {scopeRoundIds.length} rounds</span>
              <span className={cn("chip !px-1.5 !py-0.5 !text-[8px]", source === "engine" ? "border-emerald/35 bg-emerald/10 text-emerald-soft" : "border-amber/35 bg-amber/10 text-amber-soft")}>
                {source === "engine" ? "ENGINE SYNCED" : "LOCAL PREVIEW"}
              </span>
            </div>
          </div>
          <div className="relative h-[104px] w-[104px] shrink-0">
            <svg viewBox="0 0 104 104" width="104" height="104" aria-hidden="true">
              <circle cx="52" cy="52" r={R} fill="none" stroke="#16243A" strokeWidth="7" />
              <circle
                cx="52"
                cy="52"
                r={R}
                fill="none"
                stroke={color}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - Math.max(0, Math.min(100, score)) / 100)}
                transform="rotate(-90 52 52)"
                style={{ filter: `drop-shadow(0 0 7px ${color}aa)`, transition: "stroke-dashoffset .4s ease, stroke .4s ease" }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="mono text-[25px] font-semibold leading-none text-white tabular">{score.toFixed(0)}<span className="text-[11px] text-slate-500">%</span></span>
              <span className="mono mt-0.5 text-[11px] font-bold" style={{ color }}>GRADE {grade}</span>
            </div>
          </div>
        </div>

        {/* Breakdown */}
        <div className="mt-3 space-y-2 border-t border-edge/70 pt-2.5">
          {[
            { key: "execute_disruption", label: "Execute disruption", weight: "48%", value: breakdown.execute_disruption, color: AMBER },
            { key: "sightline_denial", label: "Sightline denial", weight: "34%", value: breakdown.sightline_denial, color: OPP_COLOR },
            { key: "round_coverage", label: "Round coverage", weight: "18%", value: breakdown.round_coverage, color: EMERALD },
          ].map((b) => (
            <div key={b.key}>
              <div className="flex items-center justify-between font-mono text-[9px]">
                <span className="text-slate-400">{b.label} <span className="text-slate-600">· w {b.weight}</span></span>
                <span className="font-semibold tabular text-slate-200">{b.value.toFixed(0)}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#142137]">
                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(0, Math.min(100, b.value))}%`, backgroundColor: b.color }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tool controls */}
      <div className="glass-inset rounded-xl px-3 py-2.5">
        <SectionTitle right={<span className="font-mono text-[8.5px] text-slate-600">{utilities.length}/12 placed</span>}>Deploy utility</SectionTitle>
        <div className="grid grid-cols-2 gap-1.5">
          {(["smoke", "flash"] as CounterToolType[]).map((t) => {
            const active = tool === t;
            const tColor = t === "smoke" ? "#38BDF8" : AMBER;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onToolChange(active ? null : t)}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-lg border px-2 py-2 text-[11px] font-semibold transition-all",
                  active ? "text-white" : "border-edge-2 bg-[#0A1220]/70 text-slate-400 hover:border-slate-500/60 hover:text-slate-200",
                )}
                style={active ? { borderColor: `${tColor}aa`, backgroundColor: `${tColor}22`, boxShadow: `0 0 18px ${tColor}22` } : undefined}
                aria-pressed={active}
              >
                {t === "smoke" ? (
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.2 12.2h7.6a2.8 2.8 0 0 0 .5-5.55A4.2 4.2 0 0 0 4.5 5.4a3.4 3.4 0 0 0-.3 6.8Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><path d="M5.5 9.6h5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9 1.5 3.8 8.6h3.7L6 14.5l5.7-7.7H8l1-5.3Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
                )}
                {t === "smoke" ? "Defensive Smoke" : "Counter-Flash"}
                {active && <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-current" />}
              </button>
            );
          })}
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <span className="font-mono text-[9px] uppercase tracking-wider text-slate-500">Radius</span>
          <input
            type="range"
            min={70}
            max={170}
            step={5}
            value={radius}
            onChange={(e) => onRadiusChange(Number(e.target.value))}
            className="sg-range flex-1"
            style={{ ["--fill" as string]: `${((radius - 70) / 100) * 100}%` }}
            aria-label="Utility radius"
          />
          <span className="mono w-[42px] text-right text-[10px] font-semibold tabular text-cyan-soft">{radius}px</span>
        </div>
        <div className="mt-2.5 flex items-center gap-1.5">
          <button type="button" onClick={onQuickSetup} className="btn-primary flex-1 !py-1.5 !text-[10.5px]">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.6 9.5 6l4.4 1.5L9.5 9 8 13.4 6.5 9 2.1 7.5 6.5 6 8 1.6Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /></svg>
            Quick setup
          </button>
          <button type="button" onClick={onClearUtilities} disabled={utilities.length === 0} className="btn !py-1.5 !text-[10.5px]">
            Clear
          </button>
        </div>
      </div>

      {/* Placed utilities */}
      {utilities.length > 0 && (
        <div>
          <SectionTitle>Placed counter-utility</SectionTitle>
          <div className="space-y-1.5">
            {utilities.map((u, i) => {
              const uColor = u.type === "smoke" ? "#38BDF8" : AMBER;
              const res = result?.utilities.find((r) => r.id === u.id);
              return (
                <div key={u.id} className="flex items-center gap-2 rounded-lg border border-edge/80 bg-[#080F1B]/60 px-2.5 py-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: uColor, boxShadow: `0 0 8px ${uColor}` }} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-slate-100">{u.label || `${u.type === "smoke" ? "Smoke" : "Flash"} ${i + 1}`}</span>
                      <span className="font-mono text-[8.5px] uppercase text-slate-500">{u.type}</span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[8.5px] text-slate-500">
                      {nearestCalloutName(payload.map, u.x, u.y)} · ({Math.round(u.x)}, {Math.round(u.y)}) · r={u.radius}
                    </div>
                  </div>
                  {res && (
                    <div className="shrink-0 text-right font-mono text-[8.5px] leading-tight text-slate-500">
                      <div>EXEC <span className="text-amber-soft">{Math.round(res.execute_disruption)}%</span></div>
                      <div>SIGHT <span className="text-crimson-soft">{Math.round(res.sightline_denial)}%</span></div>
                    </div>
                  )}
                  <button type="button" onClick={() => onRemoveUtility(u.id)} className="btn-ghost h-6 w-6 shrink-0 !p-0 text-slate-500 hover:text-crimson-soft" aria-label={`Remove ${u.label || u.type}`}>
                    <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m2.5 2.5 7 7m0-7-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {utilities.length === 0 && (
        <div className="rounded-xl border border-dashed border-edge-2 bg-[#080F1B]/40 px-3.5 py-3">
          <div className="text-[11.5px] font-medium text-slate-300">Three ways to test a counter-strat</div>
          <ol className="mt-2 space-y-1.5 text-[10.5px] leading-relaxed text-slate-500">
            <li><span className="mono text-cyan-soft">01</span> Arm <span className="text-slate-300">Defensive Smoke</span> or <span className="text-slate-300">Counter-Flash</span> above, then click the map to drop it.</li>
            <li><span className="mono text-cyan-soft">02</span> Drag the radius slider or move utility — the score updates live against {opp.name}&apos;s execute paths and sniper sightlines.</li>
            <li><span className="mono text-cyan-soft">03</span> Or hit <span className="text-cyan-soft">Quick setup</span> to auto-place a smoke + flash on their most repeated execute.</li>
          </ol>
        </div>
      )}

      {/* Affected sequences */}
      {result && result.affected_sequences.length > 0 && (
        <div>
          <SectionTitle right={<span className="font-mono text-[8.5px] text-slate-600">{result.affected_sequences.length}/{result.total_target_sequences} hit</span>}>Sequences disrupted</SectionTitle>
          <div className="space-y-1.5">
            {result.affected_sequences.slice(0, 4).map((h) => (
              <button key={h.sequence_id} type="button" onClick={() => onJump(h.round, h.start_t)} className="group w-full rounded-lg border border-edge/80 bg-[#080F1B]/60 px-2.5 py-2 text-left transition-colors hover:border-amber/45">
                <div className="flex items-center gap-1.5">
                  <span className="chip !border-amber/35 !bg-amber/10 !px-1.5 !py-0 !text-[8px] !text-amber-soft">R{h.round}</span>
                  <span className="font-mono text-[8.5px] uppercase text-slate-500">{h.phase} · {h.site ?? "?"}-Site</span>
                  <span className="mono ml-auto text-[9.5px] font-semibold text-amber-soft tabular">{Math.round(h.path_coverage * 100)}% path</span>
                </div>
                <div className="mt-1 line-clamp-2 text-[10.5px] font-medium leading-snug text-slate-200">{h.name}</div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#142137]">
                  <div className="h-full rounded-full bg-gradient-to-r from-amber/50 to-amber" style={{ width: `${Math.round(h.path_coverage * 100)}%` }} />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Blocked sightlines */}
      {result && result.blocked_sightlines.length > 0 && (
        <div>
          <SectionTitle right={<span className="font-mono text-[8.5px] text-slate-600">{result.blocked_sightlines.length}/{result.total_target_sightlines} denied</span>}>Sightlines denied</SectionTitle>
          <div className="space-y-1.5">
            {result.blocked_sightlines.slice(0, 4).map((b) => (
              <button key={b.kill_id} type="button" onClick={() => onJump(b.round, b.t)} className="group flex w-full items-center gap-2 rounded-lg border border-edge/80 bg-[#080F1B]/60 px-2.5 py-2 text-left transition-colors hover:border-crimson/45">
                <span className="chip !border-crimson/35 !bg-crimson/10 !px-1.5 !py-0 !text-[8px] !text-crimson-soft">R{b.round}</span>
                <span className="min-w-0 flex-1 truncate text-[10.5px] text-slate-300">
                  <span className="font-semibold text-slate-100">{b.killer_name}</span> → {b.victim_name} <span className="font-mono text-[8.5px] text-slate-500">· {b.weapon}</span>
                </span>
                <span className="mono shrink-0 text-[9.5px] font-semibold text-crimson-soft tabular">{Math.round(b.blocked_fraction * 100)}%</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recommendations */}
      {result && result.recommendations.length > 0 && (
        <div className="glass-inset rounded-xl px-3 py-2.5">
          <SectionTitle>Coaching readout</SectionTitle>
          <div className="space-y-2">
            {result.recommendations.map((r, i) => (
              <div key={i} className="flex gap-2">
                <span className={cn("mono mt-[1px] flex h-4 w-4 shrink-0 items-center justify-center rounded text-[8px] font-bold", i === 0 ? "bg-cyan/20 text-cyan-soft" : "bg-white/[0.05] text-slate-500")}>{i + 1}</span>
                <p className="text-[10.5px] leading-relaxed text-slate-300">{r}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Drawer                                                                     */
/* -------------------------------------------------------------------------- */

export function RightInspectorDrawer(props: Props) {
  const {
    payload,
    selectedRound,
    filteredRounds,
    filters,
    activeTab,
    onTabChange,
    selectedSequenceId,
    onSelectSequence,
    onJump,
    onSeek,
    counterResult,
    counterSource,
    counterScopeRoundIds,
    placedUtilities,
    counterTool,
    counterRadius,
    onCounterToolChange,
    onCounterRadiusChange,
    onRemoveUtility,
    onClearUtilities,
    onQuickSetup,
    connected,
  } = props;

  return (
    <aside className="glass flex h-full w-[360px] shrink-0 flex-col overflow-hidden rounded-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-edge px-4 pb-2.5 pt-3.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md border border-cyan/30 bg-cyan/10 text-cyan-soft">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.5 3.5h11M2.5 8h7M2.5 12.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="12.5" cy="8" r="1.5" fill="currentColor" />
            </svg>
          </span>
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-white">Inspector</h2>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[9px] text-slate-500">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan" />
          R{String(selectedRound.round).padStart(2, "0")} · {filteredRounds.length} in slice
        </div>
      </div>

      {/* Tabs */}
      <div className="grid shrink-0 grid-cols-5 border-b border-edge bg-[#080F1B]/60">
        {TABS.map((t) => {
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => onTabChange(t.key)}
              title={t.title}
              className={cn(
                "relative flex flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[9px] font-semibold uppercase tracking-[0.08em] transition-colors",
                active ? "text-cyan-soft" : "text-slate-500 hover:text-slate-300",
              )}
              aria-selected={active}
              role="tab"
            >
              <span className={cn("transition-transform", active && "scale-110")}>{t.icon}</span>
              {t.label}
              {active && <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-t-full bg-cyan shadow-[0_0_8px_rgba(0,174,239,.9)]" />}
            </button>
          );
        })}
      </div>

      {/* Body */}
      {activeTab === "ai" ? (
        <div className="min-h-0 flex-1">
          <AiCoachChat payload={payload} connected={connected} onJump={(round, t) => onJump(round, t ?? null)} />
        </div>
      ) : (
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3.5">
          {activeTab === "overview" && <OverviewTab payload={payload} round={selectedRound} onSeek={onSeek} onJump={onJump} />}
          {activeTab === "sightlines" && (
            <SightlinesTab payload={payload} round={selectedRound} filteredRoundIds={filteredRounds.map((r) => r.round)} filters={filters} onJump={onJump} />
          )}
          {activeTab === "combos" && (
            <CombosTab
              payload={payload}
              round={selectedRound}
              filteredRoundIds={filteredRounds.map((r) => r.round)}
              filters={filters}
              selectedSequenceId={selectedSequenceId}
              onSelectSequence={onSelectSequence}
            />
          )}
          {activeTab === "counter" && (
            <CounterTab
              payload={payload}
              result={counterResult}
              source={counterSource}
              scopeRoundIds={counterScopeRoundIds}
              utilities={placedUtilities}
              tool={counterTool}
              radius={counterRadius}
              onToolChange={onCounterToolChange}
              onRadiusChange={onCounterRadiusChange}
              onRemoveUtility={onRemoveUtility}
              onClearUtilities={onClearUtilities}
              onQuickSetup={onQuickSetup}
              onJump={onJump}
            />
          )}
        </div>
      )}
    </aside>
  );
}
