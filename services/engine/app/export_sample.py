"""Regenerate the bundled GRID-style JSONL sample.

Usage (from services/engine):
    python -m app.export_sample
"""

from __future__ import annotations

import json
from pathlib import Path

from .generator import MATCH_SPECS, generate_match_events

REPO_ROOT = Path(__file__).resolve().parents[3]


def export_citadel_sample(output: Path | None = None) -> Path:
    spec = next(s for s in MATCH_SPECS if s["id"] == "c9-vs-neb-citadel")
    events = generate_match_events(spec)
    out = output or (REPO_ROOT / "data" / "samples" / "c9_scrim_citadel_grid.jsonl")
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8") as fh:
        for event in events:
            fh.write(json.dumps(event, separators=(",", ":"), ensure_ascii=False) + "\n")
    return out


if __name__ == "__main__":
    path = export_citadel_sample()
    size_mb = path.stat().st_size / (1024 * 1024)
    print(f"Wrote {path} ({size_mb:.2f} MB)")
