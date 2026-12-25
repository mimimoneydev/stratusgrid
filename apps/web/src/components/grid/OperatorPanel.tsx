"use client";

import type { GridOperatorProfile } from "@/lib/gridTypes";
import { pct } from "@/lib/gridReal";
import { EvidenceBar } from "./InsightCard";

interface Props {
  profile: GridOperatorProfile;
  team: string;
  mapLabel: string;
}

export function OperatorPanel({ profile, team, mapLabel }: Props) {
  const hasAnything = profile.totals.samples > 0 || profile.totals.possessionRounds > 0 || profile.holders.length > 0;
  if (!hasAnything) {
    return (
      <div className="px-4 py-8 text-center">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">No sniper / operator samples</div>
        <p className="mx-auto mt-2 max-w-[270px] text-[11.5px] leading-relaxed text-slate-500">
          {team} has no sniper buy or damage samples for {mapLabel} in this slice. Clear the map or side filter to see the full operator profile.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 px-3.5 py-3.5">
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "Damage samples", value: profile.totals.samples.toLocaleString() },
          { label: "Rounds", value: profile.totals.rounds.toLocaleString() },
          { label: "Matches", value: profile.totals.matches.toLocaleString() },
          { label: "Buy rounds", value: profile.totals.possessionRounds.toLocaleString() },
          { label: "Rounds played", value: profile.totals.roundsPlayed.toLocaleString() },
          { label: "Handoffs", value: profile.handoffTotal.toLocaleString() },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border border-edge/80 bg-[#0A1220]/70 px-2 py-2">
            <div className="font-mono text-[8px] uppercase tracking-[0.12em] text-slate-500">{k.label}</div>
            <div className="mt-1 font-mono text-[15px] font-bold leading-none tabular text-white">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Holders + buy rate */}
      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label-caps">Sniper holders &amp; buy rate</span>
          <span className="font-mono text-[8.5px] text-slate-600">possession / rounds played</span>
        </div>
        {profile.holders.length === 0 ? (
          <div className="rounded-lg border border-edge/70 bg-[#070D19]/70 px-2.5 py-2 text-[11px] text-slate-500">No buy-rate rows for this slice.</div>
        ) : (
          <div className="space-y-1.5">
            {profile.holders.slice(0, 6).map((h) => (
              <div key={h.player} className="rounded-lg border border-edge/70 bg-[#0A1220]/60 px-2.5 py-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-crimson/30 bg-crimson/10 font-mono text-[9px] font-bold text-crimson-soft">
                    {h.player.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="truncate text-[11.5px] font-semibold text-white">{h.player}</span>
                  {h.buyRate != null && (
                    <span className="ml-auto font-mono text-[10px] font-semibold tabular text-crimson-soft">{pct(h.buyRate)}</span>
                  )}
                </div>
                {h.buyRate != null ? (
                  <>
                    <div className="mt-1.5">
                      <EvidenceBar share={h.buyRate} ci={h.ci} color="#F43F5E" />
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[8.5px] text-slate-500">
                      <span>
                        {h.possessionRounds}/{h.roundsPlayed} rounds
                        {h.ci ? ` · CI ${pct(h.ci[0])}–${pct(h.ci[1])}` : ""}
                      </span>
                      {h.bestMap ? (
                        <span>
                          best: {h.bestMap} {pct(h.bestMapBuyRate)}
                        </span>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <div className="mt-1 font-mono text-[8.5px] text-slate-500">
                    {h.damageSamples} sniper damage events across {h.damageRounds} rounds (no buy-rate rows)
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Handoffs */}
      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label-caps">Sniper handoffs</span>
          <span className="font-mono text-[8.5px] text-slate-600">{profile.handoffTotal} holder changes</span>
        </div>
        {profile.handoffs.length === 0 ? (
          <div className="rounded-lg border border-edge/70 bg-[#070D19]/70 px-2.5 py-2 text-[11px] text-slate-500">No recorded handoffs on this map.</div>
        ) : (
          <div className="space-y-1.5">
            {profile.handoffs.slice(0, 5).map((h) => {
              const max = profile.handoffs[0]?.changes || 1;
              return (
                <div key={h.map} className="flex items-center gap-2">
                  <span className="w-16 shrink-0 truncate font-mono text-[9.5px] uppercase tracking-wider text-slate-400">{h.map}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#101B2E]">
                    <div className="h-full rounded-full bg-gradient-to-r from-violet/60 to-violet-soft" style={{ width: `${Math.max(4, (h.changes / max) * 100)}%` }} />
                  </div>
                  <span className="w-8 shrink-0 text-right font-mono text-[9.5px] tabular text-slate-300">{h.changes}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Timing windows */}
      {profile.totals.samples === 0 && (
        <div className="rounded-lg border border-edge/70 bg-[#070D19]/70 px-2.5 py-2 text-[10.5px] leading-relaxed text-slate-500">
          No sniper <span className="text-slate-300">damage samples</span> for this slice, so hold-timing, setup-depth and setup-zone charts are empty. The buy-rate and handoff rows above come from the operator supplement and remain valid.
        </div>
      )}
      {profile.totals.samples > 0 && (
      <>
      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label-caps">Hold timing windows</span>
          <span className="font-mono text-[8.5px] text-slate-600">share of sniper damage samples</span>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full border border-edge/70">
          {profile.timing.map((t, i) => (
            <div
              key={t.bucket}
              className="h-full"
              style={{
                width: `${Math.max(0, t.share * 100)}%`,
                backgroundColor: ["#F43F5E", "#FB923C", "#FBBF24"][i] ?? "#F59E0B",
                opacity: 0.85,
              }}
              title={`${t.bucket}: ${t.samples} samples (${pct(t.share)})`}
            />
          ))}
        </div>
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {profile.timing.map((t, i) => (
            <div key={t.bucket} className="rounded-md border border-edge/60 bg-[#070D19]/60 px-2 py-1">
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: ["#F43F5E", "#FB923C", "#FBBF24"][i] }} />
                <span className="font-mono text-[8.5px] text-slate-400">{t.bucket}</span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] font-semibold tabular text-white">{pct(t.share)}</div>
              <div className="font-mono text-[8px] text-slate-600">{t.samples} samples</div>
            </div>
          ))}
        </div>
      </section>

      {/* Setup depth */}
      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label-caps">Setup depth</span>
          <span className="font-mono text-[8.5px] text-slate-600">aggressive vs passive</span>
        </div>
        <div className="flex h-6 w-full overflow-hidden rounded-lg border border-edge/70 font-mono text-[9px] font-semibold">
          {profile.setupDepth.map((d, i) => (
            <div
              key={d.depth}
              className="flex items-center justify-center gap-1.5 whitespace-nowrap"
              style={{
                width: `${Math.max(0, d.share * 100)}%`,
                backgroundColor: i === 0 ? "rgba(244,63,94,.28)" : "rgba(0,174,239,.22)",
                color: i === 0 ? "#FDA4AF" : "#7FDCFF",
              }}
              title={`${d.label}: ${d.samples} samples (${pct(d.share)})`}
            >
              {d.share > 0.16 ? `${i === 0 ? "Forward" : "Deep"} ${pct(d.share)}` : ""}
            </div>
          ))}
        </div>
        <div className="mt-1 flex items-center justify-between font-mono text-[8.5px] text-slate-500">
          <span>Forward = front half of the map (by ≥ 6)</span>
          <span>Deep = back half</span>
        </div>
      </section>
      </>
      )}

      {/* Zones */}
      {profile.zones.length > 0 && (
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="label-caps">Sniper setup zones</span>
            <span className="font-mono text-[8.5px] text-slate-600">top {Math.min(5, profile.zones.length)} of {profile.zones.length}</span>
          </div>
          <div className="space-y-1.5">
            {profile.zones.slice(0, 5).map((z) => (
              <div key={z.zone} className="rounded-lg border border-edge/70 bg-[#0A1220]/60 px-2.5 py-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-[11.5px] font-semibold text-white">{z.zone}</span>
                  {z.topPlayer ? <span className="truncate font-mono text-[8.5px] uppercase tracking-wider text-slate-500">{z.topPlayer}</span> : null}
                  <span className="ml-auto font-mono text-[10px] font-semibold tabular text-crimson-soft">{pct(z.share)}</span>
                </div>
                <div className="mt-1.5">
                  <EvidenceBar share={z.share} ci={z.ci} color="#F43F5E" />
                </div>
                <div className="mt-1 font-mono text-[8.5px] text-slate-500">
                  {z.samples} samples · {z.rounds} rounds · {z.matches} matches · CI {pct(z.ci[0])}–{pct(z.ci[1])}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
