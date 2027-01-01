"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { GridTopBar, type ScoutingView } from "@/components/grid/GridTopBar";
import { CoachMode } from "@/components/grid/CoachMode";
import { InsightCard } from "@/components/grid/InsightCard";
import { RealMapSvg } from "@/components/grid/RealMapSvg";
import { UtilityPanel } from "@/components/grid/UtilityPanel";
import { OperatorPanel } from "@/components/grid/OperatorPanel";
import { SelfScoutPanel } from "@/components/grid/SelfScoutPanel";
import { GridAnalystChat } from "@/components/grid/GridAnalystChat";
import { CoverageSummary } from "@/components/grid/CoverageSummary";
import { getHealth } from "@/lib/api";
import { cn } from "@/lib/analytics";
import {
  BUCKET_ORDER,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  GRID_BUNDLE,
  GRID_OVERVIEW,
  SIDE_LABELS,
  computeOperatorProfile,
  computeUtilityProfile,
  denominatorFor,
  getGridInsights,
  mapLabel,
  mapMeta,
  teamDisplay,
  zoneFor,
} from "@/lib/gridReal";
import type { GridInsight } from "@/lib/gridTypes";

type Tab = "brief" | "utility" | "operator" | "self" | "analyst";

const TABS: { id: Tab; label: string }[] = [
  { id: "brief", label: "Brief" },
  { id: "utility", label: "Utility" },
  { id: "operator", label: "Sniper" },
  { id: "self", label: "Self-scout" },
  { id: "analyst", label: "AI Analyst" },
];

const MAP_PREFERENCE = ["fracture", "haven", "lotus", "pearl", "ascent", "bind", "split", "icebox", "abyss", "breeze", "corrode", "summit", "sunset"];
const QUICK_OPPONENTS = ["Team Liquid Visa", "MIBR (2)", "VISA KRÜ Blaze", "Leviatan"];

function pickMapFor(team: string, current: string | null): string | null {
  const row = GRID_BUNDLE.teams.find((t) => t.team === team);
  if (!row || !row.maps.length) return current;
  if (current && row.maps.includes(current)) return current;
  const pref = MAP_PREFERENCE.find((m) => row.maps.includes(m));
  return pref ?? row.maps[0];
}

function RailSection({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="label-caps">{title}</span>
        {right}
      </div>
      {children}
    </section>
  );
}

