"use client";

import { BUY_TIERS, ROLE_COLORS, ROLES, type BuyTier, type FilterState, type MatchPayload, type OutcomeFilter, type Role, type RoundSummary } from "@/lib/types";
import { AMBER, buyTierColor, cn, FOCUS_COLOR, fmtDiff, opponentOf, OPP_COLOR } from "@/lib/analytics";
import { RoleIcon, SideIcon } from "@/components/RoleIcon";

interface Props {
  payload: MatchPayload;
  filters: FilterState;
  filteredRounds: RoundSummary[];
  selectedRoundNo: number;
  onFiltersChange: (next: FilterState) => void;
  onSelectRound: (roundNo: number) => void;
  onResetFilters: () => void;
}

const OUTCOMES: { key: OutcomeFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "c9_win", label: "C9 Wins" },
  { key: "opp_win", label: "Opp Wins" },
  { key: "planted", label: "Planted" },
];

function tierShort(tier: BuyTier): string {
  return tier === "Full Buy" ? "FULL" : tier === "Pistol" ? "PIST" : tier.toUpperCase();
}

export function LeftFilterRail({ payload, filters, filteredRounds, selectedRoundNo, onFiltersChange, onSelectRound, onResetFilters }: Props) {
  const focus = payload.match.teams.find((t) => t.is_focus);
  const opp = opponentOf(payload);
  const wins = filteredRounds.filter((r) => r.c9_won).length;
  const losses = filteredRounds.length - wins;
  const winRate = filteredRounds.length ? Math.round((wins / filteredRounds.length) * 100) : 0;

  const toggleTier = (tier: BuyTier) => {
    const has = filters.buyTiers.includes(tier);
    const next = has ? filters.buyTiers.filter((t) => t !== tier) : [...filters.buyTiers, tier];
    onFiltersChange({ ...filters, buyTiers: BUY_TIERS.filter((t) => next.includes(t)) });
  };
  const toggleRole = (role: Role) => {
    const has = filters.roles.includes(role);
    const next = has ? filters.roles.filter((r) => r !== role) : [...filters.roles, role];
    onFiltersChange({ ...filters, roles: ROLES.filter((r) => next.includes(r)) });
  };

  const isDefault =
    filters.perspective === "attack" &&
    filters.buyTiers.length === BUY_TIERS.length &&
    filters.roles.length === ROLES.length &&
    filters.outcome === "all";

  return (
    <aside className="glass flex h-full w-[280px] shrink-0 flex-col overflow-hidden rounded-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-edge px-4 pb-3 pt-3.5">
        <div>
          <div className="flex items-center gap-2">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" className="text-cyan-soft" aria-hidden="true">
              <path d="M2.2 3.4h11.6L9.4 8.5v4.1l-2.8 1.2V8.5L2.2 3.4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-white">Tactical Filters</h2>
          </div>
          <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-600">Slice the round sample · {payload.map.name}</p>
        </div>
        <button
          type="button"
          onClick={onResetFilters}
          disabled={isDefault}
          className="btn-ghost !px-2 !py-1 font-mono text-[9px] uppercase tracking-wider disabled:opacity-30"
          title="Reset all filters"
        >
          Reset
        </button>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-3 px-4 py-3">
          {/* Perspective */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <span className="label-caps">Perspective · {focus?.short_name ?? "C9"}</span>
              <span className="font-mono text-[9px] text-slate-600">side</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-edge-2/80 bg-[#070D18]/80 p-1">
              {(["attack", "defense"] as const).map((side) => {
                const active = filters.perspective === side;
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => onFiltersChange({ ...filters, perspective: side })}
                    className={cn(
                      "flex items-center justify-center gap-2 rounded-lg border px-2 py-2 text-[11px] font-semibold transition-all",
                      active
                        ? "border-cyan/55 bg-gradient-to-b from-cyan/25 to-cyan/10 text-cyan-50 shadow-glow-cyan"
                        : "border-transparent text-slate-500 hover:bg-white/[0.03] hover:text-slate-300",
                    )}
                    aria-pressed={active}
                  >
                    <SideIcon side={side} size={14} />
                    {side === "attack" ? "Attack" : "Defense"}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[9px] text-slate-600">
              <span>{filters.perspective === "attack" ? `${focus?.short_name ?? "C9"} attacking` : `${focus?.short_name ?? "C9"} defending`}</span>
              <span>{payload.rounds.filter((r) => r.c9_side === filters.perspective).length} rounds in half</span>
            </div>
          </section>

          <div className="divider" />

          {/* Buy tiers */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <span className="label-caps">Buy Tier · {focus?.short_name ?? "C9"}</span>
              <span className="font-mono text-[9px] text-slate-600">{filters.buyTiers.length}/{BUY_TIERS.length}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BUY_TIERS.map((tier) => {
                const active = filters.buyTiers.includes(tier);
                const color = buyTierColor(tier);
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => toggleTier(tier)}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10px] font-medium transition-all",
                      active ? "text-slate-100" : "border-edge-2/70 bg-[#0A1220]/50 text-slate-600 hover:text-slate-400",
                    )}
                    style={active ? { borderColor: `${color}88`, backgroundColor: `${color}1c`, boxShadow: `inset 0 0 12px ${color}12` } : undefined}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full transition-opacity", active ? "opacity-100" : "opacity-30")} style={{ backgroundColor: color }} />
                    {tier}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Roles */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <span className="label-caps">Role Overlay</span>
              <span className="font-mono text-[9px] text-slate-600">{filters.roles.length}/{ROLES.length}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {ROLES.map((role) => {
                const active = filters.roles.includes(role);
                const color = ROLE_COLORS[role];
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => toggleRole(role)}
                    aria-pressed={active}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-medium transition-all",
                      active ? "text-slate-100" : "border-edge-2/70 bg-[#0A1220]/50 text-slate-600 hover:text-slate-400",
                    )}
                    style={active ? { borderColor: `${color}70`, backgroundColor: `${color}14` } : undefined}
                  >
                    <span style={{ color: active ? color : "#475569" }}>
                      <RoleIcon role={role} size={13} />
                    </span>
                    {role}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Round outcome */}
          <section>
            <div className="mb-2 label-caps">Round Outcome</div>
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-edge-2/80 bg-[#070D18]/80 p-1">
              {OUTCOMES.map((o) => {
                const active = filters.outcome === o.key;
                return (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => onFiltersChange({ ...filters, outcome: o.key })}
                    className={cn(
                      "rounded-md px-1 py-1 text-center text-[9.5px] font-medium transition-all",
                      active
                        ? o.key === "opp_win"
                          ? "bg-crimson/20 text-crimson-soft"
                          : o.key === "planted"
                            ? "bg-amber/20 text-amber-soft"
                            : "bg-cyan/20 text-cyan-soft"
                        : "text-slate-500 hover:bg-white/[0.03] hover:text-slate-300",
                    )}
                    aria-pressed={active}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <div className="divider" />

        {/* Round log */}
        <div className="flex items-center justify-between px-4 pb-2 pt-3">
          <div className="flex items-center gap-2">
            <span className="label-caps !text-slate-300">Round Log</span>
            <span className="rounded border border-edge-2 bg-[#0A1220] px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
              {filteredRounds.length}/{payload.rounds.length}
            </span>
          </div>
          <span className="font-mono text-[8.5px] uppercase tracking-wider text-slate-600">buy diff · MVP</span>
        </div>

        <div className="space-y-1 px-2.5 pb-3">
          {filteredRounds.length === 0 && (
            <div className="mx-1 rounded-xl border border-dashed border-edge-2 px-3 py-6 text-center">
              <div className="text-[11.5px] font-medium text-slate-400">No rounds match this slice</div>
              <p className="mt-1 text-[10px] leading-relaxed text-slate-600">Loosen the buy-tier, role or outcome filter — or reset the rail.</p>
              <button type="button" onClick={onResetFilters} className="btn mt-3 !py-1 !text-[10px]">
                Reset filters
              </button>
            </div>
          )}
          {filteredRounds.map((r) => {
            const active = r.round === selectedRoundNo;
            const diff = r.buy_diff_c9;
            return (
              <button
                key={r.round}
                type="button"
                onClick={() => onSelectRound(r.round)}
                className={cn(
                  "group relative flex w-full flex-col gap-0.5 overflow-hidden rounded-lg border px-2.5 py-1.5 text-left transition-all duration-150",
                  active
                    ? "border-cyan/50 bg-gradient-to-r from-cyan/[0.13] via-cyan/[0.05] to-transparent shadow-[inset_0_0_20px_rgba(0,174,239,.06)]"
                    : "border-transparent bg-[#080F1B]/40 hover:border-edge-2 hover:bg-white/[0.025]",
                )}
                aria-pressed={active}
              >
                {active && <span className="absolute bottom-1.5 left-0 top-1.5 w-[2.5px] rounded-r-full bg-cyan shadow-[0_0_8px_rgba(0,174,239,.8)]" />}
                <div className="flex items-center gap-1.5">
                  <span className={cn("mono w-[26px] text-[12px] font-semibold tabular", active ? "text-cyan-soft" : "text-slate-300")}>R{String(r.round).padStart(2, "0")}</span>
                  {r.site && (
                    <span className="flex h-[17px] w-[17px] items-center justify-center rounded border border-edge-2 bg-[#0B1526] font-mono text-[9px] font-bold text-slate-300">
                      {r.site}
                    </span>
                  )}
                  <span className={cn("mono text-[10px] font-semibold tabular", diff > 0 ? "text-emerald-soft" : diff < 0 ? "text-crimson-soft" : "text-slate-500")}>
                    {fmtDiff(diff)}
                  </span>
                  {r.planted && (
                    <span title="Spike planted" className="text-amber">
                      <svg width="8" height="9" viewBox="0 0 8 9" fill="currentColor" aria-hidden="true"><path d="M4 .5 7.8 8H.2L4 .5Z" /></svg>
                    </span>
                  )}
                  {r.clutch && <span className="rounded border border-amber/40 bg-amber/10 px-1 font-mono text-[7.5px] font-semibold uppercase tracking-wider text-amber-soft">Clutch</span>}
                  <span className="ml-auto mono text-[9px] tabular text-slate-500">
                    {r.score_c9}–{r.score_opp}
                  </span>
                  <span
                    className={cn(
                      "flex h-[17px] w-[17px] items-center justify-center rounded font-mono text-[9px] font-bold",
                      r.c9_won ? "bg-cyan/15 text-cyan-soft" : "bg-crimson/15 text-crimson-soft",
                    )}
                    title={r.c9_won ? "Cloud9 win" : "Opponent win"}
                  >
                    {r.c9_won ? "W" : "L"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 pl-[32px]">
                  <span className="inline-flex items-center gap-1 font-mono text-[8.5px] uppercase tracking-wider text-slate-500">
                    <span className="h-1 w-1 rounded-full" style={{ backgroundColor: buyTierColor(r.buy_tier_c9) }} />
                    {tierShort(r.buy_tier_c9)}
                  </span>
                  <span className="font-mono text-[8px] text-slate-700">vs</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[8.5px] uppercase tracking-wider text-slate-600">
                    <span className="h-1 w-1 rounded-full opacity-70" style={{ backgroundColor: buyTierColor(r.buy_tier_opp) }} />
                    {tierShort(r.buy_tier_opp)}
                  </span>
                  <span className="ml-auto max-w-[92px] truncate text-[9.5px] text-slate-500" title={`Round MVP: ${r.mvp_name} (${r.mvp_agent})`}>
                    <span className="text-slate-600">MVP</span> {r.mvp_name}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Footer slice summary */}
      <div className="shrink-0 border-t border-edge bg-[#080F1B]/70 px-4 py-3">
        <div className="flex items-end justify-between">
          <div>
            <div className="label-caps !text-[9px]">Slice record · {focus?.short_name ?? "C9"}</div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono">
              <span className="text-[16px] font-semibold text-cyan-soft">{wins}W</span>
              <span className="text-[10px] text-slate-600">/</span>
              <span className="text-[16px] font-semibold text-crimson-soft">{losses}L</span>
              <span className="ml-1 text-[10px] text-slate-500">{filteredRounds.length ? `${winRate}%` : "—"}</span>
            </div>
          </div>
          <div className="text-right font-mono text-[9px] leading-relaxed text-slate-600">
            <div>{payload.map.layout}</div>
            <div className="text-slate-700">vs {opp.short}</div>
          </div>
        </div>
        <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-[#16233A]">
          <div className="h-full rounded-l-full transition-all duration-500" style={{ width: `${winRate}%`, background: `linear-gradient(90deg, ${FOCUS_COLOR}, #38C8FF)` }} />
          <div className="h-full flex-1" style={{ background: `${OPP_COLOR}55` }} />
        </div>
      </div>
    </aside>
  );
}
