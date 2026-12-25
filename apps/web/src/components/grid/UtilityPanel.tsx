"use client";

import type { GridUtilityProfile } from "@/lib/gridTypes";
import { CATEGORY_COLORS, CATEGORY_LABELS, pct } from "@/lib/gridReal";
import { cn } from "@/lib/analytics";

interface Props {
  profile: GridUtilityProfile;
  kind: "cast" | "landing";
  team: string;
  mapLabel: string;
  onPickAbility?: (ability: string) => void;
  onPickZone?: (zone: string) => void;
}

function ShareBar({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#101B2E]">
      <div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, value * 100))}%`, backgroundColor: color }} />
    </div>
  );
}

export function UtilityPanel({ profile, kind, team, mapLabel, onPickAbility, onPickZone }: Props) {
  const placeables = profile.rows.filter((r) => r.category === "placeable").slice(0, 5);
  const maxCasts = profile.rows[0]?.casts ?? 1;

  if (!profile.rows.length) {
    return (
      <div className="px-4 py-8 text-center">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">No utility rows in this slice</div>
        <p className="mx-auto mt-2 max-w-[260px] text-[11.5px] leading-relaxed text-slate-500">
          {team} has no {kind === "cast" ? "cast-origin" : "inferred-landing"} samples for this map, side, window or ability. Widen the filters in the left rail.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 px-3.5 py-3.5">
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: "Casts", value: profile.totals.casts.toLocaleString() },
          { label: "Rounds", value: profile.totals.roundsWithCast.toLocaleString() },
          { label: "Matches", value: profile.totals.matches.toLocaleString() },
          { label: "Landings", value: profile.totals.landingEstimates.toLocaleString() },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border border-edge/80 bg-[#0A1220]/70 px-2 py-2">
            <div className="font-mono text-[8px] uppercase tracking-[0.12em] text-slate-500">{k.label}</div>
            <div className="mt-1 font-mono text-[15px] font-bold leading-none tabular text-white">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-edge/70 bg-[#070D19]/70 px-2.5 py-2 font-mono text-[9px] leading-relaxed text-slate-500">
        {kind === "cast" ? (
          <>
            <span className="text-cyan-soft">CAST ORIGINS</span> — observed positions where {team} pressed the ability on {mapLabel}.
          </>
        ) : (
          <>
            <span className="text-amber-soft">INFERRED LANDINGS</span> — estimated landing cells from the GRID ability supplement (position · aim · quality); these are modelled, not observed.
          </>
        )}
      </div>

      {placeables.length > 0 && (
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="label-caps">Placeable utility priority</span>
            <span className="font-mono text-[8.5px] text-slate-600">trapwire · turret · bots · walls</span>
          </div>
          <div className="space-y-1.5">
            {placeables.map((r) => {
              const color = CATEGORY_COLORS.placeable;
              return (
                <button
                  key={`${r.ability}-${r.side}-${r.bucket}-${r.bx}-${r.by}`}
                  type="button"
                  onClick={() => onPickAbility?.(r.ability)}
                  className="w-full rounded-lg border border-amber/25 bg-amber/[0.04] px-2.5 py-2 text-left transition-colors hover:border-amber/50"
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
                    <span className="text-[11.5px] font-semibold text-white">{r.abilityLabel}</span>
                    <span className="text-slate-600">→</span>
                    <span className="truncate text-[11.5px] font-medium text-amber-soft">{r.zone}</span>
                    <span className="ml-auto shrink-0 font-mono text-[9px] text-slate-500">{r.bucket}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 font-mono text-[9px] text-slate-500">
                    <span className="text-slate-300">{r.casts} casts</span>
                    <span>·</span>
                    <span>{r.rounds} rounds</span>
                    <span>·</span>
                    <span>{r.matches} matches</span>
                    {r.topAgent ? (
                      <>
                        <span>·</span>
                        <span className="uppercase tracking-wider text-violet-soft">{r.topAgent}</span>
                      </>
                    ) : null}
                    <span className="ml-auto">{pct(r.casts / Math.max(1, profile.totals.casts))} of casts</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label-caps">Placement zones</span>
          <span className="font-mono text-[8.5px] text-slate-600">top {Math.min(8, profile.zones.length)} of {profile.zones.length}</span>
        </div>
        <div className="overflow-hidden rounded-lg border border-edge/80">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-edge/80 bg-[#0A1220]/80 font-mono text-[8px] uppercase tracking-[0.1em] text-slate-500">
                <th className="px-2.5 py-1.5 font-medium">Zone</th>
                <th className="px-2 py-1.5 text-right font-medium">Casts</th>
                <th className="px-2 py-1.5 font-medium">Share</th>
                <th className="px-2.5 py-1.5 font-medium">Top ability</th>
              </tr>
            </thead>
            <tbody>
              {profile.zones.slice(0, 8).map((z) => {
                const top = Object.entries(z.abilities).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
                return (
                  <tr
                    key={z.zone}
                    onClick={() => onPickZone?.(z.zone)}
                    className={cn("border-b border-edge/50 text-[11px] last:border-0", onPickZone && "cursor-pointer hover:bg-white/[0.03]")}
                  >
                    <td className="px-2.5 py-1.5 font-medium text-slate-200">{z.zone}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-[10px] tabular text-slate-300">{z.casts}</td>
                    <td className="w-[74px] px-2 py-1.5">
                      <ShareBar value={z.share} color="#38BDF8" />
                      <span className="mt-0.5 block font-mono text-[8.5px] text-slate-500">{pct(z.share)}</span>
                    </td>
                    <td className="truncate px-2.5 py-1.5 text-[10.5px] text-slate-400">{top}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label-caps">Abilities used</span>
          <span className="font-mono text-[8.5px] text-slate-600">{profile.abilities.length} abilities</span>
        </div>
        <div className="space-y-1.5">
          {profile.abilities.slice(0, 10).map((a) => {
            const color = CATEGORY_COLORS[a.category] ?? "#38C8FF";
            return (
              <button
                key={a.ability}
                type="button"
                onClick={() => onPickAbility?.(a.ability)}
                className="flex w-full items-center gap-2.5 rounded-lg border border-edge/70 bg-[#0A1220]/60 px-2.5 py-1.5 text-left transition-colors hover:border-edge-2"
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-1.5">
                    <span className="truncate text-[11.5px] font-medium text-slate-100">{a.abilityLabel}</span>
                    <span className="font-mono text-[8px] uppercase tracking-wider text-slate-600">{CATEGORY_LABELS[a.category] ?? a.category}</span>
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[8.5px] text-slate-500">
                    {a.casts} casts · {a.rounds} rounds · {a.matches} matches{a.topAgent ? ` · ${a.topAgent}` : ""}
                  </span>
                </span>
                <span className="w-12 shrink-0 text-right">
                  <span className="block font-mono text-[10px] font-semibold tabular text-slate-200">{pct(a.share)}</span>
                  <span className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-[#101B2E]">
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(3, (a.casts / Math.max(1, profile.abilities[0]?.casts ?? 1)) * 100)}%`, backgroundColor: color }} />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
