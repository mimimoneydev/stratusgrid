"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TopCommandBar } from "@/components/hud/TopCommandBar";
import { LeftFilterRail } from "@/components/hud/LeftFilterRail";
import { RightInspectorDrawer } from "@/components/hud/RightInspectorDrawer";
import { TimelineScrubber } from "@/components/hud/TimelineScrubber";
import { StratusMark } from "@/components/StratusMark";
import { getHealth, getMatch, getMatches } from "@/lib/api";
import { evaluateCounterStratClient, suggestCounterUtilities } from "@/lib/counterStrat";
import {
  counterScopeRounds,
  defaultRoundFor,
  defaultSequenceFor,
  filterRounds,
} from "@/lib/analytics";
import { FALLBACK_MATCHES, FALLBACK_MATCH_LIST } from "@/lib/fallbackData";
import {
  BUY_TIERS,
  DEFAULT_FILTERS,
  DEFAULT_LAYERS,
  ROLES,
  type CounterStratResponse,
  type CounterToolType,
  type FilterState,
  type HealthResponse,
  type HeatmapMode,
  type InspectorTab,
  type LayerKey,
  type MatchListItem,
  type MatchPayload,
  type PlacedUtility,
  type RoundSummary,
  type UploadResponse,
} from "@/lib/types";

const TacticalMapCanvas = dynamic(() => import("@/components/canvas/TacticalMapCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-2xl border border-edge bg-[#060B14]">
      <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-slate-500">Loading spatial engine…</div>
    </div>
  ),
});

interface ToastState {
  id: number;
  msg: string;
  kind: "info" | "success" | "warn" | "error";
}

function LoadingScreen({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-6">
      <div className="relative">
        <div className="absolute -inset-6 rounded-full bg-cyan/10 blur-2xl" />
        <StratusMark size={64} className="relative animate-pulse-dot" />
      </div>
      <div className="text-center">
        <div className="text-[15px] font-semibold tracking-tight text-white">{error ? "Telemetry link interrupted" : "Initializing tactical war room"}</div>
        <p className="mx-auto mt-1.5 max-w-[420px] text-[11.5px] leading-relaxed text-slate-500">
          {error ?? "Loading 3 simulated scrims · normalising trajectories · hydrating DuckDB tactical views…"}
        </p>
      </div>
      {!error && (
        <div className="h-1 w-[220px] overflow-hidden rounded-full bg-[#142137]">
          <div className="h-full w-1/3 animate-scan-x rounded-full bg-gradient-to-r from-transparent via-cyan to-transparent" />
        </div>
      )}
      {error && onRetry && (
        <button type="button" onClick={onRetry} className="btn-primary">
          Retry initialization
        </button>
      )}
    </div>
  );
}

