"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StratusMark, Wordmark } from "@/components/StratusMark";
import { MarkdownBrief } from "@/components/analyst/MarkdownBrief";
import { queryAnalyst } from "@/lib/api";
import { cn, fmtClock } from "@/lib/analytics";
import { FALLBACK_ANALYST, FALLBACK_MATCHES, FALLBACK_MATCH_LIST } from "@/lib/fallbackData";
import type { AnalystResponse } from "@/lib/types";

/* -------------------------------------------------------------------------- */
/* Static workflow content                                                    */
/* -------------------------------------------------------------------------- */

type StageKind = "deterministic" | "ai" | "human";

interface Stage {
  id: string;
  num: string;
  title: string;
  short: string;
  kind: StageKind;
  actor: string;
  summary: string;
  detail: string;
  artifacts: string[];
  output: string;
  guardrail: string;
}

const STAGES: Stage[] = [
  {
    id: "ingest",
    num: "01",
    title: "Ingest",
    short: "GRID JSONL + seeded pro scrims",
    kind: "deterministic",
    actor: "Deterministic pipeline",
    summary: "Raw telemetry enters through one contract.",
    detail:
      "Three seeded 24-round pro scrims are generated deterministically alongside a GRID-style flattened JSONL sample. Uploaded files (our schema or raw GRID envelopes) enter the exact same parser, affine-normaliser and validator, so judges never need API keys or external data.",
    artifacts: ["services/engine/app/generator.py", "services/engine/app/ingest.py", "data/samples/c9_scrim_citadel_grid.jsonl"],
    output: "~24,600 raw events per match → [0,1000]×[0,1000] plane + Ground / Elevated-Heaven / Lower-Underpass tags.",
    guardrail: "No hand-typed mock JSON in the UI — every displayed number is computed from ingested events.",
  },
  {
    id: "warehouse",
    num: "02",
    title: "Warehouse",
    short: "DuckDB tactical views",
    kind: "deterministic",
    actor: "Deterministic SQL",
    summary: "DuckDB is the analytical source of truth.",
    detail:
      "Rounds, utility casts, kills, plants, sequences, trajectories and rotation profiles are registered as in-memory DuckDB tables. DataGrip-compatible SQL views aggregate economy, first duels, sniper kills, site pressure, player impact and rotation discipline before any model or UI touches the data.",
    artifacts: ["services/engine/sql/tactical_views.sql", "services/engine/app/analytics.py"],
    output: "13 reusable SQL views, queried live by the summary builder, the analyst and the /api endpoints.",
    guardrail: "The AI never queries raw guesses; it reads the same governed views the inspector uses.",
  },
  {
    id: "spatial",
    num: "03",
    title: "Spatial",
    short: "Clusters · sightlines · rotation velocity",
    kind: "deterministic",
    actor: "Deterministic geometry",
    summary: "Coaching concepts become explicit math.",
    detail:
      "Utility casts within 4.0s and 220px chain into named Execute Sequences. First-duel and sniper kills become killer→victim sightline vectors with 180px / 3.5s trade-spacing checks. Defender displacement speed is measured in the 6s after the first opposite-site utility or contact, with a 55 px/s over-rotation gate.",
    artifacts: ["services/engine/app/analytics.py", "services/engine/app/maps.py", "services/engine/tests/test_analytics.py"],
    output: "31–39 sequences, 36–46 sightlines and 21–24 flagged rotations per match, all tied to exact round timestamps.",
    guardrail: "Thresholds are explicit constants covered by tests — not tuned by an LLM.",
  },
  {
    id: "whatif",
    num: "04",
    title: "What-If",
    short: "Counter-strat evaluator",
    kind: "deterministic",
    actor: "Deterministic + interactive",
    summary: "Test a counter-strat before the match.",
    detail:
      "Coaches click the original vector floorplan to drop defensive smokes or counter-flashes. The evaluator computes circle–polyline coverage over historical execute paths, circle–segment denial over sniper sightlines, and round-level disruption, returning a 0–100 score, letter grade, per-utility attribution and coaching readout. The browser previews instantly; the engine confirms the score via POST /api/counter-strat.",
    artifacts: ["services/engine/app/analytics.py", "apps/web/src/components/canvas/CounterStratLayer.tsx", "apps/web/src/lib/counterStrat.ts"],
    output: "48% execute disruption · 34% sightline denial · 18% round coverage → one weighted disruption score.",
    guardrail: "Every recommendation is derived from intersected sequences and sightlines; no black-box guesswork.",
  },
  {
    id: "retrieve",
    num: "05",
    title: "Retrieve",
    short: "Intent → evidence pack",
    kind: "ai",
    actor: "AI-assisted routing · evidence-first",
    summary: "Understand the question, then fetch proof.",
    detail:
      "The grounded analyst classifies the coach's question into one of nine tactical intents, runs the matching DuckDB views (with optional round filters), and assembles an evidence pack: exact rows, computed aggregates, candidate rounds and a deterministic draft. Only then is synthesis considered.",
    artifacts: ["services/engine/app/ai_analyst.py"],
    output: "Evidence pack with metrics, candidate rounds and pre-computed citations for every intent.",
    guardrail: "Retrieval happens before generation. If the evidence is empty, the answer says so.",
  },
  {
    id: "synthesize",
    num: "06",
    title: "Synthesize",
    short: "Grounded brief + round citations",
    kind: "ai",
    actor: "LLM optional · deterministic fallback",
    summary: "A coach-friendly brief that cites its rounds.",
    detail:
      "If OPENAI_API_KEY is present, the LLM receives only the evidence JSON and is instructed to cite [Round N] using rounds from that evidence. Without a key — or if the call fails — a deterministic synthesis engine produces the same structured brief instantly. Every response carries citation chips, evidence count, latency and an engine badge.",
    artifacts: ["services/engine/app/ai_analyst.py", "apps/web/src/components/analyst/AiCoachChat.tsx", "apps/web/src/components/analyst/MarkdownBrief.tsx"],
    output: "Headline + 3–5 evidence bullets + coaching action + clickable round citations + follow-up prompts.",
    guardrail: "LLM is a rewriter, never the source of record. Zero API keys required for the full experience.",
  },
  {
    id: "decide",
    num: "07",
    title: "Decide",
    short: "Human in the loop",
    kind: "human",
    actor: "Coach · final judgment",
    summary: "The coach tests, prints and calls the play.",
    detail:
      "The analyst is an accelerant, not an oracle. The coach jumps to cited rounds, scrubs the 60 FPS timeline, checks the utility choreography, tests alternate placements and prints the pre-match dossier. Final tactical calls, vetoes and player instructions stay with the coaching staff.",
    artifacts: ["apps/web/src/app/dossier/page.tsx", "apps/web/src/app/page.tsx"],
    output: "Printable Coach Dossier + What-If setups + round-linked evidence the staff can defend in review.",
    guardrail: "Citations are clickable links back to the exact round and timestamp — every claim is auditable.",
  },
];

