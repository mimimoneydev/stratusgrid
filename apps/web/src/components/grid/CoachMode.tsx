"use client";

import { useEffect, useMemo, useState } from "react";
import {
  GRID_BUNDLE,
  GRID_OVERVIEW,
  computeOperatorProfile,
  computeUtilityProfile,
  denominatorFor,
  getGridInsights,
  mapLabel,
  mapMeta,
  teamDisplay,
} from "@/lib/gridReal";
import type { GridInsight } from "@/lib/gridTypes";
import { cn } from "@/lib/analytics";
import { buildPlaybookMarkdown, playbookFilename } from "@/lib/playbook";
import { RealMapSvg, type MapHeatCell } from "./RealMapSvg";
import { InsightCard, evidenceLine, soWhat } from "./InsightCard";

interface Props {
  team: string;
  mapId: string | null;
  onTeamChange: (team: string) => void;
  onMapChange: (mapId: string | null) => void;
  onOpenAnalyst: (team?: string) => void;
  onOpenSelfScout: () => void;
}

const STEPS = [
  { n: 1, title: "Pick the matchup", sub: "Opponent + map" },
  { n: 2, title: "Read three tendencies", sub: "Plain-language, with sample sizes" },
  { n: 3, title: "Counter blueprint", sub: "What to do about each one" },
];

