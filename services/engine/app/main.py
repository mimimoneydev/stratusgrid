"""StratusGrid FastAPI analytics microservice.

Run locally:
    uvicorn app.main:app --reload --port 8000
"""

from __future__ import annotations

import io
import os
import re
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import duckdb
from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import __version__
from .ai_analyst import GroundedAnalyst
from .analytics import evaluate_counter_strat
from .generator import MATCH_SPECS, generate_match_events
from .grid_real import (
    build_playbook as grid_build_playbook,
    coverage_summary as grid_coverage_summary,
    get_insights as grid_get_insights,
    get_overview as grid_get_overview,
    get_scouting_bundle as grid_get_scouting_bundle,
    grid_analyst_query,
    query_operator as grid_query_operator,
    query_utility as grid_query_utility,
)
from .ingest import CompiledMatch, IngestError, compile_jsonl, compile_records
from .models import (
    AnalystQueryRequest,
    AnalystResponse,
    CounterStratRequest,
    CounterStratResponse,
    GridAnalystRequest,
    GridAnalystResponse,
    HealthResponse,
    MatchListItem,
    MatchPayload,
    UploadResponse,
)

ENGINE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = ENGINE_DIR.parent.parent
SAMPLE_DIR = Path(os.getenv("STRATUSGRID_SAMPLE_DIR", str(REPO_ROOT / "data" / "samples")))
MAX_UPLOAD_BYTES = int(os.getenv("STRATUSGRID_MAX_UPLOAD_MB", "60")) * 1024 * 1024
MAX_DECOMPRESSED_BYTES = int(os.getenv("STRATUSGRID_MAX_DECOMPRESSED_MB", "300")) * 1024 * 1024
SAMPLE_FILES: dict[str, str] = {
    "citadel": "c9_scrim_citadel_grid.jsonl",
    "c9_scrim_citadel": "c9_scrim_citadel_grid.jsonl",
}


class MatchRegistry:
    """Thread-safe in-memory registry of compiled matches."""

    def __init__(self) -> None:
        self._matches: dict[str, CompiledMatch] = {}
        self._order: list[str] = []
        self._lock = threading.Lock()
        self.load_seconds = 0.0

    def add(self, compiled: CompiledMatch) -> None:
        with self._lock:
            mid = compiled.payload.match.id
            if mid not in self._matches:
                self._order.append(mid)
            self._matches[mid] = compiled

    def unique_id(self, base: str) -> str:
        base = base.strip() or "uploaded-match"
        with self._lock:
            if base not in self._matches:
                return base
            i = 2
            while f"{base}-{i}" in self._matches:
                i += 1
            return f"{base}-{i}"

    def get(self, match_id: str) -> CompiledMatch:
        with self._lock:
            item = self._matches.get(match_id)
        if item is None:
            raise KeyError(match_id)
        return item

    def ids(self) -> list[str]:
        with self._lock:
            return list(self._order)

    def all(self) -> list[CompiledMatch]:
        with self._lock:
            return [self._matches[mid] for mid in self._order]

    def total_events(self) -> int:
        return sum(m.payload.match.event_count for m in self.all())

    def list_items(self) -> list[MatchListItem]:
        return [self._list_item(m) for m in self.all()]

    def _list_item(self, compiled: CompiledMatch) -> MatchListItem:
        p = compiled.payload
        opp = next((t for t in p.match.teams if t.id == p.match.opponent_team_id), None)
        top_rows = compiled.warehouse.rows(
            """
            SELECT name, COUNT(*) AS times
            FROM sequences
            WHERE side = 'attack' AND team_id = ? AND phase = 'execute'
            GROUP BY name ORDER BY times DESC LIMIT 1
            """,
            [p.match.opponent_team_id],
        )
        return MatchListItem(
            id=p.match.id,
            map_id=p.match.map_id,
            map_name=p.match.map_name,
            opponent_name=opp.name if opp else p.match.opponent_team_id,
            opponent_short=opp.short_name if opp else p.match.opponent_team_id.upper(),
            score_c9=p.match.score_c9,
            score_opp=p.match.score_opp,
            rounds=p.match.round_count,
            source=p.match.source,
            source_label=p.match.source_label,
            date=p.match.date,
            tournament=p.match.tournament,
            event_count=p.match.event_count,
            c9_attack_win_rate=p.summary.c9_attack_win_rate,
            c9_defense_win_rate=p.summary.c9_defense_win_rate,
            top_execute_name=str(top_rows[0]["name"]) if top_rows else None,
            top_execute_rounds=int(top_rows[0]["times"]) if top_rows else 0,
        )


registry = MatchRegistry()
_loaded = False
_load_lock = threading.Lock()


def load_default_matches(force: bool = False) -> None:
    """Generate + ingest the three deterministic 24-round pro scrims."""
    global _loaded
    with _load_lock:
        if _loaded and not force:
            return
        started = time.perf_counter()
        for spec in MATCH_SPECS:
            raw_events = generate_match_events(spec)
            compiled = compile_records(raw_events, match_id_override=spec["id"], source="simulated")
            registry.add(compiled)
        registry.load_seconds = round(time.perf_counter() - started, 2)
        _loaded = True


