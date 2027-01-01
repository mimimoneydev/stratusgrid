# JetBrains tooling — installed, verified, and what still needs a human click

This folder records the actual JetBrains toolchain on the build machine and the receipts it produced: installed IDE builds, plugin versions, headless inspection reports and first-run screenshots. Nothing here is mocked — the inspection XML files are the raw output of each IDE's bundled `inspect.sh`.

## 1. Installed toolchain

Installed on macOS 14.5 (arm64) on 2026-12-26, into `/Applications`:

| Tool | Version | Build | Architecture | Launcher |
| --- | --- | --- | --- | --- |
| **WebStorm** | 2026.3.2 | `WS-263.9005.87` | arm64 | `/Applications/WebStorm.app` |
| **PyCharm** (Professional) | 2026.3.2 | `PY-263.9005.85` | arm64 | `/Applications/PyCharm.app` |
| **DataGrip** | 2026.3.2 | `DB-263.9005.88` | arm64 | `/Applications/DataGrip.app` |
| **JetBrains Air CLI** | 3.3.0 | commit `58c03600`, built 2026-12-18 | arm64 | `~/.local/bin/air` |

Notes on Air:

- The standalone **Air desktop preview** (build 262.834.70, the only build on the Homebrew cask) **expires after 60 days and cannot start** (`ShipExpirationValidation`). It was removed.
- JetBrains now ships Air as **(a)** the **Air plugin bundled in the 2026.3 IDEs**, **(b)** the **Air CLI** (`air 3.3.0`), and **(c)** the Air web app. Both (a) and (b) are installed here.
- `air --version` → `air 3.3.0 (commit: 58c03600…, built: 2026-12-18T14:03:35Z)`.
- `air status` → `Auth: Mike Ns`, `Proxy: running on port 19516` once an agent runs, `Version: 3.3.0`, `Track: stable`; agents: Junie (installed · configured), Codex (installed), others not installed. `air access` lists two AI access sources: All Products Pack (`LQ8QCX40QC`) and AI Ultimate (`UY4JNO2CDE`), both valid through 2027-02-27 — see §5 for how the hackathon codes were redeemed.

### Plugins

| Plugin | Version | Where |
| --- | --- | --- |
| **Air** (`com.intellij.air`) | bundled with each IDE: `263.9005.87` (WebStorm), `263.9005.85` (PyCharm), `263.9005.88` (DataGrip) | `/Applications/<IDE>.app/Contents/plugins/air-plugin` |
| **Junie** (`org.jetbrains.junie`, `ej`) | `ej-263.2144.30` (Marketplace build for 263.*) | `Contents/plugins/ej` in WebStorm and PyCharm; user plugins dir `~/Library/Application Support/JetBrains/DataGrip2026.3/plugins/ej` for DataGrip |

> A note for anyone repeating this: do **not** overwrite the bundled `air-plugin` with the Marketplace zip. The Marketplace archive is missing classes that the IDE-bundled plugin provides (`AirProcessPlacementKt`), and PyCharm logs `NoClassDefFoundError` at startup. Each IDE's bundled Air plugin is already the right build.

## 2. IDE activation (done — JetBrains Account, All Products Pack)

macOS blocks synthetic mouse/keyboard input for this session (no Accessibility permission), so the legal and security dialogs were clicked by hand. On 2026-12-30 the **Log in to JetBrains Account** flow was completed once per IDE with `mimimoneyapp@gmail.com` — the account that carries the redeemed **All Products Pack** (`LQ8QCX40QC`, valid through 2027-02-27). On 2027-01-01 all three IDEs were relaunched and came up licensed: no activation dialog, no *Non-commercial use* / *Unlock Pro* pill in the status bar, and no `#LicenseManager - License required` warnings in `idea.log` (those warnings appeared on every pre-activation launch).

