"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Group, Layer, Rect, Stage } from "react-konva";
import type Konva from "konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { MapVectorLayer } from "./MapVectorLayer";
import { HeatmapLayer } from "./HeatmapLayer";
import { SightlineLayer } from "./SightlineLayer";
import { UtilityComboLayer } from "./UtilityComboLayer";
import { CounterStratLayer } from "./CounterStratLayer";
import { PlayerLayer } from "./PlayerLayer";
import type {
  CounterStratResponse,
  CounterToolType,
  FilterState,
  HeatmapMode,
  LayerKey,
  MatchPayload,
  PlacedUtility,
  RoundSummary,
} from "@/lib/types";
import { cn, focusOf, fmtPct, opponentOf } from "@/lib/analytics";

interface Props {
  payload: MatchPayload;
  selectedRound: RoundSummary;
  filteredRounds: RoundSummary[];
  filters: FilterState;
  layers: Record<LayerKey, boolean>;
  onToggleLayer: (key: LayerKey) => void;
  heatmapMode: HeatmapMode;
  onHeatmapModeChange: (mode: HeatmapMode) => void;
  currentTime: number;
  activeSequenceId: string | null;
  onSelectSequence: (id: string, t: number) => void;
  onJumpToEvent: (round: number, t: number) => void;
  counterUtilities: PlacedUtility[];
  counterResult: CounterStratResponse | null;
  counterTool: CounterToolType | null;
  counterRadius: number;
  onPlaceUtility: (x: number, y: number) => void;
  onRemoveUtility: (id: string) => void;
  onResetFilters: () => void;
}

const LAYER_META: { key: LayerKey; short: string; title: string }[] = [
  { key: "floorplan", short: "MAP", title: "Architectural floorplan — original vector geometry, walls, cover, sites and callouts" },
  { key: "heatmap", short: "HEAT", title: "Kill & position density heatmap (Gaussian KDE over filtered rounds)" },
  { key: "sightlines", short: "DUELS", title: "First-duel & sniper sightline matrix with trade-spacing tooltips" },
  { key: "utility", short: "UTILITY", title: "Utility execute choreography — 4s / 220px clustered sequences" },
  { key: "counter", short: "COUNTER", title: "Interactive What-If counter-strat tool — click the map to place defensive utility" },
];

