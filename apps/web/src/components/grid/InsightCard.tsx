"use client";

import type { GridInsight } from "@/lib/gridTypes";
import { CATEGORY_COLORS, CATEGORY_LABELS, SIDE_LABELS, pct, round3 } from "@/lib/gridReal";
import { cn } from "@/lib/analytics";

/** Plain-language "so what" for a coach with no analytics background. */
export function soWhat(ins: GridInsight): string {
  const zone = ins.zone || "the key angle";
  const agent = ins.agent ? ins.agent.replace(/^\w/, (c) => c.toUpperCase()) : null;
  const timing = ins.bucket === "0-20s" ? "early in the round" : ins.bucket === "20-40s" ? "mid-round" : "late in the round";
  const side = ins.side === "attacker" ? "on attack" : ins.side === "defender" ? "on defense" : "";
  if (ins.category === "operator") {
    return `Their sniper owns ${zone} ${timing}${side ? ` ${side}` : ""}. Whoever holds it gets the first long angle for free.`;
  }
  if (ins.category === "placeable") {
    return `${agent ? `${agent}'s` : "Pre-placed"} setup anchors ${zone} ${timing}${side ? ` ${side}` : ""}. You will walk into it unless it is cleared first.`;
  }
  if (ins.category === "smoke") return `Smoke lands on ${zone} ${timing}${side ? ` ${side}` : ""} to cut the cross or block the plant.`;
  if (ins.category === "flash") return `A flash comes out of ${zone} ${timing}${side ? ` ${side}` : ""} to win the first peek.`;
  if (ins.category === "recon") return `Recon sweeps ${zone} ${timing}${side ? ` ${side}` : ""} to find your stack before the hit.`;
  return `Stall utility drops on ${zone} ${timing}${side ? ` ${side}` : ""} to slow your push.`;
}

