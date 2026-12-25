"use client";

import { useMemo } from "react";
import { getGridInsights, mapLabel } from "@/lib/gridReal";
import { InsightCard } from "./InsightCard";

interface Props {
  mapId: string | null;
  onOpenTeam: (team: string) => void;
  onOpenAnalyst: () => void;
}

export function SelfScoutPanel({ mapId, onOpenTeam, onOpenAnalyst }: Props) {
  const cards = useMemo(() => getGridInsights("Cloud9", mapId, 8), [mapId]);
  const gcCards = useMemo(() => (mapId ? [] : getGridInsights("Cloud9 GC", null, 4)), [mapId]);
  const predictable = cards.filter((c) => c.type === "self");
  const topMaps = Array.from(new Set(predictable.map((c) => c.mapLabel ?? c.map))).slice(0, 4);

  return (
    <div className="space-y-3 px-3.5 py-3.5">
      <div className="rounded-xl border border-violet/30 bg-violet/[0.06] p-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md border border-violet/40 bg-violet/15">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 1.8 13 3.8v3.7c0 3-2.1 5.2-5 6.5-2.9-1.3-5-3.5-5-6.5V3.8L8 1.8Z" stroke="#A78BFA" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="m5.8 8 1.6 1.6 3-3.2" stroke="#A78BFA" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <div>
            <div className="text-[12.5px] font-semibold text-white">Cloud9 self-scout</div>
            <div className="font-mono text-[8.5px] uppercase tracking-[0.13em] text-violet-soft/80">What opponents can read before they face us</div>
          </div>
        </div>
        <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">
          {predictable.length > 0
            ? `We found ${predictable.length} repeated Cloud9 pattern${predictable.length === 1 ? "" : "s"}${mapId ? ` on ${mapLabel(mapId)}` : topMaps.length ? ` across ${topMaps.join(", ")}` : ""}. Each card below is the exact habit an opponent analyst would put on the whiteboard — fix the timing or add a fake before the next match.`
            : `No repeated Cloud9 pattern clears the sample threshold${mapId ? ` on ${mapLabel(mapId)}` : ""} yet. Pick another map or clear the map filter.`}
        </p>
      </div>

      {cards.length === 0 ? (
        <div className="rounded-lg border border-edge/70 bg-[#070D19]/70 px-3 py-4 text-center text-[11.5px] text-slate-500">
          No Cloud9 samples for this slice.
        </div>
      ) : (
        <div className="space-y-2">
          {cards.map((c) => (
            <InsightCard key={c.id} insight={c} compact />
          ))}
        </div>
      )}

      {gcCards.length > 0 && (
        <div className="space-y-2">
          <div className="label-caps pt-1">Cloud9 GC (Game Changers) patterns</div>
          {gcCards.map((c) => (
            <InsightCard key={c.id} insight={c} compact />
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 pt-1">
        <button type="button" onClick={() => onOpenTeam("Cloud9")} className="btn h-8 text-[11px]">
          Open Cloud9 in Analyst Room
        </button>
        <button type="button" onClick={onOpenAnalyst} className="btn-primary h-8 text-[11px]">
          Ask the GRID analyst
        </button>
      </div>
    </div>
  );
}
