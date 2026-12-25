"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/StratusMark";
import { GRID_OVERVIEW } from "@/lib/gridReal";
import { cn } from "@/lib/analytics";

export type ScoutingView = "coach" | "analyst";

interface Props {
  connected: boolean;
  view?: ScoutingView;
  onViewChange?: (view: ScoutingView) => void;
}

const NAV = [
  { href: "/", label: "Scouting Room", icon: "grid" as const },
  { href: "/war-room", label: "Sandbox", icon: "flask" as const },
  { href: "/dossier", label: "Coach Dossier", icon: "doc" as const },
  { href: "/ai-workflow", label: "AI Workflow", icon: "spark" as const },
];

function NavIcon({ kind }: { kind: (typeof NAV)[number]["icon"] }) {
  const common = { width: 13, height: 13, viewBox: "0 0 16 16", fill: "none", "aria-hidden": true as const };
  if (kind === "grid") {
    return (
      <svg {...common}>
        <rect x="2" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3" />
        <rect x="9" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3" />
        <rect x="2" y="9" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3" />
        <rect x="9" y="9" width="5" height="5" rx="1" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "flask") {
    return (
      <svg {...common}>
        <path d="M6 2h4M6.6 2v3.4L3 12.2c-.4.8.1 1.8 1 1.8h8c.9 0 1.4-1 1-1.8L9.4 5.4V2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4.8 10.4h6.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "doc") {
    return (
      <svg {...common}>
        <path d="M4 2.2h5.2L12.5 5.5v8.3H4V2.2Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M9 2.4v3.2h3.2M6 8h4.5M6 10.4h4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M8 1.6 9.5 6l4.4 1.5L9.5 9 8 13.4 6.5 9 2.1 7.5 6.5 6 8 1.6Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M12.8 10.6 13.4 12l1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z" fill="currentColor" />
    </svg>
  );
}

export function GridTopBar({ connected, view, onViewChange }: Props) {
  const pathname = usePathname();
  const cov = GRID_OVERVIEW.coverage;
  const c9 = GRID_OVERVIEW.cloud9Coverage;
  const isRoot = pathname === "/";

  return (
    <header className="relative z-40 flex h-16 shrink-0 items-center gap-3 border-b border-edge bg-[#080E1A]/85 px-4 backdrop-blur-xl">
      <Link href="/" className="shrink-0 transition-opacity hover:opacity-90" aria-label="StratusGrid scouting room">
        <Wordmark />
      </Link>

      <div className="mx-1 hidden h-8 w-px bg-edge lg:block" />

      {/* Data provenance badge */}
      <div className="hidden min-w-0 items-center gap-2.5 rounded-xl border border-emerald/25 bg-emerald/[0.06] px-3 py-1.5 lg:flex">
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-soft" />
        </span>
        <span className="min-w-0">
          <span className="block font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-emerald-soft">Official GRID data</span>
          <span className="mt-0.5 block truncate font-mono text-[8.5px] text-slate-500">
            {cov.series} series · {cov.rounds.toLocaleString()} rounds · {cov.maps} maps · C9 {c9.series} series
          </span>
        </span>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        {isRoot && view && onViewChange && (
          <div className="mr-1 flex items-center rounded-xl border border-edge-2 bg-[#0A1220]/80 p-0.5" role="group" aria-label="Scouting mode">
            <button
              type="button"
              onClick={() => onViewChange("coach")}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-lg px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider transition-all",
                view === "coach" ? "bg-amber/15 text-amber-soft shadow-[inset_0_0_0_1px_rgba(245,158,11,.4)]" : "text-slate-500 hover:text-slate-200",
              )}
              aria-pressed={view === "coach"}
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3 13.5V8.2M8 13.5V2.8M13 13.5V6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <span className="hidden sm:inline">Coach Mode</span>
            </button>
            <button
              type="button"
              onClick={() => onViewChange("analyst")}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-lg px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider transition-all",
                view === "analyst" ? "bg-cyan/15 text-cyan-soft shadow-[inset_0_0_0_1px_rgba(0,174,239,.4)]" : "text-slate-500 hover:text-slate-200",
              )}
              aria-pressed={view === "analyst"}
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2 4.2h12M2 8h12M2 11.8h12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <circle cx="5" cy="4.2" r="1.6" fill="currentColor" />
                <circle cx="10.6" cy="8" r="1.6" fill="currentColor" />
                <circle cx="6.6" cy="11.8" r="1.6" fill="currentColor" />
              </svg>
              <span className="hidden sm:inline">Analyst Room</span>
            </button>
          </div>
        )}

        <nav className="flex items-center gap-0.5" aria-label="Primary">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "btn-ghost h-9 whitespace-nowrap !px-2.5",
                  active && "bg-white/[0.06] text-cyan-soft",
                  item.href === "/war-room" && "text-slate-500",
                )}
                title={item.href === "/war-room" ? "Synthetic sandbox: interactive what-if war room on deterministic simulated scrims" : undefined}
              >
                <NavIcon kind={item.icon} />
                <span className="hidden xl:inline">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="ml-1 flex items-center gap-2 rounded-lg border border-edge-2 bg-[#0A1220]/70 px-2.5 py-1.5" title={connected ? "FastAPI + DuckDB analytics engine reachable" : "Analytics engine offline — deterministic embedded snapshot in use"}>
          <span className={cn("h-1.5 w-1.5 rounded-full", connected ? "animate-pulse-dot bg-emerald" : "bg-amber")} />
          <span className={cn("font-mono text-[8.5px] font-semibold uppercase tracking-[0.13em]", connected ? "text-emerald-soft" : "text-amber-soft")}>
            {connected ? "Engine live" : "Snapshot"}
          </span>
        </div>
      </div>
    </header>
  );
}
