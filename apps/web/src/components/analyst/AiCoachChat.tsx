"use client";

import { useEffect, useRef, useState } from "react";
import { queryAnalyst } from "@/lib/api";
import {
  cn,
  endReasonLabel,
  focusOf,
  groupSequences,
  opponentOf,
  roundTypeLabel,
  teamName,
  teamShort,
} from "@/lib/analytics";
import { FALLBACK_ANALYST } from "@/lib/fallbackData";
import type { AnalystResponse, Citation, MatchPayload } from "@/lib/types";
import { MarkdownBrief } from "./MarkdownBrief";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  followUps?: string[];
  engine?: "llm" | "heuristic";
  intent?: string;
  evidenceCount?: number;
  latencyMs?: number;
  pending?: boolean;
  note?: string;
}

const SUGGESTIONS = [
  "Give me the full match brief",
  "What are their execute tendencies?",
  "Who wins the opening duels and where is the sniper?",
  "How do their defenders rotate?",
  "Build a counter-strat for their main execute",
];

function offlineAnswer(payload: MatchPayload, question: string): AnalystResponse {
  const exact = FALLBACK_ANALYST[payload.match.id]?.[question];
  if (exact) return { ...exact, engine: "heuristic" };
  const s = payload.summary;
  const focus = focusOf(payload);
  const opp = opponentOf(payload);
  const topPatterns = groupSequences(payload.sequences, "attack");
  const oppPatterns = topPatterns.filter((p) => payload.sequences.some((x) => x.name === p.name && x.team_id === opp.id));
  const topPattern = oppPatterns[0];
  const topRot = payload.rotation.profiles
    .filter((p) => p.team_id === opp.id && p.over_rotation_count > 0)
    .sort((a, b) => b.over_rotation_rate - a.over_rotation_rate)[0];
  const lines = [
    `**Offline snapshot brief — ${focus.name} ${s.c9_score}–${s.opp_score} ${opp.name} on ${payload.map.name}**`,
    `- ${focus.name} attacked at **${Math.round(s.c9_attack_win_rate * 100)}%** and defended at **${Math.round(s.c9_defense_win_rate * 100)}%**; plant rate **${Math.round(s.plant_rate * 100)}%**, first duels **${s.c9_first_duel_wins}–${s.first_duels - s.c9_first_duel_wins}**.`,
  ];
  if (topPattern) {
    lines.push(`- Signature ${opp.name} execute: **${topPattern.name}** — ${topPattern.times}x, average utility window opens at **${Math.round(topPattern.avgStart)}s**.`);
  }
  if (topRot) {
    lines.push(`- Rotation leak: **${topRot.player_name}** is flagged **${topRot.over_rotation_count}×** at **${Math.round(topRot.avg_speed_px_s)} px/s** (threshold ${payload.rotation.threshold_px_s} px/s).`);
  }
  lines.push("**Coaching action:** start the analytics engine for full grounded answers; this snapshot still cites the key rounds from the loaded telemetry.");
  const cites: Citation[] = [];
  if (topPattern) {
    for (const r of topPattern.rounds.slice(0, 2)) {
      cites.push({ round: r, label: `Round ${r}`, detail: `${topPattern.name} — ${topPattern.times}× pattern`, t: topPattern.avgStart, kind: "sequence" });
    }
  }
  cites.push({ round: payload.rounds[0].round, label: `Round ${payload.rounds[0].round}`, detail: `Opening round: ${endReasonLabel(payload.rounds[0].end_reason)}`, t: payload.rounds[0].round_end_time, kind: "round" });
  cites.push({ round: payload.rounds[payload.rounds.length - 1].round, label: `Round ${payload.rounds[payload.rounds.length - 1].round}`, detail: `Final round: ${focus.name} ${payload.rounds[payload.rounds.length - 1].c9_won ? "win" : "loss"} (${roundTypeLabel(payload.rounds[payload.rounds.length - 1].round_type)})`, t: payload.rounds[payload.rounds.length - 1].round_end_time, kind: "round" });
  return {
    match_id: payload.match.id,
    question,
    answer: lines.join("\n"),
    citations: cites,
    follow_ups: SUGGESTIONS.slice(0, 3),
    engine: "heuristic",
    intent: "offline_snapshot",
    grounded: true,
    evidence_count: s.total_kills + s.total_utility_casts,
    latency_ms: 1.2,
  };
}

