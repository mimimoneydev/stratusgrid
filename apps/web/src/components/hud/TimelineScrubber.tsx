"use client";

import { useRef, useState } from "react";
import { cn, EMERALD, fmtClock, fmtClockShort, teamColor } from "@/lib/analytics";
import type { MatchPayload, RoundSummary } from "@/lib/types";

interface Props {
  payload: MatchPayload;
  round: RoundSummary;
  currentTime: number;
  playing: boolean;
  speed: 1 | 2;
  onTimeChange: (t: number) => void;
  onTogglePlay: () => void;
  onSpeedChange: (s: 1 | 2) => void;
  onRestart: () => void;
}

export function TimelineScrubber({
  payload,
  round,
  currentTime,
  playing,
  speed,
  onTimeChange,
  onTogglePlay,
  onSpeedChange,
  onRestart,
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const maxT = Math.max(1, round.timeline_max);
  const pct = Math.max(0, Math.min(100, (currentTime / maxT) * 100));

  const kills = payload.kills.filter((k) => k.round === round.round);
  const sequences = payload.sequences.filter((s) => s.round === round.round);
  const plant = payload.plants.find((p) => p.round === round.round);
  const roundOver = currentTime >= round.round_end_time - 0.001;
  const inPostPlant = Boolean(round.planted && round.plant_time != null && currentTime >= round.plant_time && !roundOver);
  let phase = roundOver ? "ROUND OVER" : inPostPlant ? "POST-PLANT" : currentTime < 8 ? "OPENING" : "EXECUTE";
  let phaseTone = "border-cyan/40 bg-cyan/10 text-cyan-soft";
  if (roundOver) {
    phase = round.end_reason === "defuse" ? "DEFUSED" : round.end_reason === "spike" ? "DETONATED" : round.end_reason === "time" ? "TIME EXPIRED" : "ROUND OVER";
    phaseTone = round.c9_won ? "border-emerald/40 bg-emerald/10 text-emerald-soft" : "border-crimson/40 bg-crimson/10 text-crimson-soft";
  } else if (inPostPlant) {
    phaseTone = "border-amber/45 bg-amber/10 text-amber-soft";
  }
  const showSpike = Boolean(round.planted && round.plant_time != null && currentTime >= round.plant_time - 0.001 && (!roundOver || round.end_reason === "spike"));
  const spikeRemaining = round.plant_time != null ? Math.max(0, 40 - Math.max(0, currentTime - round.plant_time)) : null;

  const seekFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onTimeChange(ratio * maxT);
  };

  const postStartPct = round.planted && round.plant_time != null ? (round.plant_time / maxT) * 100 : null;
  const postEndPct = round.planted && round.plant_time != null ? Math.min(100, ((round.plant_time + 40) / maxT) * 100) : null;

  return (
    <div className="glass shrink-0 rounded-2xl px-4 pb-2.5 pt-3">
      <div className="flex items-center gap-3">
        {/* Transport controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-full border transition-all",
              playing
                ? "border-cyan/70 bg-cyan/25 text-white shadow-glow-cyan"
                : "border-cyan/45 bg-gradient-to-b from-cyan/25 to-cyan/10 text-cyan-soft hover:shadow-glow-cyan",
            )}
            aria-label={playing ? "Pause timeline" : "Play timeline"}
            title={playing ? "Pause (Space)" : "Play (Space)"}
          >
            {playing ? (
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                <rect x="2.2" y="1.8" width="3.3" height="10.4" rx="1" />
                <rect x="8.5" y="1.8" width="3.3" height="10.4" rx="1" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="translate-x-[1px]">
                <path d="M4 2.4c0-.8.9-1.3 1.6-.9l8.2 5.6c.6.4.6 1.4 0 1.8l-8.2 5.6c-.7.4-1.6-.1-1.6-.9V2.4Z" />
              </svg>
            )}
          </button>
          <button type="button" onClick={onRestart} className="btn-ghost h-8 w-8 !p-0" aria-label="Restart round timeline" title="Restart (R)">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M2.6 2.6v3h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => onSpeedChange(speed === 1 ? 2 : 1)}
            className="mono h-8 w-9 rounded-lg border border-edge-2 bg-[#0B1526] text-[10px] font-semibold text-slate-300 transition-colors hover:border-cyan/45 hover:text-cyan-soft"
            title="Playback speed"
            aria-label={`Playback speed ${speed}x`}
          >
            {speed}×
          </button>
        </div>

        {/* Track */}
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="label-caps !text-slate-500">Round timeline</span>
              <span className="mono text-[9px] text-slate-600">0:00 → {fmtClockShort(maxT)}{round.planted && round.plant_time != null && round.plant_time + 40 > 100 ? " + post-plant" : " + OT"}</span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[9px] text-slate-600">
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-cyan" /> C9 kill</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-crimson" /> OPP kill</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald" /> traded</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rotate-45 bg-amber" /> utility</span>
            </div>
          </div>

          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label="Round timeline scrubber"
            aria-valuemin={0}
            aria-valuemax={Math.round(maxT)}
            aria-valuenow={Math.round(currentTime * 10) / 10}
            aria-valuetext={`${fmtClock(currentTime)} of ${fmtClockShort(maxT)}`}
            className="group relative h-9 cursor-pointer touch-none select-none focus:outline-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
              seekFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (dragging) seekFromClientX(e.clientX);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
              setDragging(false);
            }}
            onPointerCancel={() => setDragging(false)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                onTimeChange(Math.max(0, currentTime - (e.shiftKey ? 5 : 1)));
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                onTimeChange(Math.min(maxT, currentTime + (e.shiftKey ? 5 : 1)));
              } else if (e.key === "Home") {
                e.preventDefault();
                onTimeChange(0);
              } else if (e.key === "End") {
                e.preventDefault();
                onTimeChange(maxT);
              }
            }}
          >
            {/* Post-plant band */}
            {postStartPct != null && postEndPct != null && (
              <div
                className="absolute top-[13px] h-[10px] rounded-sm border-x border-amber/40 bg-amber/15"
                style={{ left: `${postStartPct}%`, width: `${Math.max(0, postEndPct - postStartPct)}%` }}
                title="40-second post-plant window"
              />
            )}
            {/* rail */}
            <div className="absolute left-0 right-0 top-[17px] h-[3px] rounded-full bg-[#1B2A42]" />
            <div
              className="absolute left-0 top-[17px] h-[3px] rounded-full bg-gradient-to-r from-cyan via-cyan-soft to-amber"
              style={{ width: `${pct}%` }}
            />
            {/* utility burst markers */}
            {sequences.map((s) => (
              <div
                key={s.id}
                className="absolute top-[10px] h-[5px] w-[5px] -translate-x-1/2 rotate-45 border border-amber/80 bg-amber/80"
                style={{ left: `${(s.start_t / maxT) * 100}%` }}
                title={`Utility burst · ${s.name}`}
              />
            ))}
            {/* kill ticks */}
            {kills.map((k) => (
              <div
                key={k.id}
                className="absolute top-[23px] h-[9px] w-[2px] -translate-x-1/2 rounded-full"
                style={{
                  left: `${(k.t / maxT) * 100}%`,
                  backgroundColor: k.traded ? EMERALD : teamColor(payload, k.killer_team_id),
                  opacity: k.first_duel ? 1 : 0.8,
                  height: k.first_duel ? "12px" : "8px",
                }}
                title={`${k.killer_name} → ${k.victim_name} (${k.weapon})${k.first_duel ? " · first blood" : ""}${k.traded ? " · traded" : ""}`}
              />
            ))}
            {/* plant marker */}
            {plant && (
              <div
                className="absolute top-[1px] -translate-x-1/2"
                style={{ left: `${(plant.t / maxT) * 100}%` }}
                title={`Spike planted at ${fmtClock(plant.t)}`}
              >
                <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M6 0.8 11.2 10.4H0.8L6 0.8Z" fill="#F59E0B" stroke="#0B1220" strokeWidth="1" />
                </svg>
              </div>
            )}
            {/* round end marker */}
            <div
              className="absolute top-[12px] h-[13px] w-[1.5px] -translate-x-1/2 bg-slate-500"
              style={{ left: `${Math.min(100, (round.round_end_time / maxT) * 100)}%` }}
              title={`Round ended at ${fmtClock(round.round_end_time)}`}
            />
            {/* playhead */}
            <div
              className={cn(
                "absolute top-[7px] z-10 h-[23px] w-[3px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,.75)] transition-transform",
                dragging && "scale-y-110",
              )}
              style={{ left: `${pct}%` }}
            >
              <span className="absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-cyan shadow-[0_0_14px_rgba(0,174,239,.9)]" />
            </div>
          </div>
          <div className="relative mt-0.5 h-3">
            {Array.from(new Set([0, 25, 50, 75, 100, ...(maxT > 100 ? [100] : [])])).map((sec) => (
              <span
                key={sec}
                className="absolute -translate-x-1/2 font-mono text-[8.5px] text-slate-600"
                style={{ left: `${Math.min(100, (sec / maxT) * 100)}%` }}
              >
                {fmtClockShort(sec)}
              </span>
            ))}
            {maxT > 100 && (
              <span className="absolute right-0 -translate-x-0 font-mono text-[8.5px] text-amber/60">{fmtClockShort(maxT)}</span>
            )}
          </div>
        </div>

        {/* Readout */}
        <div className="flex w-[152px] shrink-0 flex-col items-end justify-center border-l border-edge/80 pl-3">
          <div className="mono text-[27px] font-semibold leading-none tracking-tight text-white tabular">{fmtClock(currentTime)}</div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className={cn("chip !px-1.5 !py-0.5 !text-[8.5px]", phaseTone)}>{phase}</span>
            {showSpike && spikeRemaining != null && (
              <span
                className={cn(
                  "chip !px-1.5 !py-0.5 !text-[8.5px]",
                  spikeRemaining <= 10 ? "border-crimson/60 bg-crimson/15 text-crimson-soft" : "border-amber/50 bg-amber/10 text-amber-soft",
                )}
                title="Spike detonation countdown"
              >
                <svg width="7" height="8" viewBox="0 0 8 9" fill="currentColor" aria-hidden="true"><path d="M4 .5 7.8 8H.2L4 .5Z" /></svg>
                {fmtClock(spikeRemaining, 1)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