const STAGE_TONE: Record<StageKind, { dot: string; text: string; border: string; bg: string; label: string }> = {
  deterministic: {
    dot: "bg-emerald",
    text: "text-emerald-soft",
    border: "border-emerald/35",
    bg: "bg-emerald/[0.07]",
    label: "Deterministic guardrail",
  },
  ai: {
    dot: "bg-violet",
    text: "text-violet-soft",
    border: "border-violet/40",
    bg: "bg-violet/[0.08]",
    label: "AI-assisted",
  },
  human: {
    dot: "bg-amber",
    text: "text-amber-soft",
    border: "border-amber/40",
    bg: "bg-amber/[0.08]",
    label: "Human in the loop",
  },
};

const PRESET_QUESTIONS = [
  "Give me the full match brief",
  "What are their execute tendencies?",
  "Who wins the opening duels and where is the sniper?",
  "How do their defenders rotate?",
  "Build a counter-strat for their main execute",
  "How is our economy?",
];

const INTENT_VIEWS: Record<string, string[]> = {
  overview: ["v_round_economy", "v_first_duels", "v_execute_sequences", "v_rotation_profiles"],
  utility: ["v_execute_sequences", "v_site_pressure"],
  sightline: ["v_first_duels", "v_first_duel_summary", "v_sniper_kills"],
  rotation: ["v_rotation_profiles", "v_rotation_events"],
  counter: ["v_execute_sequences", "v_sniper_kills", "v_round_economy"],
  economy: ["v_round_economy", "v_buy_tier_performance"],
  plant: ["v_round_economy", "v_round_site_executes"],
  player: ["v_player_impact", "v_first_duels"],
  site: ["v_site_pressure", "v_execute_sequences"],
  offline_snapshot: ["embedded fallback snapshot"],
  intro: ["—"],
};

const TOOLS = [
  {
    name: "WebStorm",
    kind: "Frontend IDE",
    color: "#00AEEF",
    icon: "WS",
    did: "Next.js 15 App Router, React 19 + React-Konva, Tailwind design system, TypeScript strict checks and browser-driven UI verification.",
    evidence: [".idea/runConfigurations/Web_Frontend__WebStorm_.xml", "apps/web/src/components/canvas/TacticalMapCanvas.tsx"],
    proof: "One-click run configuration · npm run build passes",
  },
  {
    name: "PyCharm",
    kind: "Analytics IDE",
    color: "#34D399",
    icon: "PC",
    did: "FastAPI service, DuckDB warehouse, deterministic telemetry generator, spatial analytics, grounded analyst and pytest suite.",
    evidence: [".idea/runConfigurations/Analytics_Engine__PyCharm_.xml", "services/engine/app/main.py", "services/engine/tests/test_analytics.py"],
    proof: "One-click run configuration · 54 pytest checks",
  },
  {
    name: "DataGrip",
    kind: "SQL / DuckDB",
    color: "#F59E0B",
    icon: "DG",
    did: "Tactical view layer: round economy, buy-tier performance, first duels, sniper kills, execute sequences, site pressure, player impact and rotation profiles.",
    evidence: [".idea/sqldialects.xml", "services/engine/sql/tactical_views.sql"],
    proof: "DuckDB dialect mapped · 13 views exercised at runtime",
  },
  {
    name: "Junie",
    kind: "AI coding agent",
    color: "#A78BFA",
    icon: "JU",
    did: "Project guidelines keep generated code compliant: original IP only, coordinate contracts, deterministic analytics, zero placeholder stubs and test gates.",
    evidence: [".junie/guidelines.md"],
    proof: "Repo-level rules applied across backend, frontend and docs",
  },
];

const PROMPT_CARDS = [
  {
    tag: "Spatial engine",
    prompt: "“Build a 60 FPS React-Konva spatial engine with zoom, pan, five toggleable layers and a scrubbable round timeline.”",
    built: ["TacticalMapCanvas.tsx", "MapVectorLayer.tsx", "HeatmapLayer.tsx", "SightlineLayer.tsx", "UtilityComboLayer.tsx", "CounterStratLayer.tsx", "PlayerLayer.tsx"],
    verified: "TypeScript strict pass, production build, headless browser playback and layer toggle checks; player tokens interpolate at 60 FPS via requestAnimationFrame.",
  },
  {
    tag: "Rotation analytics",
    prompt: "“Measure defender displacement speed in the 6s after first attacker utility/contact on the opposite site and flag early over-rotators.”",
    built: ["analytics.py · compute_rotation()", "sql/tactical_views.sql · v_rotation_events", "tests/test_analytics.py"],
    verified: "pytest asserts flagged events exceed 55 px/s, anchors are on the opposite site, and disciplined anchors stay under 10 px/s.",
  },
  {
    tag: "Grounded analyst",
    prompt: "“Every answer must be backed by DuckDB aggregations with cited rounds; use an LLM only if a key exists, otherwise fall back deterministically.”",
    built: ["ai_analyst.py · GroundedAnalyst", "tests/test_analytics.py · 9 intent cases", "AiCoachChat.tsx"],
    verified: "Tests run with no OPENAI_API_KEY, assert citations resolve to real rounds and evidence_count > 0; LLM path only rewrites the evidence pack.",
  },
];

