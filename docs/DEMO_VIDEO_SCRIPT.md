# Demo video script — 2:40 (max 3:00)

> **Produced video:** [Watch on YouTube](https://www.youtube.com/watch?v=Vpzp911jVmA) · [`docs/video/stratusgrid-demo.mp4`](video/stratusgrid-demo.mp4) — 2:52, 1920×1080 @ 30 fps, narrated by the Microsoft neural voice `en-US-AndrewNeural`, with an animated intro, highlight callouts on real app captures, a JetBrains toolchain scene and an outro. It follows this shot list; the reproducible source lives in [`video/`](../video/README.md). The script below remains the shot-by-shot reference (and the plan for a live screen-capture version).

**Goal:** show one real GRID insight end-to-end — from a Cloud9 pre-match question to a counter-strat — then prove the engineering and the AI workflow behind it.

**Recording setup**
- 1440×900 browser at 100% zoom, dark room, no notifications. Hide the bookmarks bar.
- Start both services locally (`uvicorn` on :8000, `npm run dev` on :3000) so the top-right badge reads **ENGINE LIVE**. If you record offline it reads **SNAPSHOT** — both are fine, but say which one you are showing.
- Use a clean profile: the app opens on **Team Liquid Visa · Fracture**.
- Record in 1080p or 1440p, 30 fps; add captions for the key numbers.

| Time | On screen | Voice-over |
| --- | --- | --- |
| 0:00–0:12 | Title card: **StratusGrid — High-Altitude Tactical Telemetry & Counter-Strat War Room**. Then cut to the Scouting Room landing on `/`. Slowly pan the header: Official GRID data badge, 857 series · 42,607 rounds · 13 maps. | “A coach has three days to prepare for an opponent. StratusGrid turns real GRID match data into a counter-strat in three clicks.” |
| 0:12–0:28 | Hover the provenance badge, then the left rail: Opponent, Map, Side, Utility window, Utility type, Ability. Click **Attack** on the side toggle. | “This is the Scouting Room. Everything you see comes from 857 real series in the official GRID hackathon corpus — including a dedicated 28-series Cloud9 self-scout slice. No synthetic data on this page.” |
| 0:28–0:52 | Click the first insight card **Show on map**. The map slices to Trapwire → A Main, 0-20s, attack, with the heat cell highlighted. Zoom in on the sample line: “25 of 101 attack rounds (25%, 95% CI 17%–34%)” and the grey Wilson band. | “Every card states its evidence. Team Liquid Visa place Trapwire toward A Main in 25% of their attack rounds on Fracture — twenty-five of a hundred and one. The grey band is the 95% confidence interval, so you know how much to trust it.” |
| 0:52–1:10 | Scroll the brief: “So what” and “How Cloud9 punishes it”. Click the **Utility** tab. Show placeable utility priority, the zone table, then toggle **Inferred landing**. | “Each card explains the habit in plain language and how Cloud9 punishes it. The Utility tab breaks placement down by zone and ability. Cast origins are observed positions; inferred landings are modelled from the ability supplement — and they are labelled as such.” |
| 1:10–1:32 | Click the **Sniper** tab. Show OXY / holders with buy-rate bars and CIs, handoffs, timing windows, setup depth, setup zones. Change opponent to **Cloud9** and map to **Haven** if you want the OXY buy-rate card. | “The second blueprint is the sniper profiler: who buys the Operator, how often, with confidence intervals, how often the role changes hands, when they hold, and whether they set up forward or deep.” |
| 1:32–1:50 | Click **Self-scout** tab. Show Cloud9 predictability cards with “Fix before next match”. Then click **AI Analyst** and ask “How should Cloud9 counter Team Liquid Visa on fracture?” Wait for the answer and point at the evidence citations. | “Then we run the same engine on ourselves. These are the Cloud9 patterns an opponent analyst would put on the whiteboard. And when we want a written answer, the analyst retrieves the aggregates first and cites every number — no key required.” |
| 1:50–2:14 | Click **Coach Mode** in the top bar. Step 1: pick MIBR and Fracture. Step 2: three cards with evidence bars. Step 3: the counter blueprint with P1/P2/P3 and the sample-size check; click **Copy brief**. | “For a coach who does not want a dashboard, Coach Mode is three steps: pick the matchup, read three plain-language tendencies, and get a prioritised counter blueprint with the sample size behind each call — ready to paste into the team meeting.” |
| 2:14–2:30 | Navigate to **Sandbox** (`/war-room`): show the banner “Synthetic sandbox”, play the timeline briefly, open the **Counter** tab, click **Quick setup** and let the disruption grade appear. | “A separate, clearly labelled sandbox runs three simulated scrims for what-if modelling: place a smoke and a counter-flash and watch the disruption score recompute against the opponent’s historical executes and sightlines.” |
| 2:30–2:44 | Cut to the repo on GitHub: README, green CI, `.junie/guidelines.md`, `.air/tasks/`, `.idea/` run configs, DataGrip data source, Playwright tests. Then the `/ai-workflow` page for one second. | “Under the hood: FastAPI and DuckDB, Next.js 15 and React-Konva, 54 backend tests, 7 Playwright browser tests and GitHub Actions CI. The workflow runs on JetBrains Air and Junie task briefs with WebStorm, PyCharm and DataGrip configs committed.” |
| 2:44–2:52 | End card: **StratusGrid** · repo URL · live demo URL · “Built for Cloud9 × JetBrains: Sky’s The Limit 2026”. | “StratusGrid — real GRID data, evidence on every card, and a counter-strat you can defend.” |

**Total:** ~2:52. Trim the sniper section by 8 seconds if you need to stay under 2:50.

**Do not**
- Do not call the sandbox data real. Always say “simulated” / “sandbox”.
- Do not show raw GRID feeds or player IDs on screen.
- Do not use third-party game footage, music or logos. Use a royalty-free track or no music at all.
- Do not claim features that are not in the build shown.