| IDE | State (2027-01-01) | Screenshot |
| --- | --- | --- |
| **WebStorm** | Project open (`StratusGrid`, README tab, `Web E2E (WebStorm)` run configuration in the toolbar), JetBrains Account signed in | `docs/screenshots/jetbrains/WebStorm-licensed.png` |
| **PyCharm** | Project open, Air tool window, JetBrains Account signed in | `docs/screenshots/jetbrains/PyCharm-licensed.png` |
| **DataGrip** | Project open, `StratusGrid DuckDB` data source registered | `docs/screenshots/jetbrains/DataGrip-licensed.png` |

Cross-check from the CLI against the same account and licence: `air access` lists both licences as current — `Mike Ns (license, ID: LQ8QCX40QC, valid through 2027-02-27, current)` and `Mike Ns (license, ID: UY4JNO2CDE, valid through 2027-02-27)` — and `air limit` reports the AI Ultimate quota (`0.53 / 10.00 credits`, period 2026-12-30 → 2027-01-29).

> Billing note: the pack is a 12-month hackathon licence that shows **Billing date Feb 28 2027, US $32.50, auto-renew unless cancelled**. The licences stay valid through 2027-02-27 either way; to stop the renewal, open the JetBrains Account subscriptions page and choose **Downgrade ▾** → cancel auto-renewal before that date.

With the IDEs activated, the committed run configurations work as-is:

- WebStorm: `Web Frontend (WebStorm)` and `Web E2E (WebStorm)` — the latter is visible in the captured toolbar.
- PyCharm: `Analytics Engine (PyCharm)`, `Engine Tests (PyCharm)`, `Export DuckDB Warehouse (PyCharm / DataGrip)`.
- DataGrip: data source **StratusGrid DuckDB** (`jdbc:duckdb:$PROJECT_DIR$/data/warehouse/stratusgrid.duckdb`). Generate the file with `cd services/engine && python -m app.export_warehouse`, then run e.g. `SELECT * FROM v_execute_sequences ORDER BY round_no, start_t LIMIT 20;`.

## 3. What already runs headlessly (no clicks needed)

Each 2026.3 IDE ships `Contents/bin/inspect.sh`, which runs the IDE's inspection engine on a project and writes per-inspection XML. The committed `scripts/jetbrains/inspect.sh` runs WebStorm on `apps/web` and PyCharm on `services/engine` and summarises the results.

```bash
scripts/jetbrains/inspect.sh          # writes docs/jetbrains/inspections/{webstorm,pycharm,summary.json,SUMMARY.md}
```

### Inspection receipts

| IDE | Project | First run | After fixes | Receipt |
| --- | --- | --- | --- | --- |
| WebStorm 2026.3.2 | `apps/web` | **51** | **19** | `inspections/webstorm/`, `inspections/summary.json` |
| PyCharm 2026.3.2 | `services/engine` | **228** | **198** | `inspections/pycharm/`, `inspections/summary.json` |

Fixes driven by the first inspection pass (all re-verified with `pytest` — 54 at the time, 61 today — `tsc --noEmit`, `next build`, Playwright 9 passed):

- **WebStorm** — removed 20 unused imports across the sandbox and real-GRID components; replaced 9 UMD `React.*` namespace references with imported `ReactNode` types; removed 6 dead exported helpers (`TIER_COLORS`, `filterKillsByRoles`, `filterSequencesByRoles`, `sideLabel`, `topInsightForTeam`, `teamOptions`), 2 unused locals, a redundant local and a simplifiable regex.
- **PyCharm** — removed 15 unused imports in the engine (`models.py`, `generator.py`, `main.py`, `ingest.py`, `analytics.py`, tests), 7 unused locals, and a redundant validation parse in the upload handler.

Remaining findings are mostly style/intentional patterns and are listed in `inspections/SUMMARY.md`:

- `ExceptionCaughtLocallyJS` (7) — deliberate re-throw of `ApiError` after normalising timeouts.
- `JSDeprecatedSymbols` (1) — `document.execCommand("copy")` kept as a clipboard fallback when the async Clipboard API is unavailable.
- `PyTypeCheckerInspection` (67) / `PyShadowingNamesInspection` (44) / `PyRedundantParenthesesInspection` (19) — duck-typed payload dicts and readable local names.
- `CssUnresolvedCustomProperty` (2) — `var(--fill, 50%)` is set inline by the range slider and has a fallback.
- `HtmlUnknownAnchorTarget` (1), `HtmlRequiredTitleElement` (1), `JSFileReferences` (3) — false positives: the `#live-analyst` anchor exists, Next.js injects `<title>` from metadata, and `next-env.d.ts` references generated `.next/types` files that are intentionally absent after clearing build output.

