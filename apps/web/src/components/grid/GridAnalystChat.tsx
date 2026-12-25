"use client";

import { useEffect, useRef, useState } from "react";
import { queryGridAnalyst } from "@/lib/api";
import { GRID_OVERVIEW, gridOfflineAnswer, mapLabel } from "@/lib/gridReal";
import type { GridAnalystResponse, GridCitation } from "@/lib/gridTypes";
import { MarkdownBrief } from "@/components/analyst/MarkdownBrief";
import { cn } from "@/lib/analytics";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: GridCitation[];
  followUps?: string[];
  engine?: "llm" | "heuristic";
  intent?: string;
  evidenceCount?: number;
  latencyMs?: number;
  pending?: boolean;
  note?: string;
}

export function GridAnalystChat({ team, mapId, connected }: { team: string; mapId: string | null; connected: boolean }) {
  const mapTxt = mapId ? mapLabel(mapId) : "all maps";
  const isSelf = team.startsWith("Cloud9");
  const suggestions = isSelf
    ? [
        "What is Cloud9's most repeated utility setup?",
        "Where does Cloud9's sniper hold and when?",
        "What are Cloud9's predictable patterns?",
        `How do we fix our predictable setups on ${mapTxt}?`,
      ]
    : [
        `What is ${team}'s most repeated utility setup?`,
        `Where does ${team}'s sniper hold and when?`,
        `How should Cloud9 counter ${team} on ${mapTxt}?`,
        "What are Cloud9's predictable patterns?",
      ];
  const intro = (): Message => ({
    id: "intro",
    role: "assistant",
    content: `**Official GRID data analyst online.** I'm grounded in **${GRID_OVERVIEW.coverage.series} series**, **${GRID_OVERVIEW.coverage.rounds.toLocaleString()} rounds** and **${GRID_OVERVIEW.coverage.maps} maps** from the official hackathon starter, plus a dedicated **${GRID_OVERVIEW.cloud9Coverage.series}-series Cloud9 self-scout slice**. Every answer cites the team, map, sample size and 95% confidence interval.`,
    engine: "heuristic",
    intent: "intro",
    evidenceCount: GRID_OVERVIEW.coverage.rounds,
    latencyMs: 0,
  });
  const [messages, setMessages] = useState<Message[]>([intro()]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);

  useEffect(() => {
    setMessages([intro()]);
    setInput("");
    setPending(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team, mapId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const send = async (raw?: string) => {
    const q = (raw ?? input).trim();
    if (!q || pending) return;
    idRef.current += 1;
    const uid = `gu-${idRef.current}`;
    const aid = `ga-${idRef.current}`;
    setInput("");
    setPending(true);
    setMessages((prev) => [...prev, { id: uid, role: "user", content: q }, { id: aid, role: "assistant", content: "", pending: true }]);
    let res: GridAnalystResponse;
    let note: string | undefined;
    const lower = q.toLowerCase();
    const wantsSelf = (lower.includes("cloud9") || lower.includes("our ")) && !lower.includes("counter") && !lower.includes("against") && !lower.includes("stop");
    const effectiveTeam = wantsSelf ? "Cloud9" : team;
    try {
      if (!connected) throw new Error("offline");
      res = await queryGridAnalyst(q, effectiveTeam, mapId);
    } catch {
      res = gridOfflineAnswer(q, effectiveTeam, mapId);
      note = connected ? "Engine request failed — showing the deterministic embedded snapshot." : "Offline snapshot — start the analytics engine for live grounded answers.";
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === aid
          ? { ...m, content: res.answer, citations: res.citations, followUps: res.follow_ups, engine: res.engine, intent: res.intent, evidenceCount: res.evidence_count, latencyMs: res.latency_ms, pending: false, note }
          : m,
      ),
    );
    setPending(false);
  };

  const lastId = [...messages].reverse().find((m) => m.role === "assistant" && !m.pending)?.id;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scrollRef} className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end animate-fade-up">
              <div className="max-w-[90%] rounded-2xl rounded-br-md border border-cyan/35 bg-cyan/10 px-3 py-2 text-[12px] font-medium text-cyan-50">{m.content}</div>
            </div>
          ) : (
            <div key={m.id} className="animate-fade-up">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-md border border-cyan/30 bg-cyan/10">
                  <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.5 9.6 6l4.6 1.6L9.6 9.4 8 14l-1.6-4.6L1.8 7.6 6.4 6 8 1.5Z" fill="#38C8FF" /></svg>
                </span>
                <span className="label-caps !text-slate-400">GRID Analyst</span>
                {!m.pending && m.engine && (
                  <span className={cn("chip !px-1.5 !py-0.5 !text-[8px]", m.engine === "llm" ? "border-violet/40 bg-violet/10 text-violet-soft" : "border-emerald/30 bg-emerald/10 text-emerald-soft")}>
                    {m.engine === "llm" ? "LLM · GROUNDED" : "EVIDENCE · GROUNDED"}
                  </span>
                )}
                {!m.pending && typeof m.evidenceCount === "number" && m.evidenceCount > 0 && (
                  <span className="ml-auto font-mono text-[8.5px] text-slate-600">{m.evidenceCount.toLocaleString()} ev{m.latencyMs ? ` · ${Math.round(m.latencyMs)}ms` : ""}</span>
                )}
              </div>
              <div className="rounded-2xl rounded-tl-md border border-edge bg-[#0A1220]/85 px-3.5 py-3">
                {m.pending ? (
                  <div className="flex items-center gap-2 py-1">
                    <span className="h-1.5 w-1.5 animate-bounce-dot rounded-full bg-cyan" />
                    <span className="h-1.5 w-1.5 animate-bounce-dot rounded-full bg-cyan animation-delay-150" />
                    <span className="h-1.5 w-1.5 animate-bounce-dot rounded-full bg-cyan animation-delay-300" />
                    <span className="ml-1 font-mono text-[9.5px] text-slate-500">retrieving GRID aggregates → grounding answer…</span>
                  </div>
                ) : (
                  <>
                    <MarkdownBrief text={m.content} dense />
                    {m.citations && m.citations.length > 0 && (
                      <div className="mt-3 border-t border-edge/70 pt-2.5">
                        <div className="mb-1.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-600">Evidence citations</div>
                        <div className="space-y-1.5">
                          {m.citations.map((c, i) => (
                            <div key={i} className="rounded-lg border border-cyan/20 bg-cyan/[0.04] px-2.5 py-1.5" title={c.detail}>
                              <div className="font-mono text-[9px] font-semibold text-cyan-soft">{c.label}</div>
                              <div className="mt-0.5 text-[10px] leading-snug text-slate-400">{c.detail}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {m.note && <div className="mt-2 font-mono text-[9px] leading-relaxed text-amber/80">{m.note}</div>}
                    {m.id === lastId && m.followUps && m.followUps.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {m.followUps.map((f) => (
                          <button key={f} type="button" onClick={() => void send(f)} disabled={pending} className="rounded-full border border-edge-2 bg-white/[0.02] px-2.5 py-1 text-left text-[10px] text-slate-400 transition-colors hover:border-cyan/40 hover:text-cyan-soft disabled:opacity-40">
                            {f}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          ),
        )}
      </div>
      <div className="shrink-0 border-t border-edge bg-[#080F1B]/80 p-3">
        {messages.length <= 1 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => void send(s)} className="rounded-full border border-edge-2 bg-[#0B1526] px-2.5 py-1 text-left text-[10px] text-slate-400 transition-colors hover:border-cyan/45 hover:text-cyan-soft">
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2 rounded-xl border border-edge-2 bg-[#070D18] p-1.5 focus-within:border-cyan/50">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            placeholder={`Ask about ${team}, ${mapTxt}, snipers, utility…`}
            className="scroll-thin max-h-24 min-h-[34px] flex-1 resize-none bg-transparent px-2 py-2 text-[12px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
          />
          <button type="button" onClick={() => void send()} disabled={pending || !input.trim()} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan/50 bg-gradient-to-b from-cyan/35 to-cyan/15 text-white transition-all hover:shadow-glow-cyan disabled:cursor-not-allowed disabled:opacity-35" aria-label="Send question">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 8h10M8.5 4l4 4-4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between px-0.5 font-mono text-[8px] uppercase tracking-[0.1em] text-slate-600">
          <span>Official GRID aggregates · sample sizes &amp; 95% CI</span>
          <span>{GRID_OVERVIEW.coverage.series} series · {GRID_OVERVIEW.coverage.rounds.toLocaleString()} rounds</span>
        </div>
      </div>
    </div>
  );
}