def ensure_loaded() -> None:
    if not _loaded:
        load_default_matches()


@asynccontextmanager
async def lifespan(app: FastAPI):
    load_default_matches()
    yield


app = FastAPI(
    title="StratusGrid Tactical Analytics Engine",
    version=__version__,
    description=(
        "High-Altitude Tactical Telemetry & Counter-Strat Engine. "
        "Deterministic 24-round pro scrims, GRID JSONL ingestion, DuckDB analytics, "
        "4s/220px utility clustering, sightline matrices, rotation velocity profiling, "
        "interactive counter-strat evaluation and a grounded AI analyst."
    ),
    lifespan=lifespan,
)

_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins or ["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(IngestError)
async def ingest_error_handler(_: Request, exc: IngestError) -> JSONResponse:
    return JSONResponse(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, content={"detail": str(exc)})


def _get_match_or_404(match_id: str) -> CompiledMatch:
    ensure_loaded()
    try:
        return registry.get(match_id)
    except KeyError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Match '{match_id}' was not found. Call GET /api/matches for available ids.",
        ) from None


# ---------------------------------------------------------------------------
# Meta
# ---------------------------------------------------------------------------


@app.get("/", include_in_schema=False)
def root() -> dict[str, Any]:
    return {
        "service": "StratusGrid Tactical Analytics Engine",
        "version": __version__,
        "docs": "/docs",
        "health": "/api/health",
        "matches": "/api/matches",
    }


@app.get("/api/health", response_model=HealthResponse)
def health() -> HealthResponse:
    ensure_loaded()
    return HealthResponse(
        status="ok",
        service="stratusgrid-engine",
        version=__version__,
        matches_loaded=len(registry.ids()),
        total_events=registry.total_events(),
        duckdb_version=duckdb.__version__,
        llm_configured=bool(os.getenv("OPENAI_API_KEY")),
        maps=[m.payload.map.name for m in registry.all()],
    )


@app.get("/api/matches", response_model=list[MatchListItem])
def list_matches() -> list[MatchListItem]:
    ensure_loaded()
    return registry.list_items()


@app.get("/api/matches/{match_id}", response_model=MatchPayload)
def get_match(match_id: str) -> MatchPayload:
    return _get_match_or_404(match_id).payload


# ---------------------------------------------------------------------------
# GRID JSONL ingestion
# ---------------------------------------------------------------------------


def _upload_response(compiled: CompiledMatch) -> UploadResponse:
    return UploadResponse(
        match=registry._list_item(compiled),
        ingested_events=compiled.ingested_events,
        normalized_frames=compiled.normalized_frames,
        warnings=compiled.warnings,
    )