function LayerGlyph({ layer }: { layer: LayerKey }) {
  const common = { width: 12, height: 12, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (layer === "floorplan")
    return (
      <svg {...common}>
        <rect x="2" y="2.5" width="12" height="11" rx="1.6" />
        <path d="M2 7h5M7 7v6.5M7 10.5h7" />
      </svg>
    );
  if (layer === "heatmap")
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="8" cy="8" r="4" opacity=".7" />
        <circle cx="8" cy="8" r="6.6" opacity=".4" />
      </svg>
    );
  if (layer === "sightlines")
    return (
      <svg {...common}>
        <path d="M2.5 12.5 12.5 3M9 3h3.5v3.5" />
        <circle cx="2.5" cy="12.5" r="1.3" fill="currentColor" stroke="none" />
      </svg>
    );
  if (layer === "utility")
    return (
      <svg {...common}>
        <path d="M8 1.8 13.4 4.9v6.2L8 14.2 2.6 11.1V4.9L8 1.8Z" />
        <circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M8 1.8 13 3.8v3.7c0 3-2.1 5.2-5 6.5-2.9-1.3-5-3.5-5-6.5V3.8L8 1.8Z" />
      <circle cx="8" cy="7.2" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function fitView(w: number, h: number) {
  const pad = 14;
  const scale = Math.max(0.15, Math.min((w - pad * 2) / 1000, (h - pad * 2) / 1000));
  return { scale, x: (w - 1000 * scale) / 2, y: (h - 1000 * scale) / 2 };
}

export default function TacticalMapCanvas({
  payload,
  selectedRound,
  filteredRounds,
  filters,
  layers,
  onToggleLayer,
  heatmapMode,
  onHeatmapModeChange,
  currentTime,
  activeSequenceId,
  onSelectSequence,
  onJumpToEvent,
  counterUtilities,
  counterResult,
  counterTool,
  counterRadius,
  onPlaceUtility,
  onRemoveUtility,
  onResetFilters,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const [size, setSize] = useState({ w: 820, h: 620 });
  const [view, setView] = useState(() => fitView(820, 620));
  const fitRef = useRef(view);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const apply = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(260, Math.floor(rect.height));
      setSize({ w, h });
      const f = fitView(w, h);
      fitRef.current = f;
      setView(f);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const resetView = useCallback(() => {
    setView(fitRef.current);
  }, []);

  const zoomBy = useCallback((factor: number) => {
    setView((prev) => {
      const base = fitRef.current;
      const minScale = base.scale * 0.82;
      const maxScale = base.scale * 5.2;
      const nextScale = Math.max(minScale, Math.min(maxScale, prev.scale * factor));
      const cx = size.w / 2;
      const cy = size.h / 2;
      const wx = (cx - prev.x) / prev.scale;
      const wy = (cy - prev.y) / prev.scale;
      return { scale: nextScale, x: cx - wx * nextScale, y: cy - wy * nextScale };
    });
  }, [size.w, size.h]);

  const onWheel = useCallback((e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    setView((prev) => {
      const base = fitRef.current;
      const minScale = base.scale * 0.82;
      const maxScale = base.scale * 5.2;
      const factor = e.evt.deltaY > 0 ? 0.9 : 1.1;
      const nextScale = Math.max(minScale, Math.min(maxScale, prev.scale * factor));
      const wx = (pointer.x - prev.x) / prev.scale;
      const wy = (pointer.y - prev.y) / prev.scale;
      return { scale: nextScale, x: pointer.x - wx * nextScale, y: pointer.y - wy * nextScale };
    });
  }, []);

  const onStageClick = useCallback(
    (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (!counterTool) return;
      void e;
      const stage = stageRef.current;
      if (!stage) return;
      const ptr = stage.getPointerPosition();
      if (!ptr) return;
      const x = (ptr.x - view.x) / view.scale;
      const y = (ptr.y - view.y) / view.scale;
      if (x < 0 || x > 1000 || y < 0 || y > 1000) return;
      onPlaceUtility(Math.round(Math.max(15, Math.min(985, x)) * 10) / 10, Math.round(Math.max(15, Math.min(985, y)) * 10) / 10);
    },
    [counterTool, onPlaceUtility, view.x, view.y, view.scale],
  );

  const roundIds = filteredRounds.map((r) => r.round);
  const hasSlice = filteredRounds.length > 0;
  const focus = focusOf(payload);
  const opp = opponentOf(payload);
  const zoomPct = Math.round((view.scale / (fitRef.current.scale || view.scale)) * 100);
  const score = counterResult?.score ?? 0;
  const grade = counterResult?.grade ?? "F";
  const gaugeColor = score >= 70 ? "#10B981" : score >= 40 ? "#F59E0B" : score > 0 ? "#F43F5E" : "#475569";
  const gaugeR = 17;
  const gaugeC = 2 * Math.PI * gaugeR;

  return (
    <div
      ref={wrapRef}
      className={cn(
        "relative h-full min-h-0 w-full overflow-hidden rounded-2xl border border-edge bg-[#060B14]",
        counterTool ? "cursor-crosshair" : dragging ? "cursor-grabbing" : "cursor-grab",
      )}
    >
      {/* Ambient map backdrop */}
      <div className="pointer-events-none absolute inset-0 hud-grid opacity-40" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,rgba(0,174,239,0.08),transparent_65%)]" />

      <Stage
        ref={stageRef}
        width={size.w}
        height={size.h}
        onWheel={onWheel}
        onClick={onStageClick}
        onTap={onStageClick}
        className="absolute inset-0"
      >
        <Layer>
          <Group
            x={view.x}
            y={view.y}
            scaleX={view.scale}
            scaleY={view.scale}
            draggable={!counterTool}
            onDragStart={() => setDragging(true)}
            onDragMove={(e) => {
              setView((prev) => ({ ...prev, x: e.target.x(), y: e.target.y() }));
            }}
            onDragEnd={(e) => {
              setDragging(false);
              setView((prev) => ({ ...prev, x: e.target.x(), y: e.target.y() }));
            }}
          >
            {/* Always keep a dark plate behind everything */}
            <Rect x={0} y={0} width={1000} height={1000} fill="#07101E" cornerRadius={18} stroke="#162B45" strokeWidth={1.5} />

            {layers.floorplan && <MapVectorLayer map={payload.map} />}

            <Group listening={!counterTool}>
            {hasSlice && layers.heatmap && (
              <HeatmapLayer payload={payload} roundIds={roundIds} roles={filters.roles} mode={heatmapMode} />
            )}

            {hasSlice && layers.sightlines && (
              <SightlineLayer
                payload={payload}
                roundIds={roundIds}
                roles={filters.roles}
                selectedRound={selectedRound.round}
                onJumpToEvent={onJumpToEvent}
              />
            )}

            {hasSlice && layers.utility && (
              <UtilityComboLayer
                payload={payload}
                selectedRound={selectedRound.round}
                roles={filters.roles}
                activeSequenceId={activeSequenceId}
                currentTime={currentTime}
                onSelectSequence={onSelectSequence}
              />
            )}

            {hasSlice && (
              <PlayerLayer
                payload={payload}
                round={selectedRound}
                currentTime={currentTime}
                roles={filters.roles}
                dimmed={Boolean(counterTool)}
              />
            )}
            </Group>

            {layers.counter && (
              <CounterStratLayer
                utilities={counterUtilities}
                result={counterResult}
                tool={counterTool}
                onRemoveUtility={onRemoveUtility}
              />
            )}
          </Group>
        </Layer>
      </Stage>

      {/* Top-left map + round identity */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[292px] rounded-xl border border-edge/80 bg-[#08101D]/85 px-3.5 py-2.5 shadow-panel backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan shadow-[0_0_8px_rgba(0,174,239,.9)]" />
          <span className="label-caps !text-[9px] !text-cyan-soft">{payload.map.layout}</span>
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-[19px] font-bold leading-none tracking-tight text-white">{payload.map.name}</span>
          <span className="truncate font-mono text-[9px] text-slate-500">{payload.map.tagline}</span>
        </div>
        <div className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.14em] text-slate-600">Original vector floorplan</div>
        <div className="mt-2 flex items-center gap-2 border-t border-edge/70 pt-2">
          <span className="mono text-[11px] font-semibold text-amber-soft">ROUND {String(selectedRound.round).padStart(2, "0")}</span>
          <span className={cn("chip !px-1.5 !py-0.5 !text-[8px]", selectedRound.c9_won ? "border-cyan/40 bg-cyan/10 text-cyan-soft" : "border-crimson/40 bg-crimson/10 text-crimson-soft")}>
            {selectedRound.c9_won ? `${focus.short} WIN` : `${opp.short} WIN`}
          </span>
          <span className="mono text-[10px] text-slate-400 tabular">
            {focus.short} {selectedRound.score_c9}–{selectedRound.score_opp} {opp.short}
          </span>
        </div>
        <div className="mt-1.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-slate-500">
          {hasSlice ? `${filteredRounds.length} filtered rounds · ${filters.roles.length}/4 roles` : "empty filter slice"}
        </div>
      </div>

      {/* Top-right layer bar */}
      <div className="absolute right-3 top-3 z-20 flex items-center gap-0.5 rounded-xl border border-edge/80 bg-[#08101D]/88 p-1 shadow-panel backdrop-blur-md">
        {LAYER_META.map((l) => {
          const active = layers[l.key];
          const counter = l.key === "counter";
          return (
            <button
              key={l.key}
              type="button"
              onClick={() => onToggleLayer(l.key)}
              title={l.title}
              aria-pressed={active}
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-2 py-1.5 font-mono text-[8.5px] font-semibold uppercase tracking-[0.1em] transition-all",
                active
                  ? counter
                    ? "border-amber/55 bg-amber/15 text-amber-soft shadow-[0_0_14px_rgba(245,158,11,.16)]"
                    : "border-cyan/50 bg-cyan/15 text-cyan-soft shadow-[0_0_14px_rgba(0,174,239,.16)]"
                  : "border-transparent text-slate-500 hover:bg-white/[0.04] hover:text-slate-300",
              )}
            >
              <LayerGlyph layer={l.key} />
              {l.short}
            </button>
          );
        })}
      </div>

      {/* Placement mode hint */}
      {counterTool && (
        <div className="pointer-events-none absolute right-3 top-[56px] z-20 flex items-center gap-2 rounded-lg border border-amber/45 bg-[#160F04]/92 px-2.5 py-1.5 font-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-amber-soft shadow-panel backdrop-blur-md">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber opacity-70" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-amber" />
          </span>
          Placement mode · click map to deploy {counterTool === "smoke" ? "smoke" : "counter-flash"} · r={counterRadius}
        </div>
      )}

      {/* Bottom-left legend + heat mode */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-3 rounded-xl border border-edge/80 bg-[#08101D]/85 px-3 py-2 shadow-panel backdrop-blur-md">
        <div className="flex items-center gap-2.5 font-mono text-[8.5px] uppercase tracking-[0.08em] text-slate-400">
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-cyan" /> {focus.short}</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-crimson" /> {opp.short}</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald" /> Traded</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rotate-45 bg-amber" /> Utility</span>
        </div>
        {layers.heatmap && (
          <>
            <span className="h-4 w-px bg-edge-2" />
            <div className="flex items-center gap-0.5 rounded-md border border-edge-2/80 bg-[#070D18]/80 p-0.5">
              {(["kills", "presence"] as HeatmapMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onHeatmapModeChange(m)}
                  className={cn(
                    "rounded px-1.5 py-1 font-mono text-[8px] font-semibold uppercase tracking-[0.08em] transition-colors",
                    heatmapMode === m ? "bg-cyan/20 text-cyan-soft" : "text-slate-500 hover:text-slate-300",
                  )}
                  title={m === "kills" ? "Kill density heatmap" : "Player presence heatmap"}
                >
                  {m}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Bottom-right counter score + zoom */}
      <div className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2">
        {layers.counter && (
          <div className="flex items-center gap-2.5 rounded-xl border border-edge/80 bg-[#08101D]/88 px-3 py-2 shadow-panel backdrop-blur-md">
            <div className="text-right">
              <div className="font-mono text-[8px] uppercase tracking-[0.14em] text-slate-500">Counter-strat</div>
              <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
                <span className="mono text-[17px] font-semibold leading-none text-white tabular">{score.toFixed(0)}%</span>
                <span className="mono text-[11px] font-bold" style={{ color: gaugeColor }}>{grade}</span>
              </div>
            </div>
            <svg width="42" height="42" viewBox="0 0 42 42" aria-hidden="true">
              <circle cx="21" cy="21" r={gaugeR} fill="none" stroke="#1B2A42" strokeWidth="3.5" />
              <circle
                cx="21"
                cy="21"
                r={gaugeR}
                fill="none"
                stroke={gaugeColor}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={`${gaugeC}`}
                strokeDashoffset={`${gaugeC * (1 - Math.max(0, Math.min(100, score)) / 100)}`}
                transform="rotate(-90 21 21)"
                style={{ filter: `drop-shadow(0 0 5px ${gaugeColor})`, transition: "stroke-dashoffset .35s ease, stroke .35s ease" }}
              />
            </svg>
          </div>
        )}
        <div className="flex items-center gap-0.5 rounded-xl border border-edge/80 bg-[#08101D]/85 p-1 shadow-panel backdrop-blur-md">
          <button type="button" onClick={() => zoomBy(0.86)} className="btn-ghost h-7 w-7 !p-0" aria-label="Zoom out" title="Zoom out">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
          <span className="mono w-10 text-center text-[9px] text-slate-400 tabular">{zoomPct}%</span>
          <button type="button" onClick={() => zoomBy(1.16)} className="btn-ghost h-7 w-7 !p-0" aria-label="Zoom in" title="Zoom in">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 6h7M6 2.5v7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
          <span className="mx-0.5 h-4 w-px bg-edge-2" />
          <button type="button" onClick={resetView} className="btn-ghost h-7 px-2 !py-0 font-mono text-[8.5px] uppercase tracking-wider" title="Reset zoom & pan" aria-label="Reset map view">
            Fit
          </button>
        </div>
      </div>

      {/* Empty slice overlay */}
      {!hasSlice && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060B14]/55 p-6 backdrop-blur-[2px]">
          <div className="glass max-w-[340px] rounded-2xl px-6 py-6 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-amber/35 bg-amber/10 text-amber-soft">
              <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M3 5h14l-5.4 6.2v4.6l-3.2 1.2v-5.8L3 5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="text-[15px] font-semibold text-white">No rounds in this filter slice</div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-400">
              The current perspective, buy-tier, role and outcome combination has no matching rounds. Loosen a filter or reset the rail to bring the map back online.
            </p>
            <button type="button" onClick={onResetFilters} className="btn-primary mt-4">
              Reset all filters
            </button>
          </div>
        </div>
      )}

      {/* Subtle vignette */}
      <div className="pointer-events-none absolute inset-0 rounded-2xl shadow-[inset_0_0_80px_rgba(0,0,0,0.55)]" />
    </div>
  );
}
