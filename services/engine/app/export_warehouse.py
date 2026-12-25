"""Materialise the DuckDB tactical warehouse to a file for DataGrip.

The FastAPI service keeps its warehouse in memory for speed. This script
exports the same base tables and DataGrip-compatible views to
``data/warehouse/stratusgrid.duckdb`` so you can attach the file in DataGrip
(``.idea/dataSources.xml`` already points at it), run ``sql/tactical_views.sql``
and explore the generated Citadel scrim with SQL.

Usage (from ``services/engine``)::

    python -m app.export_warehouse
"""

from __future__ import annotations

import time
from pathlib import Path

import duckdb

from .generator import MATCH_SPECS, generate_match_events
from .ingest import compile_records

REPO_ROOT = Path(__file__).resolve().parents[3]
OUT_PATH = REPO_ROOT / "data" / "warehouse" / "stratusgrid.duckdb"
VIEWS_SQL = Path(__file__).resolve().parent.parent / "sql" / "tactical_views.sql"

TABLES = [
    "players",
    "rounds",
    "utility_casts",
    "kills",
    "plants",
    "sequences",
    "player_frames",
    "rotation_events",
    "rotation_profiles",
]


def export_warehouse(output: Path | None = None) -> Path:
    out = output or OUT_PATH
    out.parent.mkdir(parents=True, exist_ok=True)
    for suffix in ("", ".wal"):
        candidate = Path(str(out) + suffix)
        if candidate.exists():
            candidate.unlink()

    spec = next(s for s in MATCH_SPECS if s["id"] == "c9-vs-neb-citadel")
    compiled = compile_records(generate_match_events(spec), match_id_override=spec["id"], source="simulated")
    wh = compiled.warehouse

    file_con = duckdb.connect(str(out))
    for table in TABLES:
        df = wh.con.execute(f"SELECT * FROM {table}").df()
        file_con.register("_tmp_df", df)
        file_con.execute(f"CREATE OR REPLACE TABLE {table} AS SELECT * FROM _tmp_df")
        file_con.unregister("_tmp_df")
    file_con.execute(VIEWS_SQL.read_text(encoding="utf-8"))
    views = [r[0] for r in file_con.execute("SELECT view_name FROM duckdb_views() WHERE NOT internal ORDER BY view_name").fetchall()]
    counts = {t: int(file_con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]) for t in TABLES}
    file_con.close()
    wh.con.close()
    print(f"Wrote {out} ({out.stat().st_size / 1024:.0f} KB)")
    print("Tables:", ", ".join(f"{t}={n}" for t, n in counts.items()))
    print("Views:", ", ".join(views))
    return out


if __name__ == "__main__":
    t0 = time.time()
    export_warehouse()
    print(f"Done in {time.time() - t0:.1f}s")