export default function WarRoomPage() {
  const [matches, setMatches] = useState<MatchListItem[]>(FALLBACK_MATCH_LIST);
  const [selectedMatchId, setSelectedMatchId] = useState<string>(FALLBACK_MATCH_LIST[0]?.id ?? "c9-vs-neb-citadel");
  const [payload, setPayload] = useState<MatchPayload | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [selectedRoundNo, setSelectedRoundNo] = useState(4);
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({ ...DEFAULT_LAYERS });
  const [activeTab, setActiveTab] = useState<InspectorTab>("overview");
  const [selectedSequenceId, setSelectedSequenceId] = useState<string | null>(null);
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>("kills");

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const timeRef = useRef(0);
  useEffect(() => {
    timeRef.current = currentTime;
  }, [currentTime]);

  const [counterTool, setCounterTool] = useState<CounterToolType | null>(null);
  const [counterRadius, setCounterRadius] = useState(110);
  const [placedUtilities, setPlacedUtilities] = useState<PlacedUtility[]>([]);
  const [counterResult, setCounterResult] = useState<CounterStratResponse | null>(null);
  const [counterSource, setCounterSource] = useState<"engine" | "local">("local");
  const utilCounter = useRef(0);

  const [toast, setToast] = useState<ToastState | null>(null);
  const initRef = useRef(false);

  const showToast = useCallback((msg: string, kind: ToastState["kind"] = "info") => {
    setToast({ id: Date.now(), msg, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4800);
    return () => clearTimeout(timer);
  }, [toast]);

  const applyPayload = useCallback((p: MatchPayload) => {
    const preferred = defaultRoundFor(p);
    setPayload(p);
    setSelectedMatchId(p.match.id);
    setFilters({ ...DEFAULT_FILTERS, buyTiers: [...BUY_TIERS], roles: [...ROLES] });
    setSelectedRoundNo(preferred.round);
    setSelectedSequenceId(defaultSequenceFor(p, preferred.round));
    setCurrentTime(0);
    timeRef.current = 0;
    setPlaying(false);
    setSpeed(1);
    setLayers({ ...DEFAULT_LAYERS });
    setHeatmapMode("kills");
    setActiveTab("overview");
    setCounterTool(null);
    setPlacedUtilities([]);
    setCounterResult(null);
    setCounterSource("local");
    setLoading(false);
  }, []);

  const loadMatch = useCallback(
    async (id: string, online: boolean) => {
      setLoading(true);
      setPlaying(false);
      try {
        if (!online) throw new Error("offline");
        const p = await getMatch(id);
        applyPayload(p);
      } catch {
        const fb = FALLBACK_MATCHES[id];
        if (fb) {
          applyPayload(fb);
          if (online) {
            setConnected(false);
            showToast("Engine request failed — switched to the embedded offline snapshot.", "warn");
          }
        } else {
          setLoading(false);
          showToast("Could not load telemetry for that match.", "error");
        }
      }
    },
    [applyPayload, showToast],
  );

  const initialize = useCallback(async () => {
    setLoading(true);
    setInitError(null);
    try {
      const [h, m] = await Promise.all([getHealth(), getMatches()]);
      setHealth(h);
      setConnected(true);
      setMatches(m);
      const first = m.find((x) => x.id === "c9-vs-neb-citadel") ?? m[0];
      if (!first) throw new Error("No matches returned by engine");
      await loadMatch(first.id, true);
    } catch {
      setConnected(false);
      setHealth(null);
      setMatches(FALLBACK_MATCH_LIST);
      const fb = FALLBACK_MATCHES[FALLBACK_MATCH_LIST[0]?.id ?? "c9-vs-neb-citadel"];
      if (fb) {
        applyPayload(fb);
      } else {
        setLoading(false);
        setInitError("The analytics engine is unreachable and no embedded snapshot is available.");
      }
    }
  }, [applyPayload, loadMatch]);

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;
    void initialize();
  }, [initialize]);

  const handleSelectMatch = useCallback(
    (id: string) => {
      setSelectedMatchId(id);
      void loadMatch(id, connected);
    },
    [connected, loadMatch],
  );

  const handleUploaded = useCallback(
    (res: UploadResponse) => {
      setConnected(true);
      setMatches((prev) => (prev.some((m) => m.id === res.match.id) ? prev.map((m) => (m.id === res.match.id ? res.match : m)) : [...prev, res.match]));
      showToast(`Ingested ${res.match.map_name} vs ${res.match.opponent_name} — ${res.ingested_events.toLocaleString()} events normalised.`, "success");
      void loadMatch(res.match.id, true);
    },
    [loadMatch, showToast],
  );

  const selectedRound: RoundSummary | null = useMemo(() => {
    if (!payload) return null;
    return payload.rounds.find((r) => r.round === selectedRoundNo) ?? payload.rounds[0] ?? null;
  }, [payload, selectedRoundNo]);

  const filteredRounds = useMemo(() => (payload ? filterRounds(payload.rounds, filters) : []), [payload, filters]);

  // Keep the selected round inside the active filter slice.
  useEffect(() => {
    if (!payload || !selectedRound) return;
    if (filteredRounds.length > 0 && !filteredRounds.some((r) => r.round === selectedRoundNo)) {
      const first = filteredRounds[0];
      setSelectedRoundNo(first.round);
      setSelectedSequenceId(defaultSequenceFor(payload, first.round));
      setCurrentTime(0);
      timeRef.current = 0;
      setPlaying(false);
    }
  }, [filteredRounds, selectedRoundNo, payload, selectedRound]);

  // Clamp timeline when round changes.
  useEffect(() => {
    if (!selectedRound) return;
    if (currentTime > selectedRound.timeline_max) {
      setCurrentTime(selectedRound.timeline_max);
      timeRef.current = selectedRound.timeline_max;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRound]);

  // 60 FPS playback loop.
  useEffect(() => {
    if (!playing || !selectedRound) return;
    let raf = 0;
    let last = performance.now();
    const maxT = selectedRound.timeline_max;
    const tick = (now: number) => {
      const dt = Math.min(0.12, (now - last) / 1000);
      last = now;
      const next = timeRef.current + dt * speed;
      if (next >= maxT) {
        timeRef.current = maxT;
        setCurrentTime(maxT);
        setPlaying(false);
        return;
      }
      timeRef.current = next;
      setCurrentTime(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, selectedRound]);

  const togglePlay = useCallback(() => {
    if (!selectedRound) return;
    setPlaying((prev) => {
      if (!prev && timeRef.current >= selectedRound.timeline_max - 0.05) {
        timeRef.current = 0;
        setCurrentTime(0);
      }
      return !prev;
    });
  }, [selectedRound]);

  const seekTo = useCallback(
    (t: number) => {
      if (!selectedRound) return;
      const clamped = Math.max(0, Math.min(selectedRound.timeline_max, t));
      timeRef.current = clamped;
      setCurrentTime(clamped);
    },
    [selectedRound],
  );

  const selectRound = useCallback(
    (roundNo: number, t: number | null = 0) => {
      if (!payload) return;
      setSelectedRoundNo(roundNo);
      setSelectedSequenceId(defaultSequenceFor(payload, roundNo));
      setPlaying(false);
      const nextT = t ?? 0;
      timeRef.current = nextT;
      setCurrentTime(nextT);
    },
    [payload],
  );

  const jumpTo = useCallback(
    (roundNo: number, t?: number | null) => {
      if (!payload) return;
      const target = payload.rounds.find((r) => r.round === roundNo);
      if (!target) return;
      if (!filteredRounds.some((r) => r.round === roundNo)) {
        setFilters({ perspective: target.c9_side, buyTiers: [...BUY_TIERS], roles: [...ROLES], outcome: "all" });
      }
      setSelectedRoundNo(roundNo);
      setSelectedSequenceId(defaultSequenceFor(payload, roundNo));
      setPlaying(false);
      const nextT = Math.max(0, Math.min(target.timeline_max, t ?? 0));
      timeRef.current = nextT;
      setCurrentTime(nextT);
    },
    [payload, filteredRounds],
  );

  const handleSeekFromFeed = useCallback(
    (t: number) => {
      setPlaying(false);
      seekTo(t);
    },
    [seekTo],
  );

  const handleSelectSequence = useCallback(
    (id: string, t?: number) => {
      if (!payload) return;
      const seq = payload.sequences.find((s) => s.id === id);
      if (!seq) return;
      const seekT = Math.max(0, Math.min(selectedRound?.round === seq.round ? (selectedRound?.timeline_max ?? 100) : 100, t ?? seq.start_t));
      if (seq.round !== selectedRoundNo) {
        const target = payload.rounds.find((r) => r.round === seq.round);
        if (target && !filteredRounds.some((r) => r.round === seq.round)) {
          setFilters({ perspective: target.c9_side, buyTiers: [...BUY_TIERS], roles: [...ROLES], outcome: "all" });
        }
        setSelectedRoundNo(seq.round);
        const clamped = Math.max(0, Math.min(target?.timeline_max ?? 100, t ?? seq.start_t));
        timeRef.current = clamped;
        setCurrentTime(clamped);
      } else {
        setPlaying(false);
        seekTo(seekT);
      }
      setSelectedSequenceId(id);
      setPlaying(false);
      setActiveTab("combos");
    },
    [payload, selectedRound, selectedRoundNo, filteredRounds, seekTo],
  );

  const handleResetFilters = useCallback(() => {
    setFilters({ ...DEFAULT_FILTERS, buyTiers: [...BUY_TIERS], roles: [...ROLES] });
  }, []);

  const toggleLayer = useCallback(
    (key: LayerKey) => {
      const nextVal = !layers[key];
      setLayers((prev) => ({ ...prev, [key]: nextVal }));
      if (key === "counter") {
        if (nextVal) {
          setCounterTool((prev) => prev ?? "smoke");
          setActiveTab("counter");
        } else {
          setCounterTool(null);
        }
      }
    },
    [layers],
  );

  const handleCounterToolChange = useCallback((tool: CounterToolType | null) => {
    if (tool) {
      setLayers((prev) => ({ ...prev, counter: true }));
      setActiveTab("counter");
    }
    setCounterTool(tool);
  }, []);

  const handlePlaceUtility = useCallback(
    (x: number, y: number) => {
      if (!counterTool) return;
      if (placedUtilities.length >= 12) {
        showToast("Maximum of 12 virtual utilities per evaluation.", "warn");
        return;
      }
      utilCounter.current += 1;
      const sameType = placedUtilities.filter((u) => u.type === counterTool).length + 1;
      const utility: PlacedUtility = {
        id: `util-${Date.now().toString(36)}-${utilCounter.current}`,
        type: counterTool,
        x,
        y,
        radius: counterRadius,
        label: `${counterTool === "smoke" ? "Smoke" : "Flash"} ${sameType}`,
      };
      setPlacedUtilities((prev) => [...prev, utility]);
      setActiveTab("counter");
    },
    [counterTool, counterRadius, placedUtilities, showToast],
  );

  const handleRemoveUtility = useCallback((id: string) => {
    setPlacedUtilities((prev) => prev.filter((u) => u.id !== id));
  }, []);

  const handleClearUtilities = useCallback(() => {
    setPlacedUtilities([]);
    setCounterResult(null);
    setCounterSource("local");
  }, []);

  const counterScopeRoundIds = useMemo(() => (payload ? counterScopeRounds(payload, filters) : []), [payload, filters]);

  const handleQuickSetup = useCallback(() => {
    if (!payload) return;
    const suggestions = suggestCounterUtilities(payload, counterScopeRoundIds);
    if (!suggestions.length) {
      showToast("No attacker execute sequences are in scope for a quick setup.", "warn");
      return;
    }
    setPlacedUtilities(suggestions);
    setLayers((prev) => ({ ...prev, counter: true }));
    setActiveTab("counter");
    setCounterTool(null);
    showToast("Quick setup deployed — smoke + counter-flash placed on the top execute.", "success");
  }, [payload, counterScopeRoundIds, showToast]);

  // Instant local preview, debounced engine sync.
  const localCounterResult = useMemo(
    () => (payload ? evaluateCounterStratClient(payload, placedUtilities, counterScopeRoundIds) : null),
    [payload, placedUtilities, counterScopeRoundIds],
  );

  useEffect(() => {
    setCounterResult(localCounterResult);
    setCounterSource("local");
    if (!payload || !connected || !localCounterResult || placedUtilities.length === 0) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await evaluateCounterStratClientServer(payload.match.id, placedUtilities, counterScopeRoundIds);
        if (!cancelled) {
          setCounterResult(res);
          setCounterSource("engine");
        }
      } catch {
        // Keep the instant local result.
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [payload, connected, localCounterResult, placedUtilities, counterScopeRoundIds]);

  // Keyboard shortcuts: Space play/pause, arrows scrub, R restart, 1/2 speed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (!selectedRound) return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPlaying(false);
        seekTo(timeRef.current - (e.shiftKey ? 5 : 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setPlaying(false);
        seekTo(timeRef.current + (e.shiftKey ? 5 : 1));
      } else if (e.key.toLowerCase() === "r") {
        setPlaying(false);
        seekTo(0);
      } else if (e.key === "1") {
        setSpeed(1);
      } else if (e.key === "2") {
        setSpeed(2);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedRound, togglePlay, seekTo]);

  const toastTone =
    toast?.kind === "success"
      ? "border-emerald/45 bg-emerald/[0.1] text-emerald-soft"
      : toast?.kind === "warn"
        ? "border-amber/45 bg-amber/[0.1] text-amber-soft"
        : toast?.kind === "error"
          ? "border-crimson/45 bg-crimson/[0.1] text-crimson-soft"
          : "border-cyan/40 bg-cyan/[0.08] text-cyan-soft";

  return (
    <div className="h-screen w-screen overflow-x-auto overflow-y-hidden">
      <div className="flex h-full min-w-[1180px] flex-col">
        <TopCommandBar matches={matches} selectedMatchId={selectedMatchId} onSelectMatch={handleSelectMatch} health={health} connected={connected} onUploaded={handleUploaded} />

        <div className="mx-3 mt-3 flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-amber/25 bg-amber/[0.05] px-3.5 py-2">
          <span className="chip !border-amber/40 !bg-amber/10 !px-1.5 !py-0.5 !text-[8px] !text-amber-soft">Synthetic sandbox</span>
          <span className="text-[11px] leading-relaxed text-slate-400">
            Deterministic simulated scrims (3 original maps, 24 rounds each) for interactive what-if counter-strat modelling, timeline playback and utility choreography. Not real match data.
          </span>
          <Link href="/" className="ml-auto shrink-0 font-mono text-[9px] font-semibold uppercase tracking-[0.13em] text-cyan-soft hover:text-cyan-100">
            ← Official GRID scouting room
          </Link>
        </div>

        {payload && selectedRound ? (
          <main className="flex min-h-0 flex-1 gap-3 px-3 pb-3 pt-3">
            <LeftFilterRail
              payload={payload}
              filters={filters}
              filteredRounds={filteredRounds}
              selectedRoundNo={selectedRound.round}
              onFiltersChange={setFilters}
              onSelectRound={(rn) => selectRound(rn, 0)}
              onResetFilters={handleResetFilters}
            />

            <section className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="min-h-0 flex-1">
                <TacticalMapCanvas
                  payload={payload}
                  selectedRound={selectedRound}
                  filteredRounds={filteredRounds}
                  filters={filters}
                  layers={layers}
                  onToggleLayer={toggleLayer}
                  heatmapMode={heatmapMode}
                  onHeatmapModeChange={setHeatmapMode}
                  currentTime={currentTime}
                  activeSequenceId={selectedSequenceId}
                  onSelectSequence={handleSelectSequence}
                  onJumpToEvent={jumpTo}
                  counterUtilities={placedUtilities}
                  counterResult={counterResult}
                  counterTool={counterTool}
                  counterRadius={counterRadius}
                  onPlaceUtility={handlePlaceUtility}
                  onRemoveUtility={handleRemoveUtility}
                  onResetFilters={handleResetFilters}
                />
              </div>
              <TimelineScrubber
                payload={payload}
                round={selectedRound}
                currentTime={currentTime}
                playing={playing}
                speed={speed}
                onTimeChange={(t) => {
                  setPlaying(false);
                  seekTo(t);
                }}
                onTogglePlay={togglePlay}
                onSpeedChange={setSpeed}
                onRestart={() => {
                  setPlaying(false);
                  seekTo(0);
                }}
              />
            </section>

            <RightInspectorDrawer
              payload={payload}
              selectedRound={selectedRound}
              filteredRounds={filteredRounds}
              filters={filters}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              selectedSequenceId={selectedSequenceId}
              onSelectSequence={handleSelectSequence}
              onJump={jumpTo}
              onSeek={handleSeekFromFeed}
              counterResult={counterResult}
              counterSource={counterSource}
              counterScopeRoundIds={counterScopeRoundIds}
              placedUtilities={placedUtilities}
              counterTool={counterTool}
              counterRadius={counterRadius}
              onCounterToolChange={handleCounterToolChange}
              onCounterRadiusChange={setCounterRadius}
              onRemoveUtility={handleRemoveUtility}
              onClearUtilities={handleClearUtilities}
              onQuickSetup={handleQuickSetup}
              connected={connected}
            />
          </main>
        ) : (
          <LoadingScreen error={loading ? null : initError} onRetry={() => void initialize()} />
        )}

        {toast && (
          <div className={`fixed right-4 top-20 z-[70] flex max-w-[420px] animate-fade-up items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[11.5px] leading-relaxed shadow-panel backdrop-blur-xl ${toastTone}`} role="status">
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-current text-[9px] font-bold">{toast.kind === "success" ? "✓" : toast.kind === "error" ? "!" : "i"}</span>
            <span className="min-w-0 flex-1">{toast.msg}</span>
            <button type="button" onClick={() => setToast(null)} className="ml-1 shrink-0 opacity-60 transition-opacity hover:opacity-100" aria-label="Dismiss notification">
              <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m2.5 2.5 7 7m0-7-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Server-side counter-strat evaluation (kept in a thin wrapper so the API import
// stays out of the canvas bundle).
async function evaluateCounterStratClientServer(matchId: string, utilities: PlacedUtility[], roundIds: number[]): Promise<CounterStratResponse> {
  const { evaluateCounterStrat } = await import("@/lib/api");
  return evaluateCounterStrat({
    match_id: matchId,
    utilities: utilities.map((u) => ({ id: u.id, type: u.type, x: u.x, y: u.y, radius: u.radius, label: u.label })),
    round_ids: roundIds,
  });
}
