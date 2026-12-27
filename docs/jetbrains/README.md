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
- `air status` → `Auth: not connected`, `Proxy: stopped`, `Version: 3.3.0`, `Track: stable`; supported agents listed: Junie, Claude Agent, Codex (detected, not configured), Antigravity, Pi, GitHub Copilot. `air login` is interactive and needs a JetBrains account.

### Plugins

| Plugin | Version | Where |
| --- | --- | --- |
| **Air** (`com.intellij.air`) | bundled with each IDE: `263.9005.87` (WebStorm), `263.9005.85` (PyCharm), `263.9005.88` (DataGrip) | `/Applications/<IDE>.app/Contents/plugins/air-plugin` |
| **Junie** (`org.jetbrains.junie`, `ej`) | `ej-263.2144.30` (Marketplace build for 263.*) | `Contents/plugins/ej` in WebStorm and PyCharm; user plugins dir `~/Library/Application Support/JetBrains/DataGrip2026.3/plugins/ej` for DataGrip |

> A note for anyone repeating this: do **not** overwrite the bundled `air-plugin` with the Marketplace zip. The Marketplace archive is missing classes that the IDE-bundled plugin provides (`AirProcessPlacementKt`), and PyCharm logs `NoClassDefFoundError` at startup. Each IDE's bundled Air plugin is already the right build.

## 2. First-run state (needs one human interaction per IDE)

macOS blocks synthetic mouse/keyboard input for this session (no Accessibility permission), so the legal and security dialogs were **not** clicked on your behalf. Each IDE was launched with the StratusGrid project and captured by window ID (`screencapture -l`):

| IDE | Current state | Screenshot | What you need to click |
| --- | --- | --- | --- |
| **WebStorm** | Project **opened** (`StratusGrid`, README tab, the committed `Web E2E (WebStorm)` run configuration is already loaded in the toolbar). Activation dialog open. | `docs/screenshots/jetbrains/WebStorm-project.png`, `WebStorm-first-run.png` | **Manage Licenses** → choose **Non-commercial use** (free), **Start trial**, or **Log in to JetBrains Account**. |
| **PyCharm** | `Trust and Open Project 'StratusGrid'?` prompt | `docs/screenshots/jetbrains/PyCharm-first-run.png` | **Trust Project**, then activate (same options as WebStorm). |
| **DataGrip** | `Trust and Open Project 'StratusGrid'?` prompt | `docs/screenshots/jetbrains/DataGrip-first-run.png` | **Trust Project**, then activate. |

After you click through once, the committed run configurations work as-is:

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

Fixes driven by the first inspection pass (all re-verified with `pytest` 54 passed, `tsc --noEmit`, `next build`, Playwright 7 passed):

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

## 5. Reproducing the install

```bash
# IDE DMGs (arm64) from JetBrains' official CDN, then drag into /Applications
#   https://download.jetbrains.com/webstorm/WebStorm-2026.3.2-aarch64.dmg
#   https://download.jetbrains.com/python/pycharm-professional-2026.3.2-aarch64.dmg
#   https://download.jetbrains.com/datagrip/datagrip-2026.3.2-aarch64.dmg
# Air CLI
curl -fsSL https://download.jetbrains.com/air-cli/stable/install.sh | bash
air --version   # air 3.3.0
```

Homebrew casks exist (`webstorm`, `pycharm`, `datagrip`, `jetbrains-air`) but could not be used on this machine because the Homebrew prefix (`/usr/local/libexec`) is not writable without `sudo`, and the `jetbrains-air` cask still points at the expired preview build.