export default function ScoutingRoomPage() {
  const [view, setView] = useState<ScoutingView>("analyst");
  const [connected, setConnected] = useState(false);

  const [team, setTeam] = useState("Team Liquid Visa");
  const [mapId, setMapId] = useState<string | null>("fracture");
  const [side, setSide] = useState<string | null>(null);
  const [bucket, setBucket] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [ability, setAbility] = useState<string | null>(null);
  const [kind, setKind] = useState<"cast" | "landing">("cast");
  const [heatMode, setHeatMode] = useState<"utility" | "operator">("utility");
  const [tab, setTab] = useState<Tab>("brief");
  const [selectedCell, setSelectedCell] = useState<{ bx: number; by: number } | null>(null);

  useEffect(() => {
    let alive = true;
    getHealth()
      .then(() => alive && setConnected(true))
      .catch(() => alive && setConnected(false));
    return () => {
      alive = false;
    };
  }, []);

  const teamRow = useMemo(() => GRID_BUNDLE.teams.find((t) => t.team === team) ?? null, [team]);
  const teamMaps = teamRow?.maps ?? [];
  const meta = mapId ? mapMeta(mapId) : null;
  const mapTxt = mapId ? mapLabel(mapId) : "All maps";

  const resetSlice = useCallback(() => {
    setSide(null);
    setBucket(null);
    setCategory(null);
    setAbility(null);
    setKind("cast");
    setHeatMode("utility");
    setSelectedCell(null);
  }, []);

  const changeTeam = useCallback(
    (t: string) => {
      setTeam(t);
      resetSlice();
      setMapId((prev) => pickMapFor(t, prev));
    },
    [resetSlice],
  );

  const changeMap = useCallback(
    (m: string | null) => {
      setMapId(m);
      resetSlice();
    },
    [resetSlice],
  );

  const selectTab = useCallback((next: Tab) => {
    setTab(next);
    if (next === "operator") {
      // The sniper layer is independent of utility category/ability filters.
      setHeatMode("operator");
      setCategory(null);
      setAbility(null);
      setSelectedCell(null);
    } else if (next === "utility") {
      setHeatMode("utility");
    }
  }, []);

  const openAnalyst = useCallback(
    (teamArg?: string) => {
      if (teamArg) changeTeam(teamArg);
      setView("analyst");
      setTab("brief");
    },
    [changeTeam],
  );

  const openSelfScout = useCallback(() => {
    setView("analyst");
    setTeam("Cloud9");
    setMapId((prev) => pickMapFor("Cloud9", prev));
    setSide(null);
    setBucket(null);
    setCategory(null);
    setAbility(null);
    setKind("cast");
    setSelectedCell(null);
    setTab("self");
  }, []);

  // Filtered profiles
  const utility = useMemo(
    () => computeUtilityProfile({ team, map: mapId, side, bucket, category, ability, kind }),
    [team, mapId, side, bucket, category, ability, kind],
  );
  const utilityBase = useMemo(() => computeUtilityProfile({ team, map: mapId, side, kind }), [team, mapId, side, kind]);
  const operator = useMemo(() => computeOperatorProfile({ team, map: mapId, side, bucket: bucket ?? null }), [team, mapId, side, bucket]);
  const insights = useMemo(() => getGridInsights(team, mapId, 8), [team, mapId]);

  const sideCounts = useMemo(() => {
    const base = computeUtilityProfile({ team, map: mapId, kind });
    const counts: Record<string, number> = { attacker: 0, defender: 0 };
    for (const r of base.rows) counts[r.side] = (counts[r.side] ?? 0) + r.casts;
    return counts;
  }, [team, mapId, kind]);

  const categoryCounts = useMemo(() => {
    const base = computeUtilityProfile({ team, map: mapId, side, kind });
    const counts: Record<string, number> = {};
    for (const r of base.rows) counts[r.category] = (counts[r.category] ?? 0) + r.casts;
    return counts;
  }, [team, mapId, side, kind]);

  const heatColor = heatMode === "operator" ? "#F43F5E" : category ? CATEGORY_COLORS[category] ?? "#38BDF8" : "#38BDF8";

  const cellInfo = useMemo(() => {
    if (!selectedCell) return null;
    const rows = utility.rows.filter((r) => r.bx === selectedCell.bx && r.by === selectedCell.by).slice(0, 6);
    const heat = operator.heat.filter((r) => r.bx === selectedCell.bx && r.by === selectedCell.by).slice(0, 6);
    return {
      zone: mapId ? zoneFor(mapId, selectedCell.bx, selectedCell.by) : `cell ${selectedCell.bx},${selectedCell.by}`,
      rows,
      heat,
      casts: rows.reduce((s, r) => s + r.casts, 0),
      samples: heat.reduce((s, r) => s + r.samples, 0),
    };
  }, [selectedCell, utility.rows, operator.heat, mapId]);

  const focusInsight = useCallback((ins: GridInsight) => {
    const isOperator = ins.category === "operator";
    setSide(ins.side ?? null);
    setBucket(ins.bucket && ins.bucket !== "all" ? ins.bucket : null);
    setCategory(isOperator ? null : ins.category ?? null);
    setAbility(!isOperator && ins.ability ? ins.ability : null);
    setKind("cast");
    setHeatMode(isOperator ? "operator" : "utility");
    const cell = ins.heat?.[0] ?? null;
    setSelectedCell(cell ? { bx: cell.bx, by: cell.by } : null);
  }, []);

  const focusAbility = useCallback((a: string) => {
    setAbility(a);
    setSelectedCell(null);
  }, []);

  const focusZone = useCallback(
    (zone: string) => {
      const row = utility.rows.find((r) => r.zone === zone);
      if (row) setSelectedCell({ bx: row.bx, by: row.by });
    },
    [utility.rows],
  );

  const denomAtk = mapId ? denominatorFor(team, mapId, "attacker") : null;
  const denomDef = mapId ? denominatorFor(team, mapId, "defender") : null;
  const isSelfTeam = team.startsWith("Cloud9");

  const sortedTeams = useMemo(() => {
    const c9 = GRID_OVERVIEW.teams.filter((t) => t.team.startsWith("Cloud9"));
    const rest = GRID_OVERVIEW.teams.filter((t) => !t.team.startsWith("Cloud9")).sort((a, b) => b.matches - a.matches || a.team.localeCompare(b.team));
    return [...c9, ...rest];
  }, []);

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <GridTopBar connected={connected} view={view} onViewChange={setView} />

      {view === "coach" ? (
        <CoachMode
          team={team}
          mapId={mapId}
          onTeamChange={changeTeam}
          onMapChange={changeMap}
          onOpenAnalyst={openAnalyst}
          onOpenSelfScout={openSelfScout}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* LEFT FILTER RAIL */}
          <aside className="scroll-thin flex w-[292px] shrink-0 flex-col overflow-y-auto border-r border-edge bg-[#080E1A]/70">
            <div className="space-y-3.5 px-4 py-3.5">
              <div>
                <div className="label-caps">Official GRID scouting</div>
                <h1 className="mt-1 text-[15px] font-bold tracking-tight text-white">Scouting Room</h1>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  Real Cloud9 and opponent series from the official starter corpus. Pick a team, map and slice — every card states its sample size.
                </p>
              </div>

              <RailSection title="Opponent" right={<span className="font-mono text-[8.5px] text-slate-600">{sortedTeams.length} teams</span>}>
                <select
                  value={team}
                  onChange={(e) => changeTeam(e.target.value)}
                  className="h-9 w-full rounded-lg border border-edge-2 bg-[#070D18] px-2.5 text-[12px] font-medium text-slate-100 focus:border-cyan/50 focus:outline-none"
                  aria-label="Select team to scout"
                >
                  {sortedTeams.map((t) => (
                    <option key={t.team} value={t.team}>
                      {t.team}
                      {t.team.startsWith("Cloud9") ? " (self)" : ""}
                    </option>
                  ))}
                </select>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {QUICK_OPPONENTS.map((o) => (
                    <button key={o} type="button" onClick={() => changeTeam(o)} className={cn("chip !px-1.5 !py-0.5 !text-[8.5px]", team === o ? "chip-on" : "chip-off")}>
                      {teamDisplay(o)}
                    </button>
                  ))}
                </div>
              </RailSection>

              <RailSection
                title="Map"
                right={
                  mapId ? (
                    <button type="button" onClick={() => changeMap(null)} className="font-mono text-[8.5px] uppercase tracking-wider text-cyan-soft/80 hover:text-cyan-soft">
                      All maps
                    </button>
                  ) : undefined
                }
              >
                <div className="flex flex-wrap gap-1">
                  {teamMaps.map((m) => (
                    <button key={m} type="button" onClick={() => changeMap(m)} className={cn("chip !px-2 !py-1 !text-[9px]", mapId === m ? "chip-on" : "chip-off")}>
                      {mapLabel(m)}
                    </button>
                  ))}
                </div>
              </RailSection>

              <RailSection title="Side" right={<span className="font-mono text-[8.5px] text-slate-600">{side ? SIDE_LABELS[side] ?? side : "both"}</span>}>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { id: null as string | null, label: "Both", count: sideCounts.attacker + sideCounts.defender },
                    { id: "attacker" as string | null, label: "Attack", count: sideCounts.attacker },
                    { id: "defender" as string | null, label: "Defense", count: sideCounts.defender },
                  ].map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => {
                        setSide(s.id);
                        setSelectedCell(null);
                      }}
                      className={cn(
                        "rounded-lg border px-1.5 py-1.5 text-center transition-all",
                        side === s.id ? "border-cyan/50 bg-cyan/10" : "border-edge-2/80 bg-[#0A1220]/60 hover:border-slate-500/60",
                      )}
                    >
                      <span className={cn("block text-[10.5px] font-semibold", side === s.id ? "text-cyan-soft" : "text-slate-300")}>{s.label}</span>
                      <span className="mt-0.5 block font-mono text-[8px] text-slate-500">{s.count}</span>
                    </button>
                  ))}
                </div>
              </RailSection>

              <RailSection title="Utility window">
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => setBucket(null)} className={cn("chip !px-2 !py-1 !text-[9px]", bucket === null ? "chip-on" : "chip-off")}>
                    All
                  </button>
                  {BUCKET_ORDER.map((b) => (
                    <button key={b} type="button" onClick={() => setBucket(bucket === b ? null : b)} className={cn("chip !px-2 !py-1 !text-[9px]", bucket === b ? "chip-on" : "chip-off")}>
                      {b}
                    </button>
                  ))}
                </div>
              </RailSection>

              <RailSection title="Utility type">
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCategory(null);
                      setAbility(null);
                    }}
                    className={cn("chip !px-2 !py-1 !text-[9px]", category === null ? "chip-on" : "chip-off")}
                  >
                    All
                  </button>
                  {CATEGORY_ORDER.map((c) => {
                    const n = categoryCounts[c] ?? 0;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          setCategory(category === c ? null : c);
                          setAbility(null);
                          setSelectedCell(null);
                        }}
                        className={cn("chip !px-2 !py-1 !text-[9px]", category === c ? "chip-on" : "chip-off", n === 0 && "opacity-45")}
                        style={category === c ? { borderColor: `${CATEGORY_COLORS[c]}88`, backgroundColor: `${CATEGORY_COLORS[c]}18`, color: CATEGORY_COLORS[c] } : undefined}
                      >
                        <span className="h-1.5 w-1.5 rounded-sm" style={{ backgroundColor: CATEGORY_COLORS[c] }} />
                        {CATEGORY_LABELS[c].replace(" utility", "")}
                        <span className="opacity-60">{n}</span>
                      </button>
                    );
                  })}
                </div>
              </RailSection>

              <RailSection title="Ability">
                <select
                  value={ability ?? ""}
                  onChange={(e) => focusAbility(e.target.value)}
                  className="h-9 w-full rounded-lg border border-edge-2 bg-[#070D18] px-2.5 text-[11.5px] text-slate-200 focus:border-cyan/50 focus:outline-none"
                  aria-label="Filter by ability"
                >
                  <option value="">All abilities ({utilityBase.abilities.length})</option>
                  {utilityBase.abilities.map((a) => (
                    <option key={a.ability} value={a.ability}>
                      {a.abilityLabel} — {a.casts} casts
                    </option>
                  ))}
                </select>
              </RailSection>

              <RailSection title="Data layer" right={<span className="font-mono text-[8.5px] text-slate-600">{kind === "cast" ? "observed" : "modelled"}</span>}>
                <div className="grid grid-cols-2 gap-1">
                  {[
                    { id: "cast" as const, label: "Cast origins" },
                    { id: "landing" as const, label: "Inferred landing" },
                  ].map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => {
                        setKind(k.id);
                        setHeatMode("utility");
                        setSelectedCell(null);
                      }}
                      className={cn(
                        "rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition-all",
                        kind === k.id ? "border-amber/50 bg-amber/10 text-amber-soft" : "border-edge-2/80 bg-[#0A1220]/60 text-slate-400 hover:border-slate-500/60",
                      )}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[9.5px] leading-relaxed text-slate-600">
                  Cast origins are observed. Inferred landings are modelled from the ability supplement (position · aim · quality).
                </p>
              </RailSection>

              <RailSection title="Map layer">
                <div className="grid grid-cols-2 gap-1">
                  {[
                    { id: "utility" as const, label: "Utility heat" },
                    { id: "operator" as const, label: "Sniper setup" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setHeatMode(m.id);
                        setSelectedCell(null);
                      }}
                      className={cn(
                        "rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition-all",
                        heatMode === m.id ? "border-cyan/50 bg-cyan/10 text-cyan-soft" : "border-edge-2/80 bg-[#0A1220]/60 text-slate-400 hover:border-slate-500/60",
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </RailSection>

              <button
                type="button"
                onClick={openSelfScout}
                className="flex w-full items-center gap-2.5 rounded-xl border border-violet/30 bg-violet/[0.06] px-3 py-2.5 text-left transition-colors hover:border-violet/60"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-violet/40 bg-violet/15">
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M8 1.8 13 3.8v3.7c0 3-2.1 5.2-5 6.5-2.9-1.3-5-3.5-5-6.5V3.8L8 1.8Z" stroke="#A78BFA" strokeWidth="1.4" strokeLinejoin="round" />
                    <path d="m5.8 8 1.6 1.6 3-3.2" stroke="#A78BFA" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11.5px] font-semibold text-violet-soft">Scout Cloud9 ourselves</span>
                  <span className="block font-mono text-[8.5px] uppercase tracking-wider text-slate-500">what opponents can read</span>
                </span>
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none" className="shrink-0 text-violet-soft/70" aria-hidden="true">
                  <path d="M2.5 6h7M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>

              <div className="rounded-xl border border-edge/70 bg-[#070D19]/60 px-3 py-2.5 font-mono text-[8.5px] leading-relaxed text-slate-500">
                <div className="text-slate-400">
                  CORPUS · {GRID_OVERVIEW.coverage.series} series · {GRID_OVERVIEW.coverage.rounds.toLocaleString()} rounds
                </div>
                <div className="mt-1">
                  Cloud9 slice · {GRID_OVERVIEW.cloud9Coverage.series} series · {GRID_OVERVIEW.cloud9Coverage.rounds.toLocaleString()} rounds
                </div>
                <div className="mt-1 text-slate-600">Aggregates only — no raw GRID events or player IDs redistributed.</div>
              </div>
            </div>
          </aside>

          {/* CENTER STAGE */}
          <main className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-edge/70 bg-[#080E1A]/60 px-4 py-2">
              <span className="chip !border-amber/35 !bg-amber/[0.08] !px-1.5 !py-0.5 !text-[8px] !text-amber-soft">Coach Mode</span>
              <span className="hidden truncate text-[11px] text-slate-500 sm:block">New here? Pick an opponent, read three plain-language tendencies, get a counter blueprint.</span>
              <button type="button" onClick={() => setView("coach")} className="ml-auto shrink-0 font-mono text-[9px] font-semibold uppercase tracking-[0.13em] text-amber-soft hover:text-amber-100">
                Start guided flow →
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
              {/* Map header */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <h2 className="truncate text-[20px] font-bold leading-none tracking-tight text-white">{teamDisplay(team)}</h2>
                    <span className="text-[13px] text-slate-500">on</span>
                    <span className="truncate text-[20px] font-bold leading-none tracking-tight text-cyan-soft">{mapTxt}</span>
                    {isSelfTeam && <span className="chip !border-violet/40 !bg-violet/10 !px-1.5 !py-0.5 !text-[8px] !text-violet-soft">Self-scout</span>}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.13em] text-slate-500">
                    <span>{kind === "cast" ? "Cast origins" : "Inferred landings"}</span>
                    <span className="text-slate-700">·</span>
                    <span>{heatMode === "operator" ? "Sniper setup heat" : "Utility placement heat"}</span>
                    {side && (
                      <>
                        <span className="text-slate-700">·</span>
                        <span className="text-cyan-soft/80">{SIDE_LABELS[side] ?? side}</span>
                      </>
                    )}
                    {bucket && (
                      <>
                        <span className="text-slate-700">·</span>
                        <span className="text-amber-soft/90">{bucket}</span>
                      </>
                    )}
                    {category && (
                      <>
                        <span className="text-slate-700">·</span>
                        <span style={{ color: CATEGORY_COLORS[category] }}>{CATEGORY_LABELS[category] ?? category}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <div className="hidden items-center gap-3 rounded-lg border border-edge/70 bg-[#070D19]/70 px-2.5 py-1.5 md:flex">
                    {[
                      { label: "Low", color: "#22324d" },
                      { label: "High", color: heatColor },
                    ].map((l) => (
                      <span key={l.label} className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-wider text-slate-500">
                        <span className="h-2 w-4 rounded-sm" style={{ backgroundColor: l.color }} />
                        {l.label}
                      </span>
                    ))}
                  </div>
                  {selectedCell && (
                    <button type="button" onClick={() => setSelectedCell(null)} className="btn h-8 text-[10.5px]">
                      Clear cell
                    </button>
                  )}
                </div>
              </div>

              {/* Map */}
              <div className="relative min-h-0 flex-1">
                {meta ? (
                  <div className="mx-auto aspect-square h-full max-h-full">
                    <RealMapSvg
                      meta={meta}
                      utilityRows={utility.rows}
                      operatorHeat={operator.heat}
                      mode={heatMode}
                      color={heatColor}
                      selectedCell={selectedCell}
                      onSelectCell={setSelectedCell}
                    />
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center rounded-2xl border border-edge bg-[#060B14]">
                    <div className="text-center">
                      <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">All maps selected</div>
                      <p className="mt-2 max-w-[300px] text-[11.5px] text-slate-500">Pick a map chip on the left to render the placement heatmap, or stay on all maps to read aggregated tendencies in the right panel.</p>
                    </div>
                  </div>
                )}

                {/* Selected cell overlay */}
                {selectedCell && cellInfo && (
                  <div className="glass absolute bottom-3 left-3 w-[268px] animate-fade-up rounded-xl p-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="label-caps !text-[8px]">Selected cell</div>
                        <div className="mt-0.5 text-[13px] font-semibold text-white">{cellInfo.zone}</div>
                      </div>
                      <span className="font-mono text-[8.5px] text-slate-500">
                        x{selectedCell.bx} · y{selectedCell.by}
                      </span>
                    </div>
                    {heatMode === "operator" ? (
                      cellInfo.heat.length > 0 ? (
                        <div className="mt-2 space-y-1">
                          {cellInfo.heat.map((h, i) => (
                            <div key={i} className="flex items-center gap-2 text-[10.5px]">
                              <span className="truncate font-medium text-slate-200">{h.player}</span>
                              <span className="font-mono text-[8.5px] text-slate-500">{h.bucket}</span>
                              <span className="ml-auto font-mono text-[9.5px] tabular text-crimson-soft">{h.samples} samples</span>
                            </div>
                          ))}
                          <div className="pt-1 font-mono text-[8.5px] text-slate-500">
                            {cellInfo.samples} sniper damage events in this cell · {operator.totals.samples} in slice
                          </div>
                        </div>
                      ) : (
                        <p className="mt-2 text-[10.5px] text-slate-500">No sniper damage samples in this cell for the current slice.</p>
                      )
                    ) : cellInfo.rows.length > 0 ? (
                      <div className="mt-2 space-y-1">
                        {cellInfo.rows.map((r, i) => (
                          <div key={i} className="flex items-center gap-2 text-[10.5px]">
                            <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: CATEGORY_COLORS[r.category] ?? "#38BDF8" }} />
                            <span className="truncate font-medium text-slate-200">{r.abilityLabel}</span>
                            <span className="truncate font-mono text-[8px] uppercase tracking-wider text-slate-500">
                              {r.side === "attacker" ? "ATK" : "DEF"} · {r.bucket}
                            </span>
                            <span className="ml-auto shrink-0 font-mono text-[9.5px] tabular text-slate-300">{r.casts}</span>
                          </div>
                        ))}
                        <div className="pt-1 font-mono text-[8.5px] leading-relaxed text-slate-500">
                          {cellInfo.casts} casts in this cell · {cellInfo.rows[0]?.rounds ?? 0} rounds · {cellInfo.rows[0]?.matches ?? 0} matches
                          {cellInfo.rows[0]?.landingEstimates ? ` · ${cellInfo.rows[0].landingEstimates} landing estimates` : ""}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-[10.5px] text-slate-500">No utility rows in this cell for the current slice.</p>
                    )}
                  </div>
                )}
              </div>

              {/* KPI strip */}
              <div className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-5">
                {[
                  {
                    label: heatMode === "operator" ? "Sniper samples" : "Casts in slice",
                    value: heatMode === "operator" ? operator.totals.samples.toLocaleString() : utility.totals.casts.toLocaleString(),
                    accent: "text-white",
                  },
                  { label: "Rounds with event", value: (heatMode === "operator" ? operator.totals.rounds : utility.totals.roundsWithCast).toLocaleString(), accent: "text-white" },
                  { label: "Matches", value: (heatMode === "operator" ? operator.totals.matches : utility.totals.matches).toLocaleString(), accent: "text-white" },
                  {
                    label: "Attack / Defense rounds",
                    value: `${denomAtk != null ? denomAtk.toLocaleString() : "—"} / ${denomDef != null ? denomDef.toLocaleString() : "—"}`,
                    accent: "text-cyan-soft",
                  },
                  {
                    label: heatMode === "operator" ? "Handoffs" : "Inferred landings",
                    value: (heatMode === "operator" ? operator.handoffTotal : utility.totals.landingEstimates).toLocaleString(),
                    accent: heatMode === "operator" ? "text-violet-soft" : "text-amber-soft",
                  },
                ].map((k) => (
                  <div key={k.label} className="rounded-xl border border-edge/80 bg-[#0A1220]/70 px-3 py-2">
                    <div className="truncate font-mono text-[7.5px] uppercase tracking-[0.12em] text-slate-500">{k.label}</div>
                    <div className={cn("mt-1 font-mono text-[17px] font-bold leading-none tabular", k.accent)}>{k.value}</div>
                  </div>
                ))}
              </div>
              <div className="shrink-0 text-center font-mono text-[8px] uppercase tracking-[0.16em] text-slate-600">
                Original schematic floorplan — not official map artwork · aggregate GRID data, no raw events redistributed
              </div>
            </div>
          </main>

          {/* RIGHT INSPECTOR DRAWER */}
          <aside className="flex w-[384px] shrink-0 flex-col border-l border-edge bg-[#080E1A]/70">
            <div className="no-scrollbar flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-edge px-2 pt-2" role="tablist" aria-label="Inspector">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => selectTab(t.id)}
                  className={cn("relative shrink-0 rounded-t-lg px-2.5 py-2 text-[11px] font-semibold transition-colors", tab === t.id ? "text-white" : "text-slate-500 hover:text-slate-300")}
                >
                  {t.label}
                  {tab === t.id && <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-cyan" />}
                </button>
              ))}
            </div>

            {tab === "brief" && (
              <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3.5 py-3.5">
                <div className="mb-2.5 flex items-center justify-between">
                  <div>
                    <div className="label-caps">Scouting brief</div>
                    <div className="mt-0.5 text-[12.5px] font-semibold text-white">
                      {teamDisplay(team)} · {mapTxt}
                    </div>
                  </div>
                  <span className="chip border-cyan/30 bg-cyan/[0.08] !text-[8.5px] !text-cyan-soft">{insights.length} tendencies</span>
                </div>
                {insights.length === 0 ? (
                  <div className="rounded-xl border border-edge/70 bg-[#070D19]/70 px-3 py-6 text-center">
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">No tendencies for this slice</div>
                    <p className="mx-auto mt-2 max-w-[260px] text-[11.5px] leading-relaxed text-slate-500">
                      Try clearing the map filter or picking another opponent. The brief fills from curated cards plus dynamic cards computed from the committed aggregates.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {insights.map((ins) => (
                      <InsightCard key={ins.id} insight={ins} onClick={focusInsight} />
                    ))}
                  </div>
                )}
                <CoverageSummary />
                <div className="mt-3 rounded-xl border border-edge/70 bg-[#070D19]/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-slate-500">
                  Click a card to slice the map to that tendency. Percentages use observed round denominators; the grey band is the 95% Wilson interval.
                </div>
              </div>
            )}

            {tab === "utility" && (
              <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
                <UtilityPanel profile={utility} kind={kind} team={teamDisplay(team)} mapLabel={mapTxt} onPickAbility={focusAbility} onPickZone={focusZone} />
              </div>
            )}

            {tab === "operator" && (
              <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
                <OperatorPanel profile={operator} team={teamDisplay(team)} mapLabel={mapTxt} />
              </div>
            )}

            {tab === "self" && (
              <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
                <SelfScoutPanel
                  mapId={mapId}
                  onOpenTeam={(t) => {
                    changeTeam(t);
                    setTab("brief");
                  }}
                  onOpenAnalyst={() => setTab("analyst")}
                />
              </div>
            )}

            {tab === "analyst" && (
              <div className="min-h-0 flex-1">
                <GridAnalystChat team={team} mapId={mapId} connected={connected} />
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