/** Wilson confidence-interval strip: point estimate + 95% interval on a 0-100% track. */
export function EvidenceBar({ share, ci, color = "#38C8FF" }: { share: number; ci?: number[] | null; color?: string }) {
  const lo = ci && ci.length === 2 ? Math.max(0, Math.min(1, ci[0])) : Math.max(0, share - 0.08);
  const hi = ci && ci.length === 2 ? Math.max(0, Math.min(1, ci[1])) : Math.min(1, share + 0.08);
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#101B2E]">
      <div className="absolute inset-y-0 rounded-full bg-white/[0.06]" style={{ left: `${lo * 100}%`, width: `${Math.max(1.5, (hi - lo) * 100)}%` }} />
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(1.5, share * 100)}%`, background: `linear-gradient(90deg, ${color}22, ${color})` }} />
      <div className="absolute top-1/2 h-3 w-[2px] -translate-y-1/2 rounded-full bg-white" style={{ left: `calc(${Math.max(0, Math.min(100, share * 100))}% - 1px)` }} />
    </div>
  );
}

export function evidenceLine(ins: GridInsight): { share: number | null; ci: number[] | null; text: string; bar: boolean } {
  const ev = ins.evidence;
  if (ins.category === "operator" && ev.possessionRounds != null && ev.roundsPlayed) {
    const share = ev.possessionRounds / ev.roundsPlayed;
    return {
      share,
      ci: ev.ci ?? null,
      text: `${ev.possessionRounds} of ${ev.roundsPlayed} rounds (${pct(share)})`,
      bar: true,
    };
  }
  if (ev.denominator && ev.rounds && ev.rounds <= ev.denominator) {
    const share = round3(ev.rounds / ev.denominator);
    const ci = ev.ci && ev.ci[1] > 0 ? ev.ci : null;
    return {
      share,
      ci,
      text: `${ev.rounds} of ${ev.denominator} ${ins.side ? `${SIDE_LABELS[ins.side]?.toLowerCase() ?? ins.side} ` : ""}rounds (${pct(share)}${ci ? `, 95% CI ${pct(ci[0])}–${pct(ci[1])}` : ""})`,
      bar: true,
    };
  }
  return {
    share: null,
    ci: null,
    text: `n=${ev.rounds ?? ev.possessionRounds ?? ev.samples ?? ev.casts ?? 0} rounds · ${ev.matches ?? 0} matches · no round denominator in this slice`,
    bar: false,
  };
}

interface Props {
  insight: GridInsight;
  active?: boolean;
  compact?: boolean;
  onClick?: (insight: GridInsight) => void;
  actionLabel?: string;
}

export function InsightCard({ insight, active, compact, onClick, actionLabel = "Show on map" }: Props) {
  const color = CATEGORY_COLORS[insight.category] ?? "#38C8FF";
  const ev = evidenceLine(insight);
  const isSelf = insight.type === "self" || insight.scope === "self";
  const clickable = Boolean(onClick);
  const Wrapper = clickable ? "button" : "div";

  return (
    <Wrapper
      {...(clickable ? { type: "button" as const, onClick: () => onClick?.(insight) } : {})}
      className={cn(
        "group w-full rounded-xl border bg-[#0A1220]/80 p-3 text-left transition-all duration-150",
        active ? "border-cyan/60 shadow-glow-cyan" : "border-edge hover:border-edge-2",
        clickable && "cursor-pointer",
        compact && "p-2.5",
      )}
    >
      <div className="flex items-center gap-1.5">
        <span
          className={cn(
            "chip !px-1.5 !py-0.5 !text-[8px]",
            isSelf ? "border-violet/40 bg-violet/10 text-violet-soft" : "border-crimson/35 bg-crimson/10 text-crimson-soft",
          )}
        >
          {isSelf ? "Self-scout" : "Opponent"}
        </span>
        <span className="chip !px-1.5 !py-0.5 !text-[8px]" style={{ borderColor: `${color}55`, backgroundColor: `${color}14`, color }}>
          {CATEGORY_LABELS[insight.category] ?? insight.category}
        </span>
        <span className="ml-auto truncate font-mono text-[8.5px] uppercase tracking-wider text-slate-500">
          {insight.mapLabel ?? insight.map}
          {insight.side ? ` · ${SIDE_LABELS[insight.side] ?? insight.side}` : ""}
          {insight.bucket && insight.bucket !== "all" ? ` · ${insight.bucket}` : ""}
        </span>
      </div>

      <div className={cn("mt-2 font-semibold leading-snug text-white", compact ? "text-[12px]" : "text-[12.5px]")}>
        {insight.abilityLabel ?? insight.category} → {insight.zone}
        {insight.agent ? <span className="ml-1.5 font-mono text-[9.5px] font-medium uppercase tracking-wider text-slate-500">{insight.agent}</span> : null}
      </div>

      {!compact && (
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-400">
          <span className="font-medium text-slate-300">So what: </span>
          {soWhat(insight)}
        </p>
      )}

      <div className="mt-2.5 rounded-lg border border-edge/70 bg-[#070D19]/70 px-2.5 py-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-[8.5px] uppercase tracking-[0.13em] text-slate-500">Sample</span>
          <span className="font-mono text-[9.5px] font-medium tabular text-slate-300">{ev.text}</span>
        </div>
        {ev.bar && ev.share != null && (
          <div className="mt-1.5">
            <EvidenceBar share={ev.share} ci={ev.ci} color={color} />
          </div>
        )}
      </div>

      <div className="mt-2.5 border-l-2 pl-2.5" style={{ borderColor: isSelf ? "#8B5CF6" : "#F59E0B" }}>
        <div className="font-mono text-[8px] font-semibold uppercase tracking-[0.14em]" style={{ color: isSelf ? "#A78BFA" : "#FBBF24" }}>
          {isSelf ? "Fix before next match" : "How Cloud9 punishes it"}
        </div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">{insight.counter}</p>
      </div>

      {clickable && (
        <div className="mt-2 flex items-center justify-end font-mono text-[8.5px] font-semibold uppercase tracking-[0.13em] text-cyan-soft opacity-70 transition-opacity group-hover:opacity-100">
          {actionLabel}
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" className="ml-1" aria-hidden="true">
            <path d="M2.5 6h7M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      )}
    </Wrapper>
  );
}