const HUMAN_OWNED = [
  "Product thesis: scouting decisions need auditable spatial evidence, not a chatbot bolted onto a dashboard.",
  "Tactical definitions and thresholds: 4.0s / 220px utility clusters, 180px / 3.5s trade spacing, 6s / 55 px/s over-rotation gate, 48/34/18 disruption weights.",
  "IP and data rules: original maps, agents, roles and weapon codenames; no third-party assets; no raw licensed feeds committed.",
  "Verification gates: reading the generated analytics, running pytest and the production build, clicking through every layer and checking screenshots.",
  "Final coaching judgment: which utility setup to keep, which site to pressure, and what goes in the pre-match dossier.",
];

const AI_ACCELERATED = [
  "Scaffolded the monorepo, FastAPI service, Next.js pages and 30+ React components from a single architecture brief.",
  "Drafted the deterministic 24-round generator, 13 DuckDB views, pytest suite and TypeScript types in parallel with the UI.",
  "Wrote the grounded analyst’s intent router, nine evidence builders, citation plumbing and offline snapshot exporter.",
  "Produced docs, JetBrains run configurations, Junie guidelines and Docker packaging — then iterated on browser screenshots.",
];

function StageIcon({ kind }: { kind: StageKind }) {
  if (kind === "ai")
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 1.6 9.5 6l4.4 1.5L9.5 9 8 13.4 6.5 9 2.1 7.5 6.5 6 8 1.6Z" fill="currentColor" />
      </svg>
    );
  if (kind === "human")
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="5.2" r="2.6" stroke="currentColor" strokeWidth="1.5" />
        <path d="M2.8 13.6c.5-2.6 2.6-4.1 5.2-4.1s4.7 1.5 5.2 4.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="m3.2 8.2 3.1 3.1 6.5-6.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function AiWorkflowPage() {
  const [activeStage, setActiveStage] = useState<string>("synthesize");
  const stage = STAGES.find((s) => s.id === activeStage) ?? STAGES[5];

  const [matchId, setMatchId] = useState("c9-vs-neb-citadel");
  const [question, setQuestion] = useState(PRESET_QUESTIONS[0]);
  const [customQuestion, setCustomQuestion] = useState("");
  const [answer, setAnswer] = useState<AnalystResponse | null>(() => FALLBACK_ANALYST["c9-vs-neb-citadel"]?.[PRESET_QUESTIONS[0]] ?? null);
  const [loading, setLoading] = useState(false);
  const [source, setSource] = useState<"live" | "snapshot">("snapshot");
  const [note, setNote] = useState<string | null>(null);
  const initRef = useRef(false);

  const matchOptions = useMemo(
    () =>
      FALLBACK_MATCH_LIST.map((m) => ({
        id: m.id,
        map: m.map_name,
        opponent: m.opponent_short,
        label: `${m.map_name} vs ${m.opponent_name}`,
      })),
    [],
  );

  const runQuery = useCallback(
    async (q: string, mid: string) => {
      const clean = q.trim();
      if (!clean) return;
      setLoading(true);
      setNote(null);
      setQuestion(clean);
      try {
        const res = await queryAnalyst(mid, clean);
        setAnswer(res);
        setSource("live");
      } catch {
        const exact = FALLBACK_ANALYST[mid]?.[clean];
        const overview = FALLBACK_ANALYST[mid]?.[PRESET_QUESTIONS[0]];
        if (exact) {
          setAnswer({ ...exact, engine: "heuristic" });
        } else if (overview) {
          setAnswer({
            ...overview,
            question: clean,
            answer: `**Offline snapshot — live engine unreachable**\nThe question \"${clean}\" needs the FastAPI engine for a custom evidence pack, so here is the indexed match brief instead.\n${overview.answer}`,
            engine: "heuristic",
          });
          setNote("The analytics engine is not reachable from this page, so the embedded snapshot answered with the match brief.");
        }
        setSource("snapshot");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;
    void runQuery(PRESET_QUESTIONS[0], "c9-vs-neb-citadel");
  }, [runQuery]);

  const views = answer ? INTENT_VIEWS[answer.intent] ?? ["v_round_economy", "v_first_duels"] : [];
  const activeMatch = FALLBACK_MATCHES[matchId];
  const selectedMatchMeta = FALLBACK_MATCH_LIST.find((m) => m.id === matchId);

  return (
    <div className="min-h-screen">
      {/* Top nav */}
      <header className="sticky top-0 z-40 flex h-16 items-center gap-4 border-b border-edge bg-[#080E1A]/88 px-4 backdrop-blur-xl lg:px-8">
        <Link href="/" className="transition-opacity hover:opacity-90">
          <Wordmark />
        </Link>
        <nav className="ml-auto flex items-center gap-1.5">
          <Link href="/" className="btn-ghost h-9">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
              <rect x="9" y="2" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
              <rect x="2" y="9" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
              <rect x="9" y="9" width="5" height="5" rx="1.2" fill="currentColor" />
            </svg>
            Scouting Room
          </Link>
          <Link href="/war-room" className="btn-ghost h-9">
            Sandbox
          </Link>
          <Link href="/dossier" className="btn-ghost h-9">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 2.2h5.2L12.5 5.5v8.3H4V2.2Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M9 2.4v3.2h3.2M6 8h4.5M6 10.4h4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            Coach Dossier
          </Link>
          <span className="ml-1 hidden items-center gap-1.5 rounded-lg border border-violet/40 bg-violet/10 px-2.5 py-1.5 font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-violet-soft sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-violet" /> Bonus track · AI workflow story
          </span>
        </nav>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-edge">
        <div className="pointer-events-none absolute inset-0 hud-grid opacity-30" />
        <div className="pointer-events-none absolute -left-40 top-0 h-[460px] w-[460px] rounded-full bg-cyan/15 blur-[120px]" />
        <div className="pointer-events-none absolute -right-32 top-24 h-[420px] w-[420px] rounded-full bg-violet/15 blur-[120px]" />
        <div className="relative mx-auto grid max-w-[1320px] gap-10 px-6 py-14 lg:grid-cols-[1.12fr_0.88fr] lg:px-10 lg:py-20">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-violet/40 bg-violet/[0.08] px-3 py-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-violet-soft">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-violet opacity-70" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-violet" />
              </span>
              Best AI-Powered Workflow Story
            </div>
            <h1 className="mt-5 max-w-[680px] text-balance text-[42px] font-black leading-[1.04] tracking-[-0.03em] text-white sm:text-[54px]">
              Evidence first. <span className="text-gradient-cyan">AI second.</span>
              <br />
              A coach&apos;s game plan in minutes, not matchdays.
            </h1>
            <p className="mt-5 max-w-[610px] text-pretty text-[14.5px] leading-relaxed text-slate-400">
              StratusGrid was built as an AI-native workflow — not an AI wrapper. Deterministic telemetry, DuckDB evidence and explicit spatial math do the reasoning groundwork; AI agents accelerate the build, and an optional LLM rewrites retrieved evidence into a round-cited brief. Turn off the API key and nothing breaks.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <Link href="/" className="btn-primary h-10 !px-4 !text-[12.5px]">
                Open the Scouting Room
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 8h10M8.5 4l4 4-4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </Link>
              <Link href="/war-room" className="btn h-10 !px-4 !text-[12.5px]">
                Open the Sandbox
              </Link>
              <Link href="/dossier" className="btn h-10 !px-4 !text-[12.5px]">
                Print a Coach Dossier
              </Link>
              <a href="#live-analyst" className="btn-ghost h-10 !px-3 !text-[12.5px]">
                Try the grounded analyst ↓
              </a>
            </div>
            <div className="mt-9 grid max-w-[640px] grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { v: "5", l: "JetBrains tools", s: "Air · WebStorm · PyCharm · DataGrip · Junie" },
                { v: "0", l: "API keys required", s: "deterministic fallback everywhere" },
                { v: "100%", l: "Answers cited", s: "round chips or aggregate evidence" },
                { v: "857", l: "Official GRID series", s: "42,607 rounds · plus sandbox" },
              ].map((x) => (
                <div key={x.l} className="glass-soft rounded-xl px-3 py-3">
                  <div className="mono text-[24px] font-semibold leading-none text-white">{x.v}</div>
                  <div className="mt-1.5 text-[10.5px] font-semibold text-slate-200">{x.l}</div>
                  <div className="mt-0.5 text-[9px] leading-snug text-slate-500">{x.s}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Hero evidence card */}
          <div className="relative flex items-center">
            <div className="glass relative w-full overflow-hidden rounded-2xl p-1.5">
              <div className="flex items-center justify-between border-b border-edge/70 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-md border border-cyan/30 bg-cyan/10">
                    <StratusMark size={13} glow={false} />
                  </span>
                  <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-400">Grounded answer · live trace</span>
                </div>
                <span className="chip !border-emerald/35 !bg-emerald/10 !px-1.5 !py-0.5 !text-[8px] !text-emerald-soft">Evidence-bound by design</span>
              </div>
              <div className="space-y-3 bg-[#070D18]/80 p-4">
                <div className="rounded-lg border border-edge-2/80 bg-[#0A1322]/80 px-3 py-2.5">
                  <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">Coach asks</div>
                  <div className="mt-1 text-[12.5px] font-medium text-slate-100">“Build a counter-strat for their main execute.”</div>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { k: "Intent", v: "counter" },
                    { k: "Views hit", v: "3 SQL views" },
                    { k: "Evidence", v: "24 rows" },
                  ].map((x) => (
                    <div key={x.k} className="rounded-lg border border-edge/80 bg-[#0A1220]/70 px-2.5 py-2">
                      <div className="font-mono text-[8px] uppercase tracking-[0.12em] text-slate-500">{x.k}</div>
                      <div className="mono mt-1 text-[11px] font-semibold text-cyan-soft">{x.v}</div>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg border border-edge-2/80 bg-[#0A1322]/80 px-3 py-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">Grounded brief</span>
                    <span className="chip !border-violet/40 !bg-violet/10 !px-1.5 !py-0 !text-[8px] !text-violet-soft">LLM or deterministic</span>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-slate-300">
                    <strong className="text-white">A-Main Recon → A-Heaven Smoke → A-Site Smoke → A-Main Flash → A-Site Flash</strong> is called on A-Site at an average <strong className="text-white">31s</strong> utility window. A smoke on the entry choke plus a counter-flash on the site projects a <strong className="text-amber-soft">live disruption score</strong> across the opponent&apos;s attack rounds.
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {["[Round 14]", "[Round 17]", "[Round 19]", "[Round 21]"].map((c) => (
                      <span key={c} className="rounded border border-cyan/30 bg-cyan/[0.07] px-1.5 py-0.5 font-mono text-[9px] text-cyan-soft">{c}</span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-emerald/25 bg-emerald/[0.05] px-3 py-2 font-mono text-[9px] uppercase tracking-[0.1em] text-emerald-soft">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald" /> Same answer with or without an LLM key
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Before / after workflow strip */}
      <section className="border-b border-edge bg-[#070C16]/70">
        <div className="mx-auto grid max-w-[1320px] gap-4 px-6 py-7 lg:grid-cols-2 lg:px-10">
          <div className="rounded-xl border border-edge/80 bg-[#0A111F]/60 px-4 py-3.5">
            <div className="flex items-center gap-2 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              <span className="flex h-4 w-4 items-center justify-center rounded border border-slate-600 text-[9px] text-slate-500">×</span>
              Traditional anti-strat loop
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-500">
              <span>Scrub VOD manually</span><span className="text-slate-700">→</span>
              <span>timestamp utility by hand</span><span className="text-slate-700">→</span>
              <span>guess a counter in a doc</span><span className="text-slate-700">→</span>
              <span>rebuild the sheet every map</span>
            </div>
          </div>
          <div className="rounded-xl border border-cyan/30 bg-cyan/[0.05] px-4 py-3.5">
            <div className="flex items-center gap-2 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-cyan-soft">
              <span className="flex h-4 w-4 items-center justify-center rounded border border-cyan/50 text-[9px]">✓</span>
              StratusGrid evidence loop
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-300">
              <span>Ingest JSONL</span><span className="text-cyan/60">→</span>
              <span>DuckDB evidence</span><span className="text-cyan/60">→</span>
              <span>round-cited brief</span><span className="text-cyan/60">→</span>
              <span>live What-If placement</span><span className="text-cyan/60">→</span>
              <span>printable dossier</span>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive pipeline */}
      <section className="mx-auto max-w-[1320px] px-6 py-14 lg:px-10">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="label-caps !text-cyan-soft">01 · The pipeline</div>
            <h2 className="mt-2 text-[30px] font-extrabold tracking-[-0.02em] text-white">Seven stages. Three kinds of intelligence.</h2>
            <p className="mt-2 max-w-[680px] text-[13px] leading-relaxed text-slate-400">
              Click any stage to see what it does, which files own it and the guarantee that keeps it trustworthy. Green is deterministic code, violet is AI-assisted, amber is the human call.
            </p>
          </div>
          <div className="flex items-center gap-4 rounded-xl border border-edge bg-[#0A1220]/70 px-3.5 py-2.5">
            {(["deterministic", "ai", "human"] as StageKind[]).map((k) => (
              <span key={k} className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">
                <span className={cn("h-1.5 w-1.5 rounded-full", STAGE_TONE[k].dot)} /> {STAGE_TONE[k].label}
              </span>
            ))}
          </div>
        </div>

        {/* Stage nodes */}
        <div className="relative">
          <div className="pointer-events-none absolute left-[6%] right-[6%] top-[30px] hidden h-px bg-gradient-to-r from-emerald/50 via-violet/60 to-amber/60 lg:block" />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {STAGES.map((s) => {
              const active = s.id === stage.id;
              const tone = STAGE_TONE[s.kind];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveStage(s.id)}
                  className={cn(
                    "group relative flex flex-col items-start rounded-xl border px-3 pb-3 pt-3 text-left transition-all duration-200",
                    active ? cn("bg-[#0D1729] shadow-panel", tone.border) : "border-edge/80 bg-[#0A111F]/60 hover:border-edge-2 hover:bg-[#0C1526]/80",
                  )}
                  aria-pressed={active}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className={cn("relative z-10 flex h-9 w-9 items-center justify-center rounded-full border bg-[#08101D] font-mono text-[10px] font-bold transition-all", active ? cn(tone.border, tone.text, "shadow-[0_0_18px_rgba(0,174,239,.12)]") : "border-edge-2 text-slate-500")}>
                      {s.num}
                    </span>
                    <span className={cn("h-1.5 w-1.5 rounded-full", tone.dot, active ? "opacity-100" : "opacity-50")} />
                  </div>
                  <div className={cn("mt-3 text-[12.5px] font-bold tracking-tight", active ? "text-white" : "text-slate-300")}>{s.title}</div>
                  <div className="mt-1 text-[9.5px] leading-snug text-slate-500">{s.short}</div>
                  <span className={cn("mt-2.5 inline-flex items-center gap-1 font-mono text-[7.5px] font-semibold uppercase tracking-[0.1em]", tone.text)}>
                    <StageIcon kind={s.kind} /> {s.kind === "deterministic" ? "code" : s.kind === "ai" ? "ai-assisted" : "human"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Stage detail */}
        <div className="glass mt-4 overflow-hidden rounded-2xl">
          <div className="grid gap-0 lg:grid-cols-[1.35fr_0.65fr]">
            <div className="border-b border-edge p-5 lg:border-b-0 lg:border-r lg:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("chip !px-2 !py-1 !text-[9px]", STAGE_TONE[stage.kind].border, STAGE_TONE[stage.kind].bg, STAGE_TONE[stage.kind].text)}>
                  <StageIcon kind={stage.kind} /> {STAGE_TONE[stage.kind].label}
                </span>
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-slate-500">Stage {stage.num} / 07 · {stage.actor}</span>
              </div>
              <h3 className="mt-3 text-[23px] font-bold tracking-tight text-white">{stage.title} — {stage.summary}</h3>
              <p className="mt-2.5 max-w-[720px] text-[13px] leading-relaxed text-slate-400">{stage.detail}</p>
              <div className="mt-4">
                <div className="label-caps !text-[9px]">Owned by</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {stage.artifacts.map((a) => (
                    <code key={a} className="rounded-md border border-edge-2 bg-[#070D18] px-2 py-1 font-mono text-[9.5px] text-slate-300">{a}</code>
                  ))}
                </div>
              </div>
            </div>
            <div className="space-y-3 bg-[#070D18]/60 p-5 lg:p-6">
              <div>
                <div className="label-caps !text-[9px]">What comes out</div>
                <p className="mt-1.5 text-[12px] leading-relaxed text-slate-300">{stage.output}</p>
              </div>
              <div className={cn("rounded-xl border px-3.5 py-3", STAGE_TONE[stage.kind].border, STAGE_TONE[stage.kind].bg)}>
                <div className={cn("flex items-center gap-1.5 font-mono text-[9px] font-semibold uppercase tracking-[0.12em]", STAGE_TONE[stage.kind].text)}>
                  <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.8 13 3.8v3.7c0 3-2.1 5.2-5 6.5-2.9-1.3-5-3.5-5-6.5V3.8L8 1.8Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><path d="m5.8 8 1.6 1.6 3-3.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  Guardrail
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-200">{stage.guardrail}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live grounded analyst */}
      <section id="live-analyst" className="scroll-mt-20 border-y border-edge bg-[#070C16]/70">
        <div className="mx-auto max-w-[1320px] px-6 py-14 lg:px-10">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="label-caps !text-cyan-soft">02 · Live proof</div>
              <h2 className="mt-2 text-[30px] font-extrabold tracking-[-0.02em] text-white">Ask the grounded analyst yourself.</h2>
              <p className="mt-2 max-w-[700px] text-[13px] leading-relaxed text-slate-400">
                Pick a match and a question. When the FastAPI engine is running, this calls <code className="rounded bg-white/[0.05] px-1 font-mono text-[11px] text-cyan-soft">POST /api/analyst/query</code>; offline it answers from the embedded snapshot. Either way, watch the evidence trace underneath.
              </p>
            </div>
            <div className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-[9px] font-semibold uppercase tracking-[0.12em]", source === "live" ? "border-emerald/40 bg-emerald/[0.07] text-emerald-soft" : "border-amber/40 bg-amber/[0.07] text-amber-soft")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", source === "live" ? "bg-emerald" : "bg-amber")} />
              {source === "live" ? "Live engine response" : "Embedded snapshot"}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[0.38fr_0.62fr]">
            {/* Controls */}
            <div className="glass rounded-2xl p-4">
              <div className="label-caps !text-[9px]">1 · Choose match</div>
              <div className="mt-2 grid gap-1.5">
                {matchOptions.map((m) => {
                  const active = matchId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setMatchId(m.id);
                        void runQuery(question, m.id);
                      }}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-all",
                        active ? "border-cyan/50 bg-cyan/[0.08] shadow-[inset_0_0_18px_rgba(0,174,239,.06)]" : "border-edge/80 bg-[#070D18]/60 hover:border-edge-2",
                      )}
                    >
                      <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-[9px] font-bold", active ? "border-cyan/40 bg-cyan/15 text-cyan-soft" : "border-edge-2 text-slate-500")}>{m.map.slice(0, 2).toUpperCase()}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11.5px] font-semibold text-slate-100">{m.label}</span>
                        <span className="block font-mono text-[8.5px] uppercase tracking-wider text-slate-500">{FALLBACK_MATCHES[m.id]?.match.tournament ?? "Pro scrim"} · 24 rounds</span>
                      </span>
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-cyan" />}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 label-caps !text-[9px]">2 · Pick a question</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRESET_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void runQuery(q, matchId)}
                    disabled={loading}
                    className={cn(
                      "rounded-full border px-2.5 py-1.5 text-left text-[10.5px] transition-colors disabled:opacity-50",
                      question === q ? "border-cyan/50 bg-cyan/10 text-cyan-soft" : "border-edge-2 bg-[#0A1220]/60 text-slate-400 hover:border-cyan/35 hover:text-slate-200",
                    )}
                  >
                    {q}
                  </button>
                ))}
              </div>

              <form
                className="mt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void runQuery(customQuestion || question, matchId);
                }}
              >
                <div className="label-caps !text-[9px]">Or ask your own</div>
                <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-edge-2 bg-[#070D18] p-1.5 focus-within:border-cyan/50">
                  <input
                    value={customQuestion}
                    onChange={(e) => setCustomQuestion(e.target.value)}
                    placeholder="e.g. how do they retake after plant?"
                    className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-[11.5px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
                  />
                  <button type="submit" disabled={loading || !customQuestion.trim()} className="btn-primary !px-2.5 !py-1.5 !text-[10px] disabled:opacity-40">
                    Run
                  </button>
                </div>
              </form>

              <div className="mt-4 rounded-lg border border-edge/70 bg-[#070D18]/60 px-3 py-2.5 font-mono text-[8.5px] leading-relaxed text-slate-500">
                <span className="text-slate-400">Snapshot index:</span> {selectedMatchMeta ? `${selectedMatchMeta.event_count.toLocaleString()} events · ${selectedMatchMeta.rounds} rounds · ${selectedMatchMeta.top_execute_rounds}× top execute` : "—"}
                {activeMatch && <span> · {activeMatch.map.name} original floorplan</span>}
              </div>
            </div>

            {/* Answer + trace */}
            <div className="glass flex min-h-[430px] flex-col overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between border-b border-edge px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md border border-violet/35 bg-violet/10 text-violet-soft">
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.6 9.5 6l4.4 1.5L9.5 9 8 13.4 6.5 9 2.1 7.5 6.5 6 8 1.6Z" fill="currentColor" /></svg>
                  </span>
                  <span className="text-[12px] font-semibold text-white">Stratus Analyst</span>
                  {answer && (
                    <span className={cn("chip !px-1.5 !py-0.5 !text-[8px]", answer.engine === "llm" ? "border-violet/40 bg-violet/10 text-violet-soft" : "border-emerald/35 bg-emerald/10 text-emerald-soft")}>
                      {answer.engine === "llm" ? "LLM · GROUNDED" : "EVIDENCE · GROUNDED"}
                    </span>
                  )}
                </div>
                {answer && (
                  <div className="flex items-center gap-2 font-mono text-[9px] text-slate-500">
                    <span>{answer.evidence_count} evidence</span>
                    <span className="text-slate-700">·</span>
                    <span>{Math.round(answer.latency_ms)}ms</span>
                  </div>
                )}
              </div>

              <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
                {loading ? (
                  <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 animate-bounce-dot rounded-full bg-cyan" />
                      <span className="h-2 w-2 animate-bounce-dot rounded-full bg-cyan animation-delay-150" />
                      <span className="h-2 w-2 animate-bounce-dot rounded-full bg-cyan animation-delay-300" />
                    </div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">retrieving DuckDB evidence → synthesizing brief</div>
                  </div>
                ) : answer ? (
                  <div className="animate-fade-up">
                    <div className="mb-3 rounded-lg border border-edge-2/80 bg-[#0A1322]/70 px-3 py-2">
                      <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">Question · {answer.intent}</div>
                      <div className="mt-1 text-[12.5px] font-medium text-slate-100">{answer.question}</div>
                    </div>
                    <MarkdownBrief text={answer.answer} />
                    {note && <div className="mt-3 rounded-lg border border-amber/35 bg-amber/[0.07] px-3 py-2 text-[10.5px] leading-relaxed text-amber-100/85">{note}</div>}
                    {answer.citations.length > 0 && (
                      <div className="mt-4 border-t border-edge/70 pt-3">
                        <div className="mb-2 font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">Round citations</div>
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {answer.citations.map((c, i) => (
                            <div key={`${c.round}-${i}`} className="flex items-start gap-2 rounded-lg border border-cyan/20 bg-cyan/[0.04] px-2.5 py-2">
                              <span className="shrink-0 rounded border border-cyan/35 bg-cyan/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-cyan-soft">[{c.label}]</span>
                              <span className="min-w-0 flex-1 text-[10px] leading-snug text-slate-400">
                                {c.detail}
                                {c.t != null && <span className="ml-1 font-mono text-[9px] text-slate-600">@{fmtClock(c.t)}</span>}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center text-[12px] text-slate-500">Pick a question to run the analyst.</div>
                )}
              </div>

              {/* Evidence trace */}
              <div className="border-t border-edge bg-[#070D18]/80 px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[8.5px] uppercase tracking-[0.1em]">
                  <span className="rounded border border-edge-2 bg-[#0A1220] px-1.5 py-0.5 text-slate-400">1 · intent</span>
                  <span className="text-slate-600">→</span>
                  <span className="rounded border border-cyan/30 bg-cyan/[0.06] px-1.5 py-0.5 text-cyan-soft">{answer?.intent ?? "—"}</span>
                  <span className="text-slate-600">→</span>
                  {views.map((v) => (
                    <span key={v} className="rounded border border-emerald/25 bg-emerald/[0.05] px-1.5 py-0.5 text-emerald-soft">{v}</span>
                  ))}
                  <span className="text-slate-600">→</span>
                  <span className="rounded border border-violet/30 bg-violet/[0.07] px-1.5 py-0.5 text-violet-soft">{answer?.evidence_count ?? 0} evidence rows</span>
                  <span className="text-slate-600">→</span>
                  <span className="rounded border border-amber/30 bg-amber/[0.06] px-1.5 py-0.5 text-amber-soft">{answer?.engine === "llm" ? "LLM rewrite" : "deterministic synthesis"}</span>
                </div>
                <div className="mt-2 flex items-center justify-between font-mono text-[8.5px] text-slate-600">
                  <span>LLM never sees raw guesses — only the evidence pack above.</span>
                  <Link href="/war-room" className="text-cyan-soft/80 transition-colors hover:text-cyan-soft">open in sandbox →</Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* JetBrains tooling */}
      <section className="mx-auto max-w-[1320px] px-6 py-14 lg:px-10">
        <div className="mb-7">
          <div className="label-caps !text-cyan-soft">03 · Built inside JetBrains</div>
          <h2 className="mt-2 text-[30px] font-extrabold tracking-[-0.02em] text-white">Four tools, one repository, visible evidence.</h2>
          <p className="mt-2 max-w-[720px] text-[13px] leading-relaxed text-slate-400">
            Every IDE plays a real role in the build loop, and the configuration is committed so judges can open the project and run each surface immediately.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {TOOLS.map((t) => (
            <div key={t.name} className="glass group relative overflow-hidden rounded-2xl p-4 transition-transform duration-200 hover:-translate-y-0.5">
              <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-20 blur-2xl" style={{ backgroundColor: t.color }} />
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border font-mono text-[11px] font-bold" style={{ borderColor: `${t.color}66`, backgroundColor: `${t.color}18`, color: t.color }}>{t.icon}</span>
                <div>
                  <div className="text-[14px] font-bold text-white">{t.name}</div>
                  <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">{t.kind}</div>
                </div>
              </div>
              <p className="mt-3 min-h-[72px] text-[11.5px] leading-relaxed text-slate-400">{t.did}</p>
              <div className="mt-3 space-y-1">
                {t.evidence.map((e) => (
                  <code key={e} className="block truncate rounded border border-edge/70 bg-[#070D18]/70 px-2 py-1 font-mono text-[9px] text-slate-400">{e}</code>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.08em]" style={{ color: t.color }}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" /> {t.proof}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Guardrails + division of labor */}
      <section className="border-y border-edge bg-[#070C16]/70">
        <div className="mx-auto max-w-[1320px] px-6 py-14 lg:px-10">
          <div className="mb-7">
            <div className="label-caps !text-cyan-soft">04 · Guardrails</div>
            <h2 className="mt-2 text-[30px] font-extrabold tracking-[-0.02em] text-white">Why the AI can be trusted with a coach&apos;s time.</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {[
              {
                n: "01",
                title: "Evidence before generation",
                body: "The analyst classifies intent and queries DuckDB before any synthesis. If evidence is empty, the answer says so instead of improvising.",
                tone: "border-emerald/30 bg-emerald/[0.04]",
                color: "text-emerald-soft",
              },
              {
                n: "02",
                title: "Round citations by construction",
                body: "Every response carries citation chips tied to real rounds and timestamps. Clicking a chip jumps the war-room timeline to that exact moment.",
                tone: "border-cyan/30 bg-cyan/[0.04]",
                color: "text-cyan-soft",
              },
              {
                n: "03",
                title: "LLM optional, never required",
                body: "No key? Deterministic synthesis produces the same cited brief. Key present? The model only rewrites the evidence pack — and failures fall back silently.",
                tone: "border-violet/30 bg-violet/[0.04]",
                color: "text-violet-soft",
              },
              {
                n: "04",
                title: "Deterministic core, test-gated",
                body: "Seeded telemetry, explicit thresholds and 54 pytest checks guard the analytics. TypeScript strict mode and a production build guard the UI.",
                tone: "border-amber/30 bg-amber/[0.04]",
                color: "text-amber-soft",
              },
            ].map((g) => (
              <div key={g.n} className={cn("rounded-2xl border p-4", g.tone)}>
                <div className={cn("mono text-[11px] font-bold", g.color)}>{g.n}</div>
                <div className="mt-2 text-[14px] font-bold tracking-tight text-white">{g.title}</div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">{g.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="glass rounded-2xl p-5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md border border-violet/35 bg-violet/10 text-violet-soft">
                  <StageIcon kind="ai" />
                </span>
                <h3 className="text-[14px] font-bold text-white">What AI accelerated</h3>
                <span className="ml-auto font-mono text-[8.5px] uppercase tracking-[0.12em] text-slate-500">implementation velocity</span>
              </div>
              <ul className="mt-3.5 space-y-2.5">
                {AI_ACCELERATED.map((x) => (
                  <li key={x} className="flex gap-2.5 text-[11.5px] leading-relaxed text-slate-400">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-violet" />
                    {x}
                  </li>
                ))}
              </ul>
            </div>
            <div className="glass rounded-2xl p-5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md border border-amber/35 bg-amber/10 text-amber-soft">
                  <StageIcon kind="human" />
                </span>
                <h3 className="text-[14px] font-bold text-white">What humans owned</h3>
                <span className="ml-auto font-mono text-[8.5px] uppercase tracking-[0.12em] text-slate-500">judgment &amp; verification</span>
              </div>
              <ul className="mt-3.5 space-y-2.5">
                {HUMAN_OWNED.map((x) => (
                  <li key={x} className="flex gap-2.5 text-[11.5px] leading-relaxed text-slate-400">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-amber" />
                    {x}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Prompt -> artifact -> verification */}
      <section className="mx-auto max-w-[1320px] px-6 py-14 lg:px-10">
        <div className="mb-7">
          <div className="label-caps !text-cyan-soft">05 · Prompt → artifact → verification</div>
          <h2 className="mt-2 text-[30px] font-extrabold tracking-[-0.02em] text-white">The receipts behind three hard problems.</h2>
          <p className="mt-2 max-w-[720px] text-[13px] leading-relaxed text-slate-400">
            Condensed prompt excerpts from the build brief, the concrete artifacts AI produced, and the gate that verified each one before it shipped.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {PROMPT_CARDS.map((c, i) => (
            <div key={c.tag} className="glass flex flex-col rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="chip !border-cyan/35 !bg-cyan/[0.07] !px-2 !py-1 !text-[8.5px] !text-cyan-soft">{c.tag}</span>
                <span className="mono text-[10px] font-bold text-slate-600">0{i + 1}</span>
              </div>
              <div className="mt-3 rounded-xl border border-edge-2/80 bg-[#070D18]/70 px-3.5 py-3">
                <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">Prompt excerpt</div>
                <p className="mt-1.5 text-[11.5px] italic leading-relaxed text-slate-300">{c.prompt}</p>
              </div>
              <div className="mt-3.5 flex-1">
                <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">Artifacts</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {c.built.map((b) => (
                    <code key={b} className="rounded-md border border-edge-2 bg-[#0A1220] px-2 py-1 font-mono text-[9px] text-slate-300">{b}</code>
                  ))}
                </div>
              </div>
              <div className="mt-4 rounded-xl border border-emerald/25 bg-emerald/[0.045] px-3.5 py-3">
                <div className="flex items-center gap-1.5 font-mono text-[8.5px] font-semibold uppercase tracking-[0.14em] text-emerald-soft">
                  <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.2 8.2 3.1 3.1 6.5-6.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  Verification gate
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">{c.verified}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="border-t border-edge bg-gradient-to-b from-[#08111F] to-[#060A12]">
        <div className="mx-auto flex max-w-[1320px] flex-col items-start justify-between gap-6 px-6 py-12 lg:flex-row lg:items-center lg:px-10">
          <div className="flex items-start gap-4">
            <StratusMark size={44} />
            <div>
              <h2 className="text-[24px] font-extrabold tracking-tight text-white">The full loop is one command away.</h2>
              <p className="mt-1.5 max-w-[640px] text-[12.5px] leading-relaxed text-slate-400">
                Start in the Scouting Room on official GRID aggregates, open Coach Mode for the three-step blueprint, then move to the labelled sandbox to test a counter-strat on the map and print the dossier for the staff room. The full narrative lives in <code className="rounded bg-white/[0.05] px-1 font-mono text-[11px] text-cyan-soft">AI_SHOWCASE.md</code>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/" className="btn-primary h-10 !px-4 !text-[12.5px]">Open Scouting Room</Link>
            <Link href="/war-room" className="btn h-10 !px-4 !text-[12.5px]">Open Sandbox</Link>
            <Link href="/dossier" className="btn h-10 !px-4 !text-[12.5px]">Coach Dossier</Link>
          </div>
        </div>
        <div className="border-t border-edge/70 px-6 py-4 text-center font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-600 lg:px-10">
          StratusGrid · original IP only · deterministic telemetry + optional LLM · built for the Cloud9 × JetBrains hackathon
        </div>
      </section>
    </div>
  );
}
