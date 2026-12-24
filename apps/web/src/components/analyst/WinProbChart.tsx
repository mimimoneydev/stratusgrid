"use client";

import { useId, useMemo } from "react";
import type { RoundSummary } from "@/lib/types";

interface Props {
  rounds: RoundSummary[];
  selectedRound: number;
  onSelectRound?: (round: number) => void;
  height?: number;
}

export function WinProbChart({ rounds, selectedRound, onSelectRound, height = 148 }: Props) {
  const gradId = useId().replace(/[:]/g, "");
  const W = 320;
  const H = height;
  const padL = 28;
  const padR = 8;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const points = useMemo(() => {
    const n = rounds.length;
    const pts: { round: number; prob: number; x: number; y: number; c9Won: boolean; pre: number }[] = [];
    // Starting point at 50% before round 1.
    pts.push({ round: 0, prob: 0.5, x: padL, y: padT + plotH * 0.5, c9Won: true, pre: 0.5 });
    rounds.forEach((r, i) => {
      const x = padL + ((i + 1) / Math.max(1, n)) * plotW;
      const prob = Math.max(0, Math.min(1, r.win_prob_post));
      pts.push({ round: r.round, prob, x, y: padT + (1 - prob) * plotH, c9Won: r.c9_won, pre: r.win_prob_pre });
    });
    return pts;
  }, [rounds, plotW, plotH]);

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${points[points.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${points[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;
  const selected = points.find((p) => p.round === selectedRound);
  const yTicks = [1, 0.5, 0];
  const xTickRounds = [1, 6, 12, 18, rounds.length];

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Cloud9 round-by-round win probability">
        <defs>
          <linearGradient id={`wpg-${gradId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00AEEF" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#00AEEF" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={`wpl-${gradId}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38C8FF" />
            <stop offset="100%" stopColor="#00AEEF" />
          </linearGradient>
        </defs>
        {/* horizontal grid */}
        {yTicks.map((v) => {
          const y = padT + (1 - v) * plotH;
          return (
            <g key={v}>
              <line x1={padL} x2={W - padR} y1={y} y2={y} stroke={v === 0.5 ? "#334155" : "#1E293B"} strokeWidth="1" strokeDasharray={v === 0.5 ? "3 4" : undefined} />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="8" fill="#64748B" fontFamily="JetBrains Mono, monospace">
                {Math.round(v * 100)}
              </text>
            </g>
          );
        })}
        {/* area + line */}
        <path d={areaPath} fill={`url(#wpg-${gradId})`} />
        <path d={linePath} fill="none" stroke={`url(#wpl-${gradId})`} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {/* selected marker */}
        {selected && (
          <g>
            <line x1={selected.x} x2={selected.x} y1={padT - 2} y2={padT + plotH} stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 3" opacity="0.8" />
            <circle cx={selected.x} cy={selected.y} r="5.5" fill="#060A12" stroke="#F59E0B" strokeWidth="2" />
            <circle cx={selected.x} cy={selected.y} r="2" fill="#FBBF24" />
          </g>
        )}
        {/* round dots + clickable hit areas */}
        {points.slice(1).map((p, i) => {
          const r = rounds[i];
          return (
            <g key={p.round}>
              <circle cx={p.x} cy={p.y} r={p.round === selectedRound ? 0 : 2.2} fill={r.c9_won ? "#00AEEF" : "#F43F5E"} opacity="0.85" />
              <rect
                x={p.x - plotW / rounds.length / 2}
                y={padT}
                width={plotW / rounds.length}
                height={plotH}
                fill="transparent"
                className={onSelectRound ? "cursor-pointer" : undefined}
                onClick={() => onSelectRound?.(p.round)}
              >
                <title>{`Round ${p.round} · ${r.c9_won ? "Cloud9 win" : "Opponent win"} · post-round win prob ${Math.round(p.prob * 100)}%`}</title>
              </rect>
            </g>
          );
        })}
        {/* x ticks */}
        {Array.from(new Set(xTickRounds)).map((rn) => {
          const idx = rounds.findIndex((r) => r.round === rn);
          if (idx < 0) return null;
          const x = padL + ((idx + 1) / Math.max(1, rounds.length)) * plotW;
          return (
            <text key={rn} x={x} y={H - 6} textAnchor="middle" fontSize="7.5" fill="#64748B" fontFamily="JetBrains Mono, monospace">
              R{rn}
            </text>
          );
        })}
        <text x={padL - 22} y={padT + 4} fontSize="7" fill="#64748B" fontFamily="JetBrains Mono, monospace">
          C9%
        </text>
      </svg>
    </div>
  );
}