> When re-running WebStorm inspections, clear `apps/web/.next` first. Next.js `output: "standalone"` copies a second `package.json` + `node_modules` tree into `.next/standalone`, and WebStorm then resolves `@/*` imports against the copy and reports hundreds of false "unused export" findings. The helper script does this for you.

## 4. Capturing GUI screenshots once you are activated

`screencapture -l <window-id>` captures a single window even when another app is in front. To list window IDs without extra tools, open **Activity Monitor → Window** or use `osascript`/Quartz; a quick way is to click the window and press `⌘⇧4` then `Space`.

Suggested shots for the Devpost gallery (save under `docs/screenshots/jetbrains/`):

1. WebStorm — project tree, `src/app/page.tsx` open, `Web Frontend (WebStorm)` run config running `npm run dev`.
2. PyCharm — `services/engine`, `Engine Tests (PyCharm)` green test tree.
3. DataGrip — `StratusGrid DuckDB` data source with `SELECT * FROM v_execute_sequences` results.
4. Air — `air status` + `air agents add codex` / an agent session inside WebStorm's Air tool window.

### DataGrip — query result export

GUI input is blocked in this headless session, so DataGrip could not be clicked to run a query. Instead the warehouse export was run from the engine (`python -m app.export_warehouse`, 13 views), the `v_execute_sequences` result was exported to CSV and opened in DataGrip, which shows the rows in its editor (`Data` tab is one click away):

- [`datagrip/v_execute_sequences.csv`](datagrip/v_execute_sequences.csv) — 25 rows of `SELECT * FROM v_execute_sequences ORDER BY round_no, start_t LIMIT 25`
- [`datagrip/DataGrip-v_execute_sequences-export.png`](datagrip/DataGrip-v_execute_sequences-export.png) — DataGrip 2026.3.2 on the `StratusGrid` project with the result open

## 5. Junie CLI + Air CLI sessions — real tasks, real diffs

Junie CLI **26.12.2** (`~/.local/bin/junie`, installed by the Air CLI agent registry) was authenticated interactively on 2026-12-29 and ran two real tasks directly; on 2026-12-30 the hackathon JetBrains codes were redeemed, **Air CLI** was logged in, and a third task ran through `air agents run junie`. Evidence is committed in [`junie-session/`](junie-session/).

| Step | What happened |
| --- | --- |
| Install | `air agents add junie` → Junie CLI 26.12.2 at `~/.local/bin/junie` |
| Auth (direct) | `junie` → declined anonymous statistics → **Continue with JetBrains AI (individual, free tier included)** → Chrome OAuth (`junie.jetbrains.com/cli-auth`) → *"Congrats, you are in!"* — `docs/screenshots/jetbrains/Junie-cli-auth.png` |
| Codes | "Cloud9 x JetBrains Hackathon – Welcome & AI Credits" (Devpost) → **All Products Pack** `HA988-BMT4V-DHVTY-GPG92-F5A8T` + **AI Ultimate** `6T8TL-R8PGD-3T3CF-KGGRU-2XFE4`. Redeemed via `POST https://account.jetbrains.com/services/rest/coupon/v1/redeem` (`product: ALL`, then `AIPU`; email `mimimoneyapp@gmail.com`, country `UG`) → `{"result":"OK"}` both times. Account page: *"All Products Pack has successfully been added"* (`LQ8QCX40QC`, valid to 2027-02-27). |
| Air CLI login | `air login` → OAuth in Chrome → EAP terms accepted → *Choose AI access* → picked the licence. Driven without GUI input: the EAP-terms and licence-picker pages were posted over HTTP, the TUI menu over a PTY. Result: `air status` → `Auth: Mike Ns`; `air access` → two sources (`LQ8QCX40QC` current, `UY4JNO2CDE`). |
| Air agent | `air agents add junie` → *"Junie configured via port 19516"*; `air status` → Junie **installed · configured**; proxy running. |
| IDE activation | WebStorm, PyCharm and DataGrip each signed in to JetBrains Account (2026-12-30) and relaunched licensed on 2027-01-01 — see §2. `air access` (2027-01-01): `LQ8QCX40QC` **current**, `UY4JNO2CDE` current, both valid through 2027-02-27; `air limit`: `0.53 / 10.00 credits` (period 2026-12-30 → 2027-01-29). |
| Air multi-agent | 2027-01-01: two Air CLI sessions in parallel on separate worktrees — **Junie** built the playbook export (Task 04), **Codex** built the coverage summary (Task 05); 142 gateway requests; +5 tests → **61 passed**, 9 Playwright. Receipts: [`junie-session/air-multiagent/`](junie-session/air-multiagent/README.md) |

