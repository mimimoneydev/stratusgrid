# Devpost submission copy — StratusGrid

Ready-to-paste text for the Devpost submission form. The live demo URL and the public YouTube URL for the demo video are filled in.

---

## Project name

**StratusGrid**

## Tagline (≤ 120 chars)

High-altitude tactical telemetry: turn real GRID match data into coach-ready counter-strats in three clicks.

## Track / category

**Category 1 — Tactical FPS Scouting (VAL/GC)**
Also submitted for: **Best AI-Powered Workflow Story ($1,000 bonus)**

## Links

| Field | Value |
| --- | --- |
| Public repository | `https://github.com/mimimoneydev/stratusgrid` |
| Live demo | <https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/?sharecode=ZL5VDR6JRM> (hosted Scouting Room; runs on the embedded official-GRID snapshot — first load after idle can take ~20–30 s while the host wakes; reload once if it shows a 502) |
| Demo video (≤ 3 min) | <https://www.youtube.com/watch?v=QHFeSz2-No0> — 2:55, 1080p30, `en-US-AndrewNeural` narration · in-repo copy: [`docs/video/stratusgrid-demo.mp4`](video/stratusgrid-demo.mp4) |
| AI workflow story (bonus) | `https://github.com/mimimoneydev/stratusgrid/blob/main/AI_SHOWCASE.md` |
| AI workflow interactive page | <https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/ai-workflow?sharecode=ZL5VDR6JRM> |
| Methodology | `https://github.com/mimimoneydev/stratusgrid/blob/main/docs/METHODOLOGY.md` |

### Try it out (Devpost "Try it out" links)

- **Live demo:** <https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/?sharecode=ZL5VDR6JRM> — first load after idle can take ~20–30 s while the host wakes; reload once if it ever shows a 502, then it is instant.
- **Code:** `https://github.com/mimimoneydev/stratusgrid`
- **Video:** <https://www.youtube.com/watch?v=QHFeSz2-No0>
- **AI workflow story (bonus):** `https://github.com/mimimoneydev/stratusgrid/blob/main/AI_SHOWCASE.md`

---

## Inspiration

Picture a VALORANT coach three days out from a match: dozens of opponent series to review, no analyst on staff, and a whiteboard full of questions that are actually very simple. *Where does their Sentinel put the Trapwire on A Main, and in what percentage of rounds? Who holds the sniper, how often do they buy it, and where do they set up? Where are we predictable ourselves?*

We watched people answer those questions the only way available to them: scrubbing VODs at 2× speed, counting on their fingers, and writing "A Main, a lot" on a sticky note. The data to answer properly exists — GRID's corpus has 857 real series, 42,607 rounds and 13 maps — but the distance between that corpus and a coach's whiteboard is a data-engineering project most teams will never start. That gap is the product.

We also had a second, slightly contrarian itch. Every team in 2026 can bolt a chatbot onto a dashboard; very few can tell you where the number in the chatbot's sentence came from. So we wrote our thesis on the wall before writing any code: **Evidence first. AI second.** Every claim in StratusGrid shows its denominator and a 95% Wilson interval, and the AI is only allowed to explain numbers that were retrieved *before* it opened its mouth. And because we are Cloud9 fans building on Cloud9's own data, we made sure the same engine can be turned on Cloud9 itself — self-scout is just scouting with the mirror pointed at you.

The numbers also say why this matters. A single tendency backed by 101 attack rounds — Team Liquid Visa's Trapwire to A Main on Fracture — spans four matches of official play. Reproducing that one line by hand means scrubbing roughly four matches of VOD (an order-of-magnitude 3–5 hours of frame-stepping and counting); in StratusGrid it is three clicks and a few seconds, with the sample size and confidence interval printed next to it.

## What it does

**StratusGrid is the scouting room that shows its work: every tendency comes with its round denominator, a 95% Wilson interval and the counter-strat Cloud9 can run.** Example — Team Liquid Visa on Fracture: Trapwire to A Main in **25 of 101 attack rounds (25%, 95% CI 17–34%)**, followed by the actions that punish it and a coach playbook you can download.

Open the live demo and you land in the **Scouting Room** on official GRID aggregates. Pick any of 176 teams and one of their maps — say Team Liquid Visa on Fracture — and the room fills with evidence instead of opinions:

- **Utility Placement & Ability Analysis.** Placement heatmaps drawn on original schematic floorplans, filterable by side, timing window (0–20s, 20–40s, 40s+), utility category (placeable, recon, smoke, stall, flash) and individual ability. Placeable utility comes first. Where a player stood when they cast (observed) and where the utility landed (modelled) are two separate, clearly labelled layers — we never blend them into one confident blob.
- **Operator Tendency & Sniper Profiler.** Sniper possession and buy rate per player with 95% confidence intervals, their best map, handoff counts, hold-timing windows, aggressive-vs-passive setup depth and ranked setup zones.
- **Insight cards that argue with themselves.** Each card states the evidence first (`25 of 101 attack rounds — 25%, 95% CI 17%–34%`), then a plain-language "So what", then how Cloud9 punishes it. The grey band on every bar is the Wilson interval.
- **Cloud9 self-scout** — the same engine run on Cloud9 and Cloud9 GC, showing the habits opponents can read and the fixes for them.
- **A grounded AI analyst.** Ask in plain English ("Where does OXY hold on Haven?"); it resolves the team, map and player, retrieves the aggregates first, and answers with citations. No API key needed — an optional OpenAI key only rewrites the already-grounded draft.
- **Coach Mode** — a three-step path for coaches with no analytics background: pick the matchup → read three tendencies → get a prioritised counter blueprint you can copy into a team meeting, or **Download playbook** to save it as a Markdown file (`GET /api/grid/playbook`).
- **Evidence coverage at a glance** — a strip under the brief reports the strength of the whole corpus: **1,484 of 2,361** team-map-side slices (63%) carry **n ≥ 20** rounds, median **25 rounds** (`GET /api/grid/coverage`).

Then there is the **synthetic sandbox** (`/war-room`): three deterministic 24-round scrims on original maps with a 60 FPS React-Konva map, timeline playback, execute choreography, first-duel sightlines and rotation velocity — plus a **What-If counter-strat** tool where you drag defensive utility onto the map and watch the disruption score recompute live against the opponent's historical executes. Everything in the sandbox is stamped as synthetic; the provenance badge in the header flips between `OFFICIAL GRID DATA` and the sandbox so nobody ever confuses the two.

Around the two main surfaces sit a print-ready **Coach Dossier** (`/dossier`, three A4 pages), an interactive **AI Workflow Story** (`/ai-workflow`) for the bonus track, and an offline snapshot that keeps every view working when the backend is asleep.

## How we built it

**Backend.** Python 3.12, FastAPI, DuckDB, pandas, NumPy and Pydantic v2 in `services/engine`: a spatial analytics engine, 13 DataGrip-compatible SQL views, a deterministic telemetry generator for the sandbox, a GRID ingestion adapter, a What-If counter-strat evaluator and the grounded analyst with a deterministic fallback for when there is no LLM key at all.

**The real-data layer.** A reproducible ETL (`python -m app.etl_grid`) scans the official corpus for round denominators and assembles the committed aggregate-only bundle `data/real/grid_scouting.json`. No raw licensed feeds, player IDs or match IDs are redistributed — counts, cells and public esports handles only, enforced by a test.

**Frontend.** Next.js 15 App Router, React 19, TypeScript, Tailwind, React-Konva, hand-built SVG floorplans and Wilson-interval evidence bars. The app ships a complete offline snapshot, so judges can explore every view without starting a backend.

**JetBrains tooling, used for real.** WebStorm for the frontend, PyCharm for the engine, DataGrip for the DuckDB views. `.junie/guidelines.md` encodes our IP rules, coordinate contracts and verification gates; `.air/tasks/` holds self-contained task briefs. Junie CLI 26.12.2 (Junie Lite) wrote a real regression test for the per-opponent row merge and a read-only acceptance review of one Air brief; the Air CLI, logged in with the hackathon's AI Ultimate licence, ran a second test through `air agents run junie`. Transcripts, diffs and receipts are in `docs/jetbrains/junie-session/`. The headless inspection script runs WebStorm and PyCharm over the repo: WebStorm went from 51 findings to 19, PyCharm from 228 to 198, and the remaining ones are documented as intentional.

**Verification and storytelling.** 61 pytest checks, strict TypeScript, a production build, 9 Playwright browser tests and GitHub Actions CI on every push. Even the 2:55 narrated demo video is code: narration via edge-tts (`en-US-AndrewNeural`), music synthesized from scratch in NumPy, scenes in HTML/CSS rendered frame by frame through Playwright, assembled with ffmpeg. The README cover and animated architecture/data-flow GIFs come from the same kind of script.

## Challenges we ran into

**GRID coordinates are not portable across maps.** Raw positions have different origins and scales, so "pixel-perfect" would have been a lie with a decimal point. We normalised positions into comparable 12×12 zone bins with original schematic callouts, and kept the two blueprint features at zone level. The percentages are honest at the resolution the data supports.

**Cast position is not landing position.** GRID tells you where a player stood when they pressed the ability, not where the smoke ended up. Landings are modelled from the ability supplement, so we exposed them as a separate layer and labelled them *inferred* everywhere in the UI — a product decision, not a footnote.

**Denominators matter more than averages.** "Trapwire 25 times" means nothing without "out of 101 attack rounds". We built a separate round-denominator scan over the corpus and a Wilson interval for every share. Curated cards and dynamic cards could still disagree on the denominator for the same team-map-side, so the ETL now recomputes every utility insight's denominator, percentage and interval from the single round scan — and a test rebuilds the bundle from itself to prove the counts are stable. When the sample is too thin, the UI shows raw `n` instead of inventing a percentage.

**Licensing versus usability.** We could not commit raw GRID feeds. Aggregating to counts and cells kept the repo compliant while still powering a full offline demo.

