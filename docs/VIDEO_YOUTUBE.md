# YouTube metadata — demo video (`docs/video/stratusgrid-demo.mp4`)

Paste-ready copy for the YouTube Studio fields. The uploaded video is **2:55** (174.73 s), 1920×1080, 30 fps, H.264/AAC, English narration (`en-US-AndrewNeural`), and must stay **Public** until judging ends (3 Feb 2027).

- **Video URL:** <https://www.youtube.com/watch?v=QHFeSz2-No0>
- **Thumbnail to upload:** [`docs/devpost/youtube-thumbnail-16x9.png`](devpost/youtube-thumbnail-16x9.png) — 1280×720 (16:9), 0.45 MB (under YouTube's 2 MB limit). Rebuild with `cd scripts/devpost && node render-yt.mjs`.

---

## Title (95 chars)

```
StratusGrid — Evidence-first VALORANT scouting on official GRID data (Cloud9 × JetBrains 2026)
```

## Description

```
StratusGrid turns official GRID match data into coach-ready counter-strats — with the evidence attached. Every tendency carries its round denominator and a 95% Wilson confidence interval; observed cast origins are kept separate from modelled landings; and the AI analyst may only explain numbers that were retrieved before it writes.

Built for Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 1 (VAL/GC): VALORANT Tactical Scouting, Utility Placement & Operator Profiler.

▶ Live demo: https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/?sharecode=ZL5VDR6JRM
▶ Code (MIT): https://github.com/mimimoneydev/stratusgrid
▶ AI workflow story: https://github.com/mimimoneydev/stratusgrid/blob/main/AI_SHOWCASE.md
▶ Methodology: https://github.com/mimimoneydev/stratusgrid/blob/main/docs/METHODOLOGY.md

Chapters
0:00 Cold open — 25 of 101 attack rounds, 25%, 95% CI 17–34%
0:15 The problem — anti-strat today is slow, manual and hard to defend
0:28 Scouting Room — official GRID data (857 series · 42,607 rounds · 13 maps · 176 teams)
0:53 Utility placement & ability analysis
1:09 Operator tendency & sniper profiler
1:21 Cloud9 self-scout
1:29 Grounded AI analyst — retrieval before generation, with citations
1:40 Coach Mode — pick → read → counter blueprint
1:51 Synthetic what-if sandbox (clearly labelled, never mixed with real data)
2:02 Architecture & verification — 61 pytest, 9 Playwright, CI
2:21 JetBrains toolchain — WebStorm, PyCharm, DataGrip, Junie, JetBrains Air
2:40 Outro — repo, hackathon, tagline

How it was made
Narration: Microsoft neural voice en-US-AndrewNeural (edge-tts). Music: synthesized from scratch in NumPy. Scenes: HTML/CSS/JS rendered frame by frame through Playwright, assembled with ffmpeg — the full source is in /video and `./video/build.sh` rebuilds the film end to end. Maps, agents and floorplans are original vector artwork; only aggregate GRID statistics are shown — no raw licensed feeds, player IDs, match IDs or timestamps.

#VALORANT #Esports #Cloud9 #JetBrains #Hackathon #EsportsAnalytics
```

## Tags (comma-separated, paste into the Tags field)

```
valorant scouting, esports analytics, GRID data, Cloud9, JetBrains, WebStorm, PyCharm, DataGrip, Junie, JetBrains Air, VALORANT coach tool, counter-strat, tactical FPS, Next.js, FastAPI, DuckDB, hackathon 2026, sky's the limit
```

## Upload checklist (YouTube Studio)

1. **Details:** title + description above; language **English**; category **Gaming**; visibility **Public** (never Private/Unlisted during judging).
2. **Thumbnail:** upload `docs/devpost/youtube-thumbnail-16x9.png`.
3. **Audience:** "No, it's not made for kids".
4. **Tags:** paste the list above.
5. **End screen (last 10 s):** add "Subscribe" optional + "Link" element to the live demo; keep it clear of the outro URL card at ~2:40–2:53.
6. **Pinned comment:**
   `Live demo (no login): https://wbapp-w0q11posclvfkd6nouqlap.app.workbuddy.cc/?sharecode=ZL5VDR6JRM · Code: https://github.com/mimimoneydev/stratusgrid — first load of the hosted demo can take ~20–30 s while the host wakes.`
7. Copy the final watch URL into `docs/DEVPOST_SUBMISSION.md` if the video is ever re-uploaded (current URL is already wired into README and the Devpost links table).
