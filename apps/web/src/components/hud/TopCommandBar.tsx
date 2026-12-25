"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { importSample, uploadMatch } from "@/lib/api";
import { cn } from "@/lib/analytics";
import type { HealthResponse, MatchListItem, UploadResponse } from "@/lib/types";
import { Wordmark } from "@/components/StratusMark";

interface Props {
  matches: MatchListItem[];
  selectedMatchId: string;
  onSelectMatch: (id: string) => void;
  health: HealthResponse | null;
  connected: boolean;
  onUploaded: (res: UploadResponse) => void;
}

function UploadIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 10.5V2.2M5 5l3-3 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.5 10.5v2.2c0 .6.5 1.1 1.1 1.1h8.8c.6 0 1.1-.5 1.1-1.1v-2.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function UploadModal({
  open,
  onClose,
  onUploaded,
  connected,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: (res: UploadResponse) => void;
  connected: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<"file" | "sample" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResponse | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  useEffect(() => {
    if (open) {
      setError(null);
      setResult(null);
      setFile(null);
      setBusy(null);
      setDragging(false);
    }
  }, [open]);

  const runFile = async (f: File) => {
    setBusy("file");
    setError(null);
    try {
      const res = await uploadMatch(f);
      setResult(res);
      onUploaded(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(null);
    }
  };

  const runSample = async () => {
    setBusy("sample");
    setError(null);
    try {
      const res = await importSample("citadel");
      setResult(res);
      onUploaded(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sample import failed.");
    } finally {
      setBusy(null);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Upload GRID JSONL telemetry" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="glass w-full max-w-[600px] animate-fade-up overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-edge px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan/35 bg-cyan/10 text-cyan-soft">
              <UploadIcon size={16} />
            </span>
            <div>
              <div className="text-sm font-semibold tracking-tight text-white">Ingest GRID telemetry</div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-slate-500">JSONL → affine normalise → DuckDB → spatial models</div>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={Boolean(busy)} className="btn-ghost h-8 w-8 !p-0" aria-label="Close upload dialog">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="m3.5 3.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="space-y-4 p-5">
          {!connected && (
            <div className="flex items-start gap-2 rounded-lg border border-amber/35 bg-amber/[0.07] px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-100/90">
              <span className="mt-0.5 text-amber">!</span>
              <span>
                The analytics engine is offline, so uploads cannot be ingested right now. Start it with{" "}
                <code className="rounded bg-black/30 px-1 font-mono text-[10.5px]">docker compose up</code> or{" "}
                <code className="rounded bg-black/30 px-1 font-mono text-[10.5px]">uvicorn app.main:app --port 8000</code>; the war room already works on its embedded snapshot.
              </span>
            </div>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) {
                setFile(f);
                setError(null);
              }
            }}
            onClick={() => inputRef.current?.click()}
            className={cn(
              "group relative cursor-pointer overflow-hidden rounded-xl border-2 border-dashed px-5 py-7 text-center transition-all",
              dragging ? "border-cyan bg-cyan/[0.08]" : "border-edge-2 bg-[#070D18]/70 hover:border-cyan/50 hover:bg-cyan/[0.03]",
            )}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".jsonl,.ndjson,.json,application/x-ndjson,application/json,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setFile(f);
                  setError(null);
                }
                e.target.value = "";
              }}
            />
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-edge-2 bg-[#0C1729] text-cyan-soft transition-transform group-hover:scale-105">
              <UploadIcon size={19} />
            </div>
            {file ? (
              <>
                <div className="text-[13px] font-semibold text-white">{file.name}</div>
                <div className="mt-1 font-mono text-[10px] text-slate-500">{(file.size / 1024).toFixed(1)} KB · ready to ingest</div>
              </>
            ) : (
              <>
                <div className="text-[13px] font-medium text-slate-200">Drop a GRID JSONL export here, or click to browse</div>
                <div className="mt-1 font-mono text-[10px] text-slate-500">.jsonl · .ndjson · up to 30 MB · no data leaves your machine</div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-primary flex-1" disabled={!file || Boolean(busy) || !connected} onClick={() => file && void runFile(file)}>
              {busy === "file" ? (
                <>
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-cyan-soft border-t-transparent" /> Ingesting &amp; normalising…
                </>
              ) : (
                <>
                  <UploadIcon size={13} /> Ingest JSONL file
                </>
              )}
            </button>
            <button type="button" className="btn" disabled={Boolean(busy) || !connected} onClick={() => void runSample()}>
              {busy === "sample" ? (
                <>
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-cyan-soft border-t-transparent" /> Importing sample…
                </>
              ) : (
                "Load bundled scrim sample"
              )}
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-crimson/40 bg-crimson/[0.08] px-3 py-2.5 text-[11.5px] leading-relaxed text-crimson-soft">
              <span className="font-semibold text-crimson-soft">Ingestion rejected:</span> {error}
            </div>
          )}
          {result && (
            <div className="rounded-lg border border-emerald/40 bg-emerald/[0.07] px-3 py-2.5 text-[11.5px] leading-relaxed text-emerald-soft">
              <span className="font-semibold">Loaded {result.match.map_name} vs {result.match.opponent_name}</span> — {result.ingested_events.toLocaleString()} events,{" "}
              {result.normalized_frames.toLocaleString()} normalised trajectory frames. Selecting it in the war room now.
              {result.warnings.length > 0 && <div className="mt-1 text-[10.5px] text-emerald-100/70">{result.warnings[0]}</div>}
            </div>
          )}

          <div className="divider" />
          <div className="grid gap-2 text-[10.5px] leading-relaxed text-slate-500 sm:grid-cols-2">
            <div>
              <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-400">Accepted flattened events</div>
              <code className="font-mono text-[9.5px] text-slate-400">match-started · round-started · ability-used · player-killed · spike-planted · round-ended · player-frame</code>
            </div>
            <div>
              <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-400">Raw GRID envelopes</div>
              <code className="font-mono text-[9.5px] text-slate-400">game-started-round · player-used-ability · player-killed-player · player-completed-plantBomb · team-won-round</code>
              <div className="mt-1 text-slate-600">Best-effort: mapped onto an original StratusGrid template floorplan.</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TopCommandBar({ matches, selectedMatchId, onSelectMatch, health, connected, onUploaded }: Props) {
  const pathname = usePathname();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const selected = matches.find((m) => m.id === selectedMatchId) ?? matches[0];

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setDropdownOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const closeUpload = useCallback(() => setUploadOpen(false), []);

  return (
    <>
      <header className="relative z-40 flex h-16 shrink-0 items-center gap-3 border-b border-edge bg-[#080E1A]/85 px-4 backdrop-blur-xl">
        <Link href="/" className="shrink-0 transition-opacity hover:opacity-90" aria-label="StratusGrid scouting room">
          <Wordmark />
        </Link>

        <div className="mx-1 hidden h-8 w-px bg-edge sm:block" />

        {/* Match selector */}
        <div ref={dropdownRef} className="relative min-w-0">
          <button
            type="button"
            onClick={() => setDropdownOpen((v) => !v)}
            className={cn(
              "flex h-11 min-w-[248px] max-w-[340px] items-center gap-3 rounded-xl border bg-[#0B1424]/85 px-3 text-left transition-all hover:border-cyan/40",
              dropdownOpen ? "border-cyan/55 shadow-glow-cyan" : "border-edge-2",
            )}
            aria-haspopup="listbox"
            aria-expanded={dropdownOpen}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan/25 bg-cyan/10 font-mono text-[10px] font-bold text-cyan-soft">
              {selected?.map_name.slice(0, 2).toUpperCase() ?? "SG"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-[12.5px] font-semibold text-white">
                  {selected ? `${selected.map_name} · C9 vs ${selected.opponent_short}` : "Loading matches…"}
                </span>
                {selected && (
                  <span className={cn("chip !px-1.5 !py-0.5 !text-[8.5px]", selected.source === "simulated" ? "border-cyan/35 bg-cyan/10 text-cyan-soft" : "border-violet/40 bg-violet/10 text-violet-soft")}>
                    {selected.source === "simulated" ? "SANDBOX" : "UPLOAD"}
                  </span>
                )}
              </span>
              <span className="mt-0.5 block truncate font-mono text-[9px] uppercase tracking-wider text-slate-500">
                {selected ? `C9 ${selected.score_c9}–${selected.score_opp} ${selected.opponent_short} · ${selected.rounds}R · ${selected.tournament}` : "initializing telemetry"}
              </span>
            </span>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className={cn("shrink-0 text-slate-500 transition-transform", dropdownOpen && "rotate-180 text-cyan-soft")} aria-hidden="true">
              <path d="m2.5 4.5 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          {dropdownOpen && (
            <div className="glass absolute left-0 top-[52px] z-50 w-[390px] animate-fade-up overflow-hidden rounded-xl p-1.5" role="listbox">
              <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1">
                <span className="label-caps">Telemetry library</span>
                <span className="font-mono text-[9px] text-slate-600">{matches.length} loaded</span>
              </div>
              <div className="scroll-thin max-h-[330px] space-y-1 overflow-y-auto">
                {matches.map((m) => {
                  const active = m.id === selectedMatchId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onSelectMatch(m.id);
                        setDropdownOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-all",
                        active ? "border-cyan/45 bg-cyan/[0.08]" : "border-transparent hover:border-edge-2 hover:bg-white/[0.03]",
                      )}
                    >
                      <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-[9px] font-bold", active ? "border-cyan/40 bg-cyan/15 text-cyan-soft" : "border-edge-2 bg-[#0A1220] text-slate-500")}>
                        {m.map_name.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-[12px] font-semibold text-white">{m.map_name}</span>
                          <span className="font-mono text-[10px] text-slate-400">C9 {m.score_c9}–{m.score_opp} {m.opponent_short}</span>
                          <span className={cn("chip !px-1.5 !py-0 !text-[8px]", m.source === "simulated" ? "border-cyan/30 bg-cyan/10 text-cyan-soft" : "border-violet/40 bg-violet/10 text-violet-soft")}>
                            {m.source === "simulated" ? "SCRIM" : "UPLOAD"}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] text-slate-500">
                          {m.tournament} · {m.date} · {m.event_count.toLocaleString()} events
                        </span>
                        {m.top_execute_name && (
                          <span className="mt-0.5 block truncate font-mono text-[9px] text-amber/70">
                            {m.top_execute_rounds}× {m.top_execute_name}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2">
          {/* Telemetry status */}
          <div
            className={cn(
              "hidden h-9 items-center gap-2 rounded-lg border px-2.5 lg:flex",
              connected ? "border-emerald/30 bg-emerald/[0.06]" : "border-amber/35 bg-amber/[0.07]",
            )}
            title={connected ? `DuckDB ${health?.duckdb_version ?? ""} · ${health?.matches_loaded ?? 0} matches · ${health?.total_events?.toLocaleString() ?? 0} events` : "Embedded offline snapshot — start the analytics engine for live ingestion and synthesis"}
          >
            <span className={cn("relative flex h-2 w-2", connected ? "text-emerald" : "text-amber")}>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-50" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
            </span>
            <span className="leading-none">
              <span className={cn("block font-mono text-[9px] font-semibold uppercase tracking-[0.13em]", connected ? "text-emerald-soft" : "text-amber-soft")}>
                {connected ? "Telemetry live" : "Offline snapshot"}
              </span>
              <span className="mt-0.5 block font-mono text-[8.5px] text-slate-500">
                {connected ? `${health?.matches_loaded ?? matches.length} matches · ${((health?.total_events ?? 0) / 1000).toFixed(1)}k events` : "embedded dataset · full UI"}
              </span>
            </span>
          </div>

          <button type="button" onClick={() => setUploadOpen(true)} className="btn-primary h-9 whitespace-nowrap">
            <UploadIcon size={13} />
            <span className="hidden sm:inline">Upload GRID JSONL</span>
            <span className="sm:hidden">Upload</span>
          </button>

          <Link href="/" className="btn-ghost h-9 whitespace-nowrap !text-cyan-soft/90">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3" />
              <rect x="9" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3" />
              <rect x="2" y="9" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3" />
              <rect x="9" y="9" width="5" height="5" rx="1" fill="currentColor" />
            </svg>
            <span className="hidden lg:inline">Scouting Room</span>
          </Link>

          <Link href="/dossier" className={cn("btn-ghost h-9 whitespace-nowrap", pathname === "/dossier" && "bg-white/[0.06] text-cyan-soft")}>
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 2.2h5.2L12.5 5.5v8.3H4V2.2Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M9 2.4v3.2h3.2M6 8h4.5M6 10.4h4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            <span className="hidden md:inline">Coach Dossier</span>
          </Link>

          <Link href="/ai-workflow" className={cn("btn-ghost h-9 whitespace-nowrap", pathname === "/ai-workflow" && "bg-white/[0.06] text-cyan-soft")}>
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 1.6 9.5 6l4.4 1.5L9.5 9 8 13.4 6.5 9 2.1 7.5 6.5 6 8 1.6Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              <path d="M12.8 10.6 13.4 12l1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z" fill="currentColor" />
            </svg>
            <span className="hidden md:inline">AI Workflow</span>
          </Link>
        </div>
      </header>

      <UploadModal open={uploadOpen} onClose={closeUpload} onUploaded={onUploaded} connected={connected} />
    </>
  );
}