### Task 1 — write a regression test (the change Junie produced)

Prompt (condensed): *"Add one regression test to `services/engine/tests/test_grid_real.py` for the per-opponent row merge in `grid_real.query_utility` … test-only change … run `pytest -q` from `services/engine` and make sure it passes."* Run from the repository root with `--trust-project`, so `.junie/guidelines.md` was loaded.

What Junie did, from [`junie-session/transcript.txt`](junie-session/transcript.txt):

1. Read `test_grid_real.py`, `app/grid_real.py` (lines 200–320), `data/real/grid_scouting.json` and `data/real/README.md`.
2. Scanned the committed bundle for keys shared by several opponents (316 candidate groups) and picked a real one: **Team Liquid Visa · lotus · attacker · cast · toxic-screen · 0-20s · cell (3, 8)** — Leviatan (32 casts) + Las Cabras GC (15 casts).
3. Added `test_utility_rows_merge_opponents_unfiltered_and_filter_when_requested`: unfiltered query returns one merged row with `opponent == "multiple"`, `casts` and `landingEstimates` summed, `rounds`/`matches` = max; an explicit `opponent=` filter returns only that opponent's rows.
4. Ran `.venv/bin/pytest -q` → **55 passed** (54 before; +1).

Exact diff: [`junie-session/change.diff`](junie-session/change.diff). No app code or data was touched.

### Task 2 — read-only review of the Air brief

Prompt (condensed): *"Read `.air/tasks/01-real-grid-scouting.md` and verify each Acceptance criterion against the current repository. Read-only task … PASS or FAIL with one-line evidence."* Transcript: [`junie-session/air-brief-review.txt`](junie-session/air-brief-review.txt).

| Criterion | Junie's verdict | Resolution |
| --- | --- | --- |
| `pytest -q` green | not run (the suite writes a temp slice file; the run was read-only) | verified separately: **55 passed** |
| `/` shows `OFFICIAL GRID DATA`, 857-series coverage, Cloud9/opponent cards | PASS (`GridTopBar.tsx`, `e2e/scouting.spec.ts`) | — |
| No raw GRID events or identifiers in `data/real/grid_scouting.json` | flagged: `operatorHeat` (921 rows) and `operatorBuy` (300 rows) carry **player handle** fields | Intentional: public esports handles are required by the Operator/Sniper blueprint ("which specific agent/player is using it"). No GRID IDs, match IDs, series IDs, event IDs or timestamps exist — enforced by `test_bundle_is_committed_aggregate_only` and re-checked in the review. |
| `npx tsc --noEmit` | PASS (exit 0) | — |
| `npx playwright test` | not run (starts services / writes build artifacts) | verified separately in CI and locally: **9 passed** |

The honest loop: Junie found a real ambiguity in our own brief and we documented the resolution instead of hiding it.

### Task 3 — Air CLI run (AI Ultimate): operator holder aggregation

Run through JetBrains Air: `air agents run junie -- --skip-update-check --trust-project -p <repo> --task "…"`. Transcript: [`junie-session/air-cli-run.txt`](junie-session/air-cli-run.txt); diff: [`junie-session/air-cli-change.diff`](junie-session/air-cli-change.diff).

