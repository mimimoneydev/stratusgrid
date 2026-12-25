"use client";

import { useMemo } from "react";
import type { GridMapMeta, GridOperatorHeatRow, GridUtilityRow } from "@/lib/gridTypes";

export interface MapHeatCell {
  bx: number;
  by: number;
  weight: number;
  rounds: number;
  matches: number;
}

interface Props {
  meta: GridMapMeta;
  utilityRows?: GridUtilityRow[];
  operatorHeat?: GridOperatorHeatRow[];
  /** Directly supplied heat cells (e.g. an insight's hot zones); overrides rows. */
  cells?: MapHeatCell[];
  mode: "utility" | "operator";
  color: string;
  selectedCell: { bx: number; by: number } | null;
  onSelectCell: (cell: { bx: number; by: number } | null) => void;
  showLabels?: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

const CELL = 1000 / 12;

export function RealMapSvg({ meta, utilityRows = [], operatorHeat = [], cells: directCells, mode, color, selectedCell, onSelectCell, showLabels = true }: Props) {
  const cells = useMemo(() => {
    if (directCells) return [...directCells].sort((a, b) => b.weight - a.weight);
    const map = new Map<string, { bx: number; by: number; weight: number; rounds: number; matches: number }>();
    if (mode === "utility") {
      for (const r of utilityRows) {
        const key = `${r.bx}|${r.by}`;
        const cur = map.get(key) ?? { bx: r.bx, by: r.by, weight: 0, rounds: 0, matches: 0 };
        cur.weight += r.casts;
        cur.rounds = Math.max(cur.rounds, r.rounds);
        cur.matches = Math.max(cur.matches, r.matches);
        map.set(key, cur);
      }
    } else {
      for (const r of operatorHeat) {
        const key = `${r.bx}|${r.by}`;
        const cur = map.get(key) ?? { bx: r.bx, by: r.by, weight: 0, rounds: 0, matches: 0 };
        cur.weight += r.samples;
        cur.rounds = Math.max(cur.rounds, r.rounds);
        cur.matches = Math.max(cur.matches, r.matches);
        map.set(key, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.weight - a.weight);
  }, [directCells, utilityRows, operatorHeat, mode]);

  const maxWeight = cells[0]?.weight ?? 1;
  const topCells = new Set(cells.slice(0, 8).map((c) => `${c.bx}|${c.by}`));

  return (
    <svg viewBox="0 0 1000 1000" className="h-full w-full" role="img" aria-label={`${meta.label} original schematic with ${mode === "utility" ? "utility placement" : "sniper setup"} heatmap`}>
      <defs>
        <linearGradient id="real-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0A1527" />
          <stop offset="100%" stopColor="#060D1A" />
        </linearGradient>
        <radialGradient id="real-glow" cx="50%" cy="45%" r="65%">
          <stop offset="0%" stopColor={hexToRgba(color, 0.12)} />
          <stop offset="100%" stopColor={hexToRgba(color, 0)} />
        </radialGradient>
        <filter id="real-soft" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
      </defs>
      <rect x="0" y="0" width="1000" height="1000" rx="18" fill="url(#real-bg)" stroke="#1B3350" strokeWidth="2" />
      <rect x="0" y="0" width="1000" height="1000" rx="18" fill="url(#real-glow)" />

      {/* coordinate grid */}
      <g opacity="0.5">
        {Array.from({ length: 19 }, (_, i) => {
          const p = (i + 1) * 50;
          const major = p % 100 === 0;
          return (
            <g key={i}>
              <line x1={p} y1="8" x2={p} y2="992" stroke={major ? "rgba(56,110,160,0.22)" : "rgba(56,110,160,0.09)"} strokeWidth={major ? 1.1 : 0.8} />
              <line x1="8" y1={p} x2="992" y2={p} stroke={major ? "rgba(56,110,160,0.22)" : "rgba(56,110,160,0.09)"} strokeWidth={major ? 1.1 : 0.8} />
            </g>
          );
        })}
      </g>

      {/* original schematic lanes */}
      <g>
        {meta.lanes.map((lane, i) => (
          <polyline key={i} points={lane.map(([x, y]) => `${x * 1000},${y * 1000}`).join(" ")} fill="none" stroke="rgba(88,132,184,0.35)" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {meta.lanes.map((lane, i) => (
          <polyline key={`d-${i}`} points={lane.map(([x, y]) => `${x * 1000},${y * 1000}`).join(" ")} fill="none" stroke="rgba(140,180,225,0.32)" strokeWidth="1.6" strokeDasharray="10 9" strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </g>

      {/* sites */}
      {meta.sites.map((s) => {
        const x = s.x * 1000;
        const y = s.y * 1000;
        const w = s.w * 1000;
        const h = s.h * 1000;
        const L = 22;
        return (
          <g key={s.label}>
            <rect x={x} y={y} width={w} height={h} rx="12" fill="rgba(245,158,11,0.07)" stroke="rgba(245,158,11,0.55)" strokeWidth="2" strokeDasharray="12 8" />
            {[
              [x + 6, y + 6, 1, 1],
              [x + w - 6, y + 6, -1, 1],
              [x + 6, y + h - 6, 1, -1],
              [x + w - 6, y + h - 6, -1, -1],
            ].map(([cx, cy, dx, dy], i) => (
              <polyline key={i} points={`${cx + dx * L},${cy} ${cx},${cy} ${cx},${cy + dy * L}`} fill="none" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" opacity="0.9" />
            ))}
            <text x={x + w / 2} y={y + h / 2 + 8} textAnchor="middle" fontSize="26" fontWeight="800" fill="rgba(251,191,36,0.9)" fontFamily="JetBrains Mono, monospace" letterSpacing="1.5">
              {s.label.toUpperCase()}
            </text>
          </g>
        );
      })}

      {/* heat cells */}
      <g>
        {cells.map((c) => {
          const rel = c.weight / maxWeight;
          const alpha = 0.09 + 0.72 * Math.pow(rel, 0.72);
          const selected = selectedCell?.bx === c.bx && selectedCell?.by === c.by;
          return (
            <g key={`${c.bx}-${c.by}`} onClick={() => onSelectCell(selected ? null : { bx: c.bx, by: c.by })} style={{ cursor: "pointer" }}>
              <rect x={c.bx * CELL + 2} y={c.by * CELL + 2} width={CELL - 4} height={CELL - 4} rx="8" fill={hexToRgba(color, alpha)} stroke={selected ? "#F8FBFF" : hexToRgba(color, rel > 0.45 ? 0.75 : 0.25)} strokeWidth={selected ? 3 : 1.2} />
              {topCells.has(`${c.bx}|${c.by}`) && rel > 0.25 && (
                <text x={c.bx * CELL + CELL / 2} y={c.by * CELL + CELL / 2 + 6} textAnchor="middle" fontSize="19" fontWeight="700" fill="#F8FBFF" fontFamily="JetBrains Mono, monospace" opacity="0.95" style={{ pointerEvents: "none" }}>
                  {mode === "utility" ? c.weight : c.weight}
                </text>
              )}
              <title>{`${meta.label} · cell ${c.bx},${c.by} · ${mode === "utility" ? `${c.weight} casts across ${c.rounds} rounds / ${c.matches} matches` : `${c.weight} sniper damage events across ${c.rounds} rounds / ${c.matches} matches`}`}</title>
            </g>
          );
        })}
      </g>

      {/* selected cell ring */}
      {selectedCell && (
        <rect x={selectedCell.bx * CELL} y={selectedCell.by * CELL} width={CELL} height={CELL} rx="10" fill="none" stroke="#F8FBFF" strokeWidth="4" strokeDasharray="10 6" pointerEvents="none" />
      )}

      {/* callout labels */}
      {showLabels &&
        meta.callouts.map((c) => {
          const isSite = c.name.toLowerCase().includes("site");
          if (isSite) return null;
          const nearHeat = cells.some((cell) => Math.abs((cell.bx + 0.5) / 12 - c.x) < 0.09 && Math.abs((cell.by + 0.5) / 12 - c.y) < 0.09);
          return (
            <g key={c.name} pointerEvents="none" opacity={nearHeat ? 0.55 : 0.9}>
              <rect x={c.x * 1000 - c.name.length * 5.4 - 10} y={c.y * 1000 - 17} width={c.name.length * 10.8 + 20} height={28} rx="6" fill="#081221" opacity="0.86" stroke="rgba(120,160,205,0.28)" strokeWidth="1" />
              <text x={c.x * 1000} y={c.y * 1000 + 3} textAnchor="middle" fontSize="14" fontWeight="600" fill="#B9CDE6" fontFamily="JetBrains Mono, monospace" letterSpacing="0.8">
                {c.name.toUpperCase()}
              </text>
            </g>
          );
        })}

      {/* spawn */}
      <g pointerEvents="none">
        <rect x={meta.spawn.x * 1000 - 13} y={meta.spawn.y * 1000 - 13} width="26" height="26" rx="4" transform={`rotate(45 ${meta.spawn.x * 1000} ${meta.spawn.y * 1000})`} fill="#081221" stroke="#F59E0B" strokeWidth="2" />
        <text x={meta.spawn.x * 1000} y={meta.spawn.y * 1000 + 46} textAnchor="middle" fontSize="13" fontWeight="700" fill="#FBBF24" fontFamily="JetBrains Mono, monospace" letterSpacing="1.2">
          ATTACKER SPAWN
        </text>
      </g>

      {/* corner brackets + schematic note */}
      <g fill="none" stroke="rgba(0,174,239,0.5)" strokeWidth="2.5">
        <polyline points="48,24 24,24 24,48" />
        <polyline points="952,24 976,24 976,48" />
        <polyline points="48,976 24,976 24,952" />
        <polyline points="952,976 976,976 976,952" />
      </g>
      <text x="30" y="986" fontSize="12" fill="rgba(148,170,198,0.75)" fontFamily="JetBrains Mono, monospace" letterSpacing="1.2">
        {meta.label.toUpperCase()} · ORIGINAL SCHEMATIC · NOT OFFICIAL ART
      </text>
    </svg>
  );
}
