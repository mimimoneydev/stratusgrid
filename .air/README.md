# JetBrains Air — task briefs

This folder holds the self-contained task briefs used for agentic work on StratusGrid in **JetBrains Air** (and the equivalent Junie sessions inside WebStorm / PyCharm). Each brief names the files the agent owns, the acceptance checks it must run, and the guardrails it must not break. They are committed so the workflow is inspectable and reproducible.

## How the project is split across JetBrains tools

| Tool | What it owns | Entry point |
| --- | --- | --- |
| **JetBrains Air** | Multi-step agent tasks that touch both apps: real-GRID scouting room, ETL rebuilds, docs | `.air/tasks/*.md` |
| **WebStorm** | `apps/web` — Next.js 15 App Router, React-Konva war room, Tailwind, Playwright e2e | `.idea/runConfigurations/Web_Frontend__WebStorm_.xml`, `Web_E2E__WebStorm_.xml` |
| **PyCharm** | `services/engine` — FastAPI, DuckDB warehouse, spatial analytics, pytest | `.idea/runConfigurations/Analytics_Engine__PyCharm_.xml`, `Engine_Tests__PyCharm_.xml` |
| **DataGrip** | `services/engine/sql/tactical_views.sql` + `data/warehouse/stratusgrid.duckdb` | `.idea/dataSources.xml`, `.idea/sqldialects.xml` |
| **Junie** | Applies `.junie/guidelines.md` on every edit and verification gate | `.junie/guidelines.md` |

## Local toolchain (verified on the build machine)

WebStorm 2026.3.2, PyCharm 2026.3.2, DataGrip 2026.3.2 (arm64), Air CLI 3.3.0, Junie CLI 26.12.2 (free Junie Lite tier, authenticated) and the Junie plugin are installed. `air login` is currently refused at account level (`no AI access sources`), so these briefs are executed by Junie CLI — see [`docs/jetbrains/README.md`](../docs/jetbrains/README.md) §5. Headless inspections and DataGrip's warehouse export work before any GUI login:

```bash
scripts/jetbrains/inspect.sh              # WebStorm (apps/web) + PyCharm (services/engine) → docs/jetbrains/inspections/
cd services/engine && python -m app.export_warehouse
```

Activation / project-trust dialogs and the current state of each IDE are documented in [`docs/jetbrains/README.md`](../docs/jetbrains/README.md).

## DataGrip quick check

```bash
cd services/engine && python -m app.export_warehouse     # writes data/warehouse/stratusgrid.duckdb
```

Open the `StratusGrid DuckDB` data source in DataGrip, then run for example:

```sql
SELECT * FROM v_execute_sequences ORDER BY round_no, start_t LIMIT 20;
SELECT * FROM v_sniper_kills ORDER BY distance DESC LIMIT 20;
SELECT * FROM v_rotation_profiles ORDER BY over_rotation_rate_pct DESC;
```

## Rules every Air task follows

1. Read `.junie/guidelines.md` first; it is the source of truth for IP compliance, coordinate contracts and analytics thresholds.
2. Never commit raw GRID events or player/match identifiers — only aggregates from `python -m app.etl_grid`.
3. Run the verification gate from `.junie/guidelines.md` §8 before reporting done.
4. Update `README.md` when commands, routes or endpoints change.