**Making AI that is right, not just fluent.** The honest part of the build was the loop: AI proposes, a deterministic gate or a screenshot checks, a human interprets, we make a targeted fix, and a regression test pins it. That loop caught a rotation trigger with a sign error (it added 3.2 s instead of subtracting; after the fix each match flagged 21–24 over-rotations), a React-Konva/Next.js React version clash that only appeared in a real browser, dark margins (`#121212`) leaking into the printed dossier from `color-scheme: dark`, a Wilson interval that went NaN-adjacent on tiny samples, and an analyst intent rule that filed "What is Cloud9's most repeated utility setup?" under *utility* instead of *self*. Junie also caught a real ambiguity in our own brief: the committed bundle carries public player handles in two tables. We documented why — the Operator blueprint asks "which specific player" — and proved there are no GRID IDs, match IDs, series IDs or timestamps anywhere, pinned by `test_bundle_is_committed_aggregate_only`.

**Making it usable for a non-analyst.** The Analyst Room is dense by design. Coach Mode reduces it to three steps and plain language without hiding a single piece of evidence.

## Accomplishments that we're proud of

- A working real-data scouting room where every claim carries its sample size and confidence interval — and the numbers on screen match the tests.
- The What-If counter-strat evaluator: drop a smoke and a counter-flash on the map and watch the disruption score recompute against the opponent's historical executes and sightlines.
- Three original vector floorplans and a data-driven renderer with zero third-party game art.
- A grounded analyst that cites the exact evidence it used and works with or without an LLM key.
- A print-ready dossier and an interactive AI workflow story that shows retrieval-before-generation step by step.
- An engineering bar we didn't cut: 61 pytest, 9 Playwright, CI green, inspection findings cut from 51→19 (WebStorm) and 228→198 (PyCharm), and a 2:55 demo video built entirely from code.
- JetBrains tooling used for real, not for show: three IDEs signed in and licensed, Junie CLI writing two actual regression tests, the second routed through the Air CLI.
- The honesty to rebuild the video when the test count changed — 54 → 56, then 56 → 61 — so nothing in the submission contradicts the README.

## What we learned

- Coaches trust a number with a denominator and an interval far more than a heatmap alone. The grey Wilson band did more for credibility than any gradient ever could.
- Retrieval-before-generation is not just an AI-safety talking point; it is what makes an analyst's answer defensible in a team meeting.
- Separating observed data from modelled data is a product feature, not a disclaimer.
- A labelled sandbox is genuinely useful for what-if modelling, but it must never be mistaken for real data — the provenance badge and route naming do that job quietly, every round.
- The AI workflow that actually works is not one-shot generation. It is a loop where a test, a screenshot or a schema catches the model's plausible-but-wrong output. Almost every one of our iteration loops started with something that looked right and wasn't.
- And a small one: never let a demo lie. When the suite grew from 54 to 56 tests we rebuilt the narrated video rather than leave a stale number in the terminal mock — and rebuilt it again when new features took it to 61.

## What's next for StratusGrid

- **Live GRID feed ingestion** for in-series updates — scouting a team during the tournament, not only before it.
- **Pixel-level placement** once a calibrated minimap transform is available, with zone-level fallbacks preserved.
- **Multi-match trend lines and patch-aware filtering**, so a tendency can be read as rising or fading.
- **Role-aware auto-tagging** from the ability supplement.
- **An exportable counter-strat playbook** for the whole coaching staff — a printable brief per matchup, not one screen at a time.
- **A scrim-review loop**: upload your own scrim JSONL and compare your executes against the tendencies StratusGrid already knows about the opponent.
- Further out: team accounts with shared briefs, and a second tactical 5v5 title to prove the engine is not VALORANT-shaped.

## Built with

`python` · `fastapi` · `duckdb` · `pandas` · `numpy` · `pydantic` · `next.js` · `react` · `typescript` · `tailwindcss` · `react-konva` · `konva` · `playwright` · `pytest` · `docker` · `github-actions` · `webstorm` · `pycharm` · `datagrip` · `junie` · `jetbrains-air` · `grid`

---

## Bonus track — Best AI-Powered Workflow Story (short answer)

**What was the workflow?** StratusGrid was built as an evidence-first agent workflow. `.junie/guidelines.md` encodes IP rules, coordinate contracts, analytics thresholds and verification gates; `.air/tasks/*.md` holds self-contained task briefs; JetBrains Air task briefs are executed by the Junie CLI (free Junie Lite tier) across the Next.js app and the Python engine; DataGrip verifies the DuckDB views; and every change is gated by pytest, strict TypeScript, a production build and Playwright.

**What did AI do that a human couldn't easily do?** It turned the official GRID corpus into coach-readable evidence: scanning 857 compressed feeds for round denominators, clustering placement cells into tendencies, and drafting cited briefs that only ever restate retrieved aggregates.

**How is it verifiable?** The full story, receipts and guardrails are in [`AI_SHOWCASE.md`](../AI_SHOWCASE.md), with the interactive pipeline at `/ai-workflow`, the rules in `.junie/guidelines.md`, the task briefs in `.air/tasks/`, and the CI workflow in `.github/workflows/ci.yml`.