@app.post("/api/matches/upload", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_match(request: Request) -> UploadResponse:
    """Ingest a GRID JSONL upload (multipart `file` field or raw JSONL body)."""
    ensure_loaded()
    content_type = request.headers.get("content-type", "")
    data: bytes = b""
    filename = "upload.jsonl"
    try:
        if content_type.startswith("multipart/form-data"):
            form = await request.form()
            upload = form.get("file")
            if upload is None:
                raise HTTPException(status_code=422, detail="Multipart upload must include a `file` field.")
            if hasattr(upload, "read"):
                data = await upload.read()  # type: ignore[union-attr]
                filename = getattr(upload, "filename", filename) or filename
            else:
                data = str(upload).encode("utf-8")
        else:
            data = await request.body()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read upload: {exc}") from exc

    if not data:
        raise HTTPException(status_code=422, detail="The uploaded file is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Upload is {len(data) / (1024 * 1024):.1f} MB; the limit is {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )

    # Transparently decompress zstd-compressed GRID feeds (.jsonl.zst / .zst).
    is_zstd = data[:4] == b"\x28\xb5\x2f\xfd" or filename.lower().endswith((".zst", ".zstd"))
    if is_zstd:
        try:
            import zstandard

            chunks: list[bytes] = []
            total = 0
            with zstandard.ZstdDecompressor().stream_reader(io.BytesIO(data)) as reader:
                while True:
                    chunk = reader.read(1024 * 1024)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_DECOMPRESSED_BYTES:
                        raise HTTPException(
                            status_code=413,
                            detail=f"Decompressed feed exceeds the {MAX_DECOMPRESSED_BYTES // (1024 * 1024)} MB safety limit.",
                        )
                    chunks.append(chunk)
            data = b"".join(chunks)
            filename = re.sub(r"\.(zst|zstd)$", "", filename, flags=re.IGNORECASE)
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=422, detail=f"Could not decompress zstd upload: {exc}") from exc

    # First pass to learn the embedded match id, then ensure uniqueness.
    try:
        from .ingest import parse_jsonl

        parse_jsonl(data)  # validation pass; compile_jsonl parses again with normalisation
        probe = compile_jsonl(data)
        base_id = probe.payload.match.id
        unique = registry.unique_id(base_id)
        compiled = probe if unique == base_id else compile_jsonl(data, match_id_override=unique)
    except IngestError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Could not ingest telemetry: {type(exc).__name__}: {exc}") from exc

    if not compiled.payload.match.source_label:
        compiled.payload.match.source_label = f"Uploaded · {filename}"
    compiled.payload.match.source = "uploaded"
    registry.add(compiled)
    return _upload_response(compiled)


@app.get("/api/samples")
def list_samples() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for sample_id, filename in SAMPLE_FILES.items():
        path = SAMPLE_DIR / filename
        if path.exists():
            out.append(
                {
                    "id": sample_id,
                    "filename": filename,
                    "size_bytes": path.stat().st_size,
                    "label": "Cloud9 scrim block · Citadel · 24 rounds",
                }
            )
    return out


@app.post("/api/samples/{sample_id}/import", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
def import_sample(sample_id: str) -> UploadResponse:
    """Import the bundled GRID JSONL sample through the exact upload pipeline."""
    ensure_loaded()
    filename = SAMPLE_FILES.get(sample_id.strip().lower())
    if not filename:
        raise HTTPException(status_code=404, detail=f"Unknown sample '{sample_id}'. Available: {sorted(set(SAMPLE_FILES))}")
    path = SAMPLE_DIR / filename
    if not path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"Bundled sample {filename} is missing. Regenerate it with `python -m app.export_sample`.",
        )
    try:
        compiled = compile_jsonl(path.read_bytes())
    except IngestError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    unique = registry.unique_id(compiled.payload.match.id)
    if unique != compiled.payload.match.id:
        compiled = compile_jsonl(path.read_bytes(), match_id_override=unique)
    compiled.payload.match.source = "uploaded"
    compiled.payload.match.source_label = "Uploaded GRID JSONL sample · Citadel"
    registry.add(compiled)
    return _upload_response(compiled)


# ---------------------------------------------------------------------------
# Real GRID aggregate scouting (official hackathon starter corpus)
# ---------------------------------------------------------------------------


@app.get("/api/grid/overview")
def grid_overview() -> dict[str, Any]:
    return grid_get_overview()


@app.get("/api/grid/scouting")
def grid_scouting() -> dict[str, Any]:
    return grid_get_scouting_bundle()


@app.get("/api/grid/utility")
def grid_utility(
    team: str | None = None,
    opponent: str | None = None,
    map: str | None = None,
    side: str | None = None,
    category: str | None = None,
    ability: str | None = None,
    bucket: str | None = None,
    agent: str | None = None,
    kind: str = "cast",
) -> dict[str, Any]:
    return grid_query_utility(team=team, opponent=opponent, map_name=map, side=side, category=category, ability=ability, bucket=bucket, agent=agent, kind=kind)


@app.get("/api/grid/operator")
def grid_operator(
    team: str | None = None,
    opponent: str | None = None,
    map: str | None = None,
    side: str | None = None,
    player: str | None = None,
    bucket: str | None = None,
) -> dict[str, Any]:
    return grid_query_operator(team=team, opponent=opponent, map_name=map, side=side, player=player, bucket=bucket)


@app.get("/api/grid/insights")
def grid_insights(team: str | None = None, map: str | None = None, scope: str | None = None, limit: int = 8) -> dict[str, Any]:
    return grid_get_insights(team=team, map_name=map, scope=scope, limit=max(1, min(limit, 24)))


@app.get("/api/grid/playbook")
def grid_playbook(team: str, map: str | None = None) -> dict[str, Any]:
    return grid_build_playbook(team=team, map_name=map)


@app.get("/api/grid/coverage")
def grid_coverage() -> dict[str, Any]:
    return grid_coverage_summary()


@app.post("/api/grid/analyst/query", response_model=GridAnalystResponse)
def grid_analyst(request: GridAnalystRequest) -> GridAnalystResponse:
    return GridAnalystResponse(**grid_analyst_query(request.question, team=request.team, map_name=request.map))


# ---------------------------------------------------------------------------
# Counter-strat & grounded analyst
# ---------------------------------------------------------------------------


@app.post("/api/counter-strat", response_model=CounterStratResponse)
def counter_strat(request: CounterStratRequest) -> CounterStratResponse:
    compiled = _get_match_or_404(request.match_id)
    try:
        return evaluate_counter_strat(compiled.payload, request)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Counter-strat evaluation failed: {exc}") from exc


@app.post("/api/analyst/query", response_model=AnalystResponse)
def analyst_query(request: AnalystQueryRequest) -> AnalystResponse:
    compiled = _get_match_or_404(request.match_id)
    try:
        return GroundedAnalyst(compiled.warehouse).query(request)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Analyst query failed: {exc}") from exc