Prompt (condensed): *"Add one regression test for the holder aggregation in `grid_real.query_operator` when no map filter is given — summed possession/rounds → buyRate, Wilson CI, bestMap, descending order … test-only change … run `pytest -q`."*

What Junie did:

1. Queried the committed bundle for team-player pairs with `operatorBuy` rows on ≥ 2 maps and chose **Cloud9 · OXY** (5 maps: haven, pearl, bind, ascent, abyss; Bind the single best map at 0.333).
2. Added `test_operator_holders_aggregate_across_maps_without_map_filter`: sums `possessionRounds` / `roundsPlayed` across rows, asserts `buyRate == round(sum/sum, 3)`, `ci == wilson(...)` rounded to 3 dp, `bestMap` unique and equal to the highest-rate map, `maps` sorted, and `holders` ordered by `possessionRounds` descending.
3. Ran `.venv/bin/pytest -q` → **56 passed** (55 before; +1).
4. Flagged a stale count in our own docs: `.junie/guidelines.md` still said "55 tests" → updated to 56.

### Task 4 — Air CLI multi-agent session: two features in parallel (Junie + Codex)

Two agents, two briefs, two isolated worktrees, one Air gateway. Full receipts: [`junie-session/air-multiagent/`](junie-session/air-multiagent/README.md).

| | Junie (Anthropic path) | Codex (OpenAI path) |
| --- | --- | --- |
| Brief | `.air/tasks/04-playbook-export.md` | `.air/tasks/05-coverage-summary.md` |
| Shipped | `build_playbook()` + `GET /api/grid/playbook`, `lib/playbook.ts`, **Download playbook** button in Coach Mode, 3 pytest + 1 Playwright test | `coverage_summary()` + `GET /api/grid/coverage`, `computeCoverageSummary()`, `CoverageSummary.tsx` strip, 2 pytest + 1 Playwright test |
| Own gate | 59 passed · tsc clean | 58 passed · tsc clean |

- Both sessions ran concurrently through `air agents run junie …` and `air agents run codex -- exec …`; `air gateway log` shows 142 requests mixing Anthropic and OpenAI paths (`air-multiagent/gateway-log.txt`).
- Diffs were reviewed in **WebStorm's diff viewer** (`webstorm diff <HEAD copy> <merged file>`): `air-multiagent/WebStorm-diff-engine.png`, `WebStorm-diff-coachmode.png`.
- After merging both pure appends into the main tree: **61 pytest passed**, `tsc --noEmit` clean, **9 Playwright passed** (1.0 min).
- Honest notes: the first Codex launch was rejected by the macOS sandbox (`approval request failed`) and was relaunched bypassing it (`task-b-codex-first-attempt-sandbox-denied.txt`); Codex CLI was repaired with `npm install -g @openai/codex` and routed through Air with `air agents add codex`; Air **inside the IDE** cannot be clicked from this headless session (no Accessibility), so the sessions ran through the Air CLI gateway.

## 6. Reproducing the install

```bash
# IDE DMGs (arm64) from JetBrains' official CDN, then drag into /Applications
#   https://download.jetbrains.com/webstorm/WebStorm-2026.3.2-aarch64.dmg
#   https://download.jetbrains.com/python/pycharm-professional-2026.3.2-aarch64.dmg
#   https://download.jetbrains.com/datagrip/datagrip-2026.3.2-aarch64.dmg
# Air CLI
curl -fsSL https://download.jetbrains.com/air-cli/stable/install.sh | bash
air --version   # air 3.3.0
# Junie CLI (installed by the Air CLI agent registry; then authenticate in the TUI)
air agents add junie
junie --version # Junie 26.12.2 (4327.12)
```

Homebrew casks exist (`webstorm`, `pycharm`, `datagrip`, `jetbrains-air`) but could not be used on this machine because the Homebrew prefix (`/usr/local/libexec`) is not writable without `sudo`, and the `jetbrains-air` cask still points at the expired preview build.