export function CoachMode({ team, mapId, onTeamChange, onMapChange, onOpenAnalyst, onOpenSelfScout }: Props) {
  const [step, setStep] = useState(1);
  const [query, setQuery] = useState("");
  const [cardIdx, setCardIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCardIdx(0);
    setCopied(false);
  }, [team, mapId]);

  const teamRow = useMemo(() => GRID_BUNDLE.teams.find((t) => t.team === team) ?? null, [team]);
  const teamMaps = teamRow?.maps ?? [];
  const insights = useMemo(() => getGridInsights(team, mapId, 6), [team, mapId]);
  const top = insights.slice(0, 3);
  const active = top[Math.min(cardIdx, Math.max(0, top.length - 1))] ?? null;
  const utility = useMemo(() => computeUtilityProfile({ team, map: mapId }), [team, mapId]);
  const operator = useMemo(() => computeOperatorProfile({ team, map: mapId }), [team, mapId]);
  const meta = mapId ? mapMeta(mapId) : null;
  const denomAtk = mapId ? denominatorFor(team, mapId, "attacker") : null;
  const denomDef = mapId ? denominatorFor(team, mapId, "defender") : null;

  const teams = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = GRID_OVERVIEW.teams.filter((t) => (q ? t.team.toLowerCase().includes(q) : true));
    return rows.slice(0, q ? 24 : 12);
  }, [query]);

  const activeCells: MapHeatCell[] = useMemo(() => {
    if (!active) return [];
    if (active.heat?.length) {
      return active.heat.map((h) => ({
        bx: h.bx,
        by: h.by,
        weight: h.weight,
        rounds: active.evidence.rounds ?? 0,
        matches: active.evidence.matches ?? 0,
      }));
    }
    const rows = utility.rows.filter((r) => r.zone === active.zone).slice(0, 12);
    return rows.map((r) => ({ bx: r.bx, by: r.by, weight: r.casts, rounds: r.rounds, matches: r.matches }));
  }, [active, utility.rows]);

  const pickTeam = (t: string) => {
    onTeamChange(t);
    const row = GRID_BUNDLE.teams.find((x) => x.team === t);
    if (row && (!mapId || !row.maps.includes(mapId))) {
      onMapChange(row.maps.includes("fracture") ? "fracture" : row.maps[0] ?? null);
    }
  };

  const briefText = useMemo(() => {
    const lines: string[] = [];
    lines.push(`StratusGrid counter brief — Cloud9 vs ${teamDisplay(team)} · ${mapId ? mapLabel(mapId) : "all maps"}`);
    lines.push(`Source: official GRID hackathon corpus (${GRID_OVERVIEW.coverage.series} series, ${GRID_OVERVIEW.coverage.rounds.toLocaleString()} rounds)`);
    lines.push("");
    top.forEach((ins, i) => {
      const ev = evidenceLine(ins);
      lines.push(`${i + 1}. ${ins.abilityLabel ?? ins.category} → ${ins.zone}${ins.bucket && ins.bucket !== "all" ? ` · ${ins.bucket}` : ""}${ins.side ? ` · ${ins.side}` : ""}`);
      lines.push(`   Evidence: ${ev.text}`);
      lines.push(`   So what: ${soWhat(ins)}`);
      lines.push(`   Action: ${ins.counter}`);
      lines.push("");
    });
    if (operator.handoffTotal > 0) lines.push(`Sniper handoffs: ${operator.handoffTotal} recorded holder changes (${operator.handoffs.length} team-map rows).`);
    return lines.join("\n");
  }, [team, mapId, top, operator]);

  const copyBrief = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(briefText);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      // Fallback for non-secure contexts / denied clipboard permission.
      try {
        const ta = document.createElement("textarea");
        ta.value = briefText;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 2200);
  };

  const downloadPlaybook = () => {
    const blob = new Blob([buildPlaybookMarkdown(team, mapId)], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = playbookFilename(team, mapId);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Revoke once the click has handed the blob to the browser's download manager.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const smallSample = (ins: GridInsight) => {
    const ev = ins.evidence;
    const n = ev.possessionRounds ?? ev.rounds ?? 0;
    return n > 0 && n < 8;
  };

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1280px] px-5 py-5">
        {/* Stepper */}
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {STEPS.map((s, i) => {
            const state = s.n === step ? "current" : s.n < step ? "done" : "todo";
            return (
              <div key={s.n} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => s.n <= step && setStep(s.n)}
                  disabled={s.n > step}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all",
                    state === "current" && "border-amber/55 bg-amber/[0.08] shadow-glow-amber",
                    state === "done" && "border-edge-2 bg-[#0A1220]/70 hover:border-amber/40",
                    state === "todo" && "cursor-default border-edge/70 bg-[#080E1A]/50 opacity-60",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-bold",
                      state === "current" && "bg-amber/25 text-amber-soft",
                      state === "done" && "bg-emerald/15 text-emerald-soft",
                      state === "todo" && "bg-white/[0.04] text-slate-500",
                    )}
                  >
                    {state === "done" ? "✓" : s.n}
                  </span>
                  <span>
                    <span className={cn("block text-[12px] font-semibold", state === "current" ? "text-white" : "text-slate-300")}>{s.title}</span>
                    <span className="block font-mono text-[8.5px] uppercase tracking-[0.12em] text-slate-500">{s.sub}</span>
                  </span>
                </button>
                {i < STEPS.length - 1 && <span className="hidden h-px w-6 bg-edge-2 sm:block" />}
              </div>
            );
          })}
          <div className="ml-auto hidden font-mono text-[9px] uppercase tracking-[0.14em] text-slate-600 lg:block">
            Guided flow · no analytics background needed
          </div>
        </div>

        {/* STEP 1 */}
        {step === 1 && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <section className="glass rounded-2xl p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="label-caps">Step 1 · Opponent</div>
                  <h2 className="mt-1 text-[17px] font-bold tracking-tight text-white">Who are we preparing for?</h2>
                </div>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${GRID_OVERVIEW.teams.length} teams…`}
                  className="h-9 w-[190px] rounded-lg border border-edge-2 bg-[#070D18] px-3 text-[12px] text-slate-200 placeholder:text-slate-600 focus:border-cyan/50 focus:outline-none"
                  aria-label="Search teams"
                />
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
                Every team here is backed by real series from the official GRID starter corpus. Cloud9 rows are your own self-scout.
              </p>
              <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {teams.map((t) => {
                  const selected = t.team === team;
                  const isC9 = t.team.startsWith("Cloud9");
                  return (
                    <button
                      key={t.team}
                      type="button"
                      onClick={() => pickTeam(t.team)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all",
                        selected ? "border-amber/60 bg-amber/[0.08]" : "border-edge/80 bg-[#0A1220]/60 hover:border-edge-2",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-[9px] font-bold",
                          isC9 ? "border border-violet/40 bg-violet/10 text-violet-soft" : "border border-crimson/30 bg-crimson/10 text-crimson-soft",
                        )}
                      >
                        {teamDisplay(t.team).slice(0, 2).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[12px] font-semibold text-slate-100">{teamDisplay(t.team)}</span>
                          {isC9 && <span className="chip !border-violet/40 !bg-violet/10 !px-1 !py-0 !text-[7.5px] !text-violet-soft">SELF</span>}
                        </span>
                        <span className="mt-0.5 block font-mono text-[8.5px] uppercase tracking-wider text-slate-500">
                          {t.matches} series · {t.maps.length} maps
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {teams.length === 0 && <div className="mt-4 rounded-lg border border-edge/70 px-3 py-4 text-center text-[11.5px] text-slate-500">No team matches “{query}”.</div>}
            </section>

            <section className="glass rounded-2xl p-4">
              <div className="label-caps">Step 1 · Map &amp; sample check</div>
              <h2 className="mt-1 text-[17px] font-bold tracking-tight text-white">
                {teamDisplay(team)} <span className="text-slate-500">on</span> {mapId ? mapLabel(mapId) : "any map"}
              </h2>

              <div className="mt-3">
                <div className="mb-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">Maps in sample</div>
                <div className="flex flex-wrap gap-1.5">
                  {teamMaps.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onMapChange(m)}
                      className={cn("chip !text-[9px]", mapId === m ? "chip-on" : "chip-off")}
                    >
                      {mapLabel(m)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                {[
                  { label: "Series in corpus", value: teamRow?.matches ?? 0 },
                  { label: "Utility casts (slice)", value: utility.totals.casts.toLocaleString() },
                  { label: "Sniper damage samples", value: operator.totals.samples.toLocaleString() },
                  { label: "Sniper buy rounds", value: operator.totals.possessionRounds.toLocaleString() },
                ].map((k) => (
                  <div key={k.label} className="rounded-xl border border-edge/80 bg-[#070D19]/70 px-3 py-2.5">
                    <div className="font-mono text-[8px] uppercase tracking-[0.12em] text-slate-500">{k.label}</div>
                    <div className="mt-1 font-mono text-[19px] font-bold leading-none tabular text-white">{k.value}</div>
                  </div>
                ))}
              </div>

              <div className="mt-3 rounded-xl border border-edge/70 bg-[#070D19]/60 px-3 py-2.5">
                <div className="flex items-center justify-between font-mono text-[8.5px] uppercase tracking-[0.13em] text-slate-500">
                  <span>Round denominator</span>
                  <span className="text-slate-400">{denomAtk != null || denomDef != null ? "observed rounds in corpus" : "not in slice"}</span>
                </div>
                <div className="mt-1.5 flex gap-2">
                  <div className="flex-1 rounded-lg border border-edge/70 bg-[#0A1220]/70 px-2.5 py-1.5">
                    <div className="font-mono text-[8px] uppercase tracking-wider text-slate-500">Attack rounds</div>
                    <div className="font-mono text-[14px] font-bold tabular text-cyan-soft">{denomAtk != null ? denomAtk.toLocaleString() : "—"}</div>
                  </div>
                  <div className="flex-1 rounded-lg border border-edge/70 bg-[#0A1220]/70 px-2.5 py-1.5">
                    <div className="font-mono text-[8px] uppercase tracking-wider text-slate-500">Defense rounds</div>
                    <div className="font-mono text-[14px] font-bold tabular text-emerald-soft">{denomDef != null ? denomDef.toLocaleString() : "—"}</div>
                  </div>
                </div>
                {(denomAtk == null && denomDef == null) && (
                  <p className="mt-1.5 text-[10.5px] leading-relaxed text-slate-500">
                    No round denominator for this team-map in the bundle yet, so cards will show raw round counts (n) without a percentage. Cloud9 slices always carry full denominators.
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={!mapId || top.length === 0}
                  className="btn-primary h-10 px-4 text-[12.5px]"
                >
                  Build scouting brief
                  <svg width="13" height="13" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M2.5 6h7M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button type="button" onClick={() => pickTeam("Cloud9")} className="btn h-10 text-[12px]">
                  Scout Cloud9 instead
                </button>
              </div>
              {(!mapId || top.length === 0) && (
                <p className="mt-2 font-mono text-[9.5px] text-amber/80">
                  {!mapId ? "Pick a map to continue." : "No tendencies clear the sample threshold for this matchup yet — try another map."}
                </p>
              )}
            </section>
          </div>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,0.98fr)_minmax(0,1.02fr)]">
            <section className="glass rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="label-caps">Step 2 · Top tendencies</div>
                  <h2 className="mt-1 text-[17px] font-bold tracking-tight text-white">
                    {teamDisplay(team)} on {mapId ? mapLabel(mapId) : "all maps"}
                  </h2>
                </div>
                <span className="chip border-amber/35 bg-amber/10 !text-[8.5px] !text-amber-soft">3 cards · ranked by sample</span>
              </div>
              <div className="mt-3 space-y-2.5">
                {top.map((ins, i) => (
                  <InsightCard key={ins.id} insight={ins} active={i === cardIdx} onClick={() => setCardIdx(i)} actionLabel="Show hot zones" />
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setStep(1)} className="btn h-9 text-[12px]">
                  ← Back
                </button>
                <button type="button" onClick={() => setStep(3)} className="btn-primary h-9 px-3.5 text-[12px]">
                  Build counter blueprint
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M2.5 6h7M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button type="button" onClick={onOpenSelfScout} className="btn-ghost h-9 text-[11.5px]">
                  Also scout our own patterns
                </button>
              </div>
            </section>

            <section className="glass flex min-h-0 flex-col rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="label-caps">Hot zones · {active?.abilityLabel ?? "tendency"}</div>
                  <div className="mt-1 text-[13px] font-semibold text-white">
                    {active ? `${active.zone} · ${active.bucket && active.bucket !== "all" ? active.bucket : "all windows"}` : "No tendency selected"}
                  </div>
                </div>
                {active && (
                  <span className="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                    {active.evidence.casts ?? active.evidence.rounds ?? 0} casts · {active.evidence.rounds ?? 0} rounds
                  </span>
                )}
              </div>
              <div className="relative mx-auto mt-3 aspect-square w-full max-w-[520px]">
                {meta ? (
                  <RealMapSvg
                    meta={meta}
                    cells={activeCells}
                    mode={active?.category === "operator" ? "operator" : "utility"}
                    color={active?.category === "operator" ? "#F43F5E" : "#38BDF8"}
                    selectedCell={null}
                    onSelectCell={() => undefined}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center rounded-2xl border border-edge text-[11.5px] text-slate-500">No map selected</div>
                )}
              </div>
              {active && (
                <div className="mt-3 rounded-xl border border-edge/70 bg-[#070D19]/70 px-3 py-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[8.5px] uppercase tracking-[0.13em] text-slate-500">Evidence</span>
                    <span className="font-mono text-[9.5px] text-slate-300">{evidenceLine(active).text}</span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-400">{soWhat(active)}</p>
                </div>
              )}
            </section>
          </div>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <section className="glass rounded-2xl p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="label-caps">Step 3 · Counter blueprint</div>
                  <h2 className="mt-1 text-[17px] font-bold tracking-tight text-white">
                    {team.startsWith("Cloud9") ? `Cloud9 self-scout · ${mapId ? mapLabel(mapId) : "all maps"}` : `Cloud9 vs ${teamDisplay(team)} · ${mapId ? mapLabel(mapId) : "all maps"}`}
                  </h2>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => void copyBrief()} className="btn h-8 text-[11px]">
                    {copied ? "Copied ✓" : "Copy brief"}
                  </button>
                  <button type="button" onClick={downloadPlaybook} className="btn h-8 text-[11px]">
                    Download playbook
                  </button>
                </div>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
                Each action maps one-to-one to a tendency from Step 2. The sample line is the evidence a coach can check.
              </p>

              <div className="mt-3 space-y-2.5">
                {top.map((ins, i) => {
                  const ev = evidenceLine(ins);
                  return (
                    <div key={ins.id} className="rounded-xl border border-edge bg-[#0A1220]/80 p-3">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-amber/45 bg-amber/15 font-mono text-[10px] font-bold text-amber-soft">
                          P{i + 1}
                        </span>
                        <span className="truncate text-[12.5px] font-semibold text-white">
                          {ins.abilityLabel ?? ins.category} → {ins.zone}
                        </span>
                        {ins.side && <span className="chip !px-1.5 !py-0.5 !text-[8px] chip-off">{ins.side === "attacker" ? "vs attack" : "vs defense"}</span>}
                        {smallSample(ins) && <span className="chip !border-amber/40 !bg-amber/10 !px-1.5 !py-0.5 !text-[8px] !text-amber-soft">small sample</span>}
                        <span className="ml-auto hidden shrink-0 font-mono text-[8.5px] text-slate-500 sm:block">
                          {ins.bucket && ins.bucket !== "all" ? ins.bucket : "all windows"}
                        </span>
                      </div>
                      <p className="mt-2 text-[12px] leading-relaxed text-slate-200">{ins.counter}</p>
                      <div className="mt-2 flex items-center gap-2 font-mono text-[8.5px] text-slate-500">
                        <span className="uppercase tracking-[0.12em] text-slate-600">Evidence</span>
                        <span className="truncate">{ev.text}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setStep(2)} className="btn h-9 text-[12px]">
                  ← Back to tendencies
                </button>
                <button type="button" onClick={() => onOpenAnalyst(team)} className="btn-primary h-9 px-3.5 text-[12px]">
                  Open in Analyst Room
                </button>
                <button type="button" onClick={onOpenSelfScout} className="btn h-9 text-[12px]">
                  Scout Cloud9 patterns
                </button>
                <button type="button" onClick={() => { setStep(1); setQuery(""); }} className="btn-ghost h-9 text-[11.5px]">
                  Start over
                </button>
              </div>
            </section>

            <section className="space-y-4">
              <div className="glass rounded-2xl p-4">
                <div className="label-caps">Sample-size check</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">How much evidence sits behind each recommendation.</p>
                <div className="mt-3 space-y-2">
                  {top.map((ins, i) => {
                    const ev = evidenceLine(ins);
                    return (
                      <div key={ins.id} className="rounded-xl border border-edge/80 bg-[#070D19]/70 px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[9px] font-bold text-amber-soft">P{i + 1}</span>
                          <span className="truncate text-[11.5px] font-medium text-slate-200">{ins.zone}</span>
                          {smallSample(ins) && <span className="ml-auto font-mono text-[8px] uppercase tracking-wider text-amber-soft">directional only</span>}
                        </div>
                        <div className="mt-1 font-mono text-[9px] leading-relaxed text-slate-400">{ev.text}</div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    { label: "Casts in slice", value: utility.totals.casts.toLocaleString() },
                    { label: "Sniper samples", value: operator.totals.samples.toLocaleString() },
                    { label: "Handoffs", value: operator.handoffTotal.toLocaleString() },
                  ].map((k) => (
                    <div key={k.label} className="rounded-lg border border-edge/70 bg-[#0A1220]/70 px-2 py-2">
                      <div className="font-mono text-[7.5px] uppercase tracking-[0.1em] text-slate-500">{k.label}</div>
                      <div className="mt-0.5 font-mono text-[14px] font-bold tabular text-white">{k.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass rounded-2xl p-4">
                <div className="label-caps">Go deeper</div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                  The Analyst Room lets you filter by side, utility window, ability and layer, inspect cast-origin vs inferred-landing placement, open the full sniper profiler and ask the grounded GRID analyst follow-up questions.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => onOpenAnalyst(team)} className="btn-primary h-9 text-[12px]">
                    Open Analyst Room
                  </button>
                  <button type="button" onClick={onOpenSelfScout} className="btn h-9 text-[12px]">
                    Cloud9 self-scout
                  </button>
                </div>
                <div className="mt-3 rounded-lg border border-emerald/20 bg-emerald/[0.04] px-2.5 py-2 font-mono text-[8.5px] leading-relaxed text-slate-500">
                  <span className="text-emerald-soft">Source:</span> official GRID hackathon corpus — {GRID_OVERVIEW.coverage.series} series · {GRID_OVERVIEW.coverage.rounds.toLocaleString()} rounds · {GRID_OVERVIEW.coverage.maps} maps. Cloud9 slice: {GRID_OVERVIEW.cloud9Coverage.series} series · {GRID_OVERVIEW.cloud9Coverage.rounds.toLocaleString()} rounds.
                  {denomAtk != null || denomDef != null
                    ? ` Round denominator for this slice: ${denomAtk != null ? `${denomAtk.toLocaleString()} attack` : "— attack"} / ${denomDef != null ? `${denomDef.toLocaleString()} defense` : "— defense"} rounds.`
                    : ""}
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