export function AiCoachChat({
  payload,
  connected,
  onJump,
}: {
  payload: MatchPayload;
  connected: boolean;
  onJump: (round: number, t?: number | null) => void;
}) {
  const focus = focusOf(payload);
  const opp = opponentOf(payload);
  const intro: ChatMessage = {
    id: "intro",
    role: "assistant",
    content: `**Grounded telemetry analyst online.** I've indexed ${payload.rounds.length} rounds, ${payload.sequences.length} utility sequences and ${payload.kills.length} kills from ${focus.short} vs ${opp.short} on ${payload.map.name}. Every answer is retrieved from DuckDB first and cites the exact rounds.`,
    engine: "heuristic",
    intent: "intro",
    evidenceCount: payload.rounds.length + payload.sequences.length + payload.kills.length,
    latencyMs: 0,
  };
  const [messages, setMessages] = useState<ChatMessage[]>([intro]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);

  useEffect(() => {
    setMessages([intro]);
    setInput("");
    setPending(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload.match.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const send = async (raw?: string) => {
    const q = (raw ?? input).trim();
    if (!q || pending) return;
    idRef.current += 1;
    const uid = `u-${idRef.current}`;
    const aid = `a-${idRef.current}`;
    setInput("");
    setPending(true);
    setMessages((prev) => [
      ...prev,
      { id: uid, role: "user", content: q },
      { id: aid, role: "assistant", content: "", pending: true },
    ]);
    let res: AnalystResponse;
    let note: string | undefined;
    try {
      if (!connected) throw new Error("offline");
      res = await queryAnalyst(payload.match.id, q);
    } catch {
      res = offlineAnswer(payload, q);
      note = connected ? "Engine request failed — showing the grounded offline snapshot." : "Offline snapshot — start the analytics engine for live LLM/heuristic synthesis.";
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === aid
          ? {
              ...m,
              content: res.answer,
              citations: res.citations,
              followUps: res.follow_ups,
              engine: res.engine,
              intent: res.intent,
              evidenceCount: res.evidence_count,
              latencyMs: res.latency_ms,
              pending: false,
              note,
            }
          : m,
      ),
    );
    setPending(false);
  };

  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant" && !m.pending)?.id;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scrollRef} className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end animate-fade-up">
              <div className="max-w-[88%] rounded-2xl rounded-br-md border border-cyan/35 bg-cyan/10 px-3 py-2 text-[12.5px] font-medium text-cyan-50">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={m.id} className="animate-fade-up">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-md border border-cyan/30 bg-cyan/10">
                  <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M8 1.5 9.6 6l4.6 1.6L9.6 9.4 8 14l-1.6-4.6L1.8 7.6 6.4 6 8 1.5Z" fill="#38C8FF" />
                  </svg>
                </span>
                <span className="label-caps !text-slate-400">Stratus Analyst</span>
                {!m.pending && m.engine && (
                  <span
                    className={cn(
                      "chip !px-1.5 !py-0.5 !text-[8.5px]",
                      m.engine === "llm" ? "border-violet/40 bg-violet/10 text-violet-soft" : "border-emerald/30 bg-emerald/10 text-emerald-soft",
                    )}
                    title={m.engine === "llm" ? "LLM synthesis grounded on DuckDB evidence" : "Deterministic evidence-grounded synthesis"}
                  >
                    {m.engine === "llm" ? "LLM · GROUNDED" : "EVIDENCE · GROUNDED"}
                  </span>
                )}
                {!m.pending && typeof m.evidenceCount === "number" && m.evidenceCount > 0 && (
                  <span className="ml-auto font-mono text-[9px] text-slate-600">
                    {m.evidenceCount} ev{m.latencyMs ? ` · ${Math.round(m.latencyMs)}ms` : ""}
                  </span>
                )}
              </div>
              <div className="rounded-2xl rounded-tl-md border border-edge bg-[#0A1220]/85 px-3.5 py-3">
                {m.pending ? (
                  <div className="flex items-center gap-2 py-1">
                    <span className="h-1.5 w-1.5 animate-bounce-dot rounded-full bg-cyan" />
                    <span className="h-1.5 w-1.5 animate-bounce-dot rounded-full bg-cyan animation-delay-150" />
                    <span className="h-1.5 w-1.5 animate-bounce-dot rounded-full bg-cyan animation-delay-300" />
                    <span className="ml-1 font-mono text-[10px] text-slate-500">querying DuckDB evidence…</span>
                  </div>
                ) : (
                  <>
                    <MarkdownBrief text={m.content} dense />
                    {m.citations && m.citations.length > 0 && (
                      <div className="mt-3 border-t border-edge/70 pt-2.5">
                        <div className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-600">Cited rounds — click to jump</div>
                        <div className="flex flex-wrap gap-1.5">
                          {m.citations.map((c, i) => (
                            <button
                              key={`${c.round}-${i}`}
                              type="button"
                              onClick={() => onJump(c.round, c.t)}
                              title={`${c.detail}${c.t != null ? ` · ${c.t.toFixed(1)}s` : ""}`}
                              className="group inline-flex items-center gap-1.5 rounded-md border border-cyan/30 bg-cyan/[0.07] px-2 py-1 font-mono text-[10px] font-medium text-cyan-soft transition-colors hover:border-cyan/70 hover:bg-cyan/15"
                            >
                              <span className="text-cyan/80">[{c.label}]</span>
                              {c.t != null && <span className="text-slate-500 group-hover:text-slate-300">{c.t.toFixed(0)}s</span>}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {m.note && <div className="mt-2 font-mono text-[9.5px] leading-relaxed text-amber/80">{m.note}</div>}
                    {m.id === lastAssistantId && m.followUps && m.followUps.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {m.followUps.map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => void send(f)}
                            disabled={pending}
                            className="rounded-full border border-edge-2 bg-white/[0.02] px-2.5 py-1 text-left text-[10.5px] text-slate-400 transition-colors hover:border-cyan/40 hover:text-cyan-soft disabled:opacity-40"
                          >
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
            {SUGGESTIONS.slice(0, 4).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void send(s)}
                className="rounded-full border border-edge-2 bg-[#0B1526] px-2.5 py-1 text-[10.5px] text-slate-400 transition-colors hover:border-cyan/45 hover:text-cyan-soft"
              >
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
            placeholder="Ask about executes, sniper angles, rotations…"
            className="scroll-thin max-h-24 min-h-[34px] flex-1 resize-none bg-transparent px-2 py-2 text-[12.5px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void send()}
            disabled={pending || !input.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan/50 bg-gradient-to-b from-cyan/35 to-cyan/15 text-white transition-all hover:shadow-glow-cyan disabled:cursor-not-allowed disabled:opacity-35"
            aria-label="Send question"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.5 8h10M8.5 4l4 4-4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between px-0.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-slate-600">
          <span>DuckDB evidence first · round-cited</span>
          <span>{teamShort(payload, payload.match.focus_team_id)} vs {teamShort(payload, payload.match.opponent_team_id)} · {teamName(payload, payload.match.opponent_team_id)}</span>
        </div>
      </div>
    </div>
  );
}
