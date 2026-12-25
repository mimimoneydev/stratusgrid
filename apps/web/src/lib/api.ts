import type {
  AnalystResponse,
  CounterStratResponse,
  CounterUtility,
  HealthResponse,
  MatchListItem,
  MatchPayload,
  UploadResponse,
} from "./types";
import type { GridAnalystResponse } from "./gridTypes";

const BASE = (process.env.NEXT_PUBLIC_API_URL || "/engine").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers || {}),
      },
      cache: "no-store",
    });
    if (!res.ok) {
      let detail = `Request failed (${res.status})`;
      try {
        const data = await res.json();
        if (typeof data?.detail === "string") detail = data.detail;
      } catch {
        // keep default
      }
      throw new ApiError(detail, res.status);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError("The analytics engine took too long to respond.", 408);
    }
    throw new ApiError(err instanceof Error ? err.message : "Network request failed", 0);
  } finally {
    clearTimeout(timer);
  }
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/api/health", undefined, 4500);
}

export function getMatches(): Promise<MatchListItem[]> {
  return request<MatchListItem[]>("/api/matches");
}

export function getMatch(matchId: string): Promise<MatchPayload> {
  return request<MatchPayload>(`/api/matches/${encodeURIComponent(matchId)}`, undefined, 20000);
}

export function uploadMatch(file: File): Promise<UploadResponse> {
  const form = new FormData();
  form.append("file", file, file.name);
  return request<UploadResponse>("/api/matches/upload", { method: "POST", body: form }, 150000);
}

export function importSample(sampleId = "citadel"): Promise<UploadResponse> {
  return request<UploadResponse>(`/api/samples/${encodeURIComponent(sampleId)}/import`, { method: "POST" }, 150000);
}

export function queryAnalyst(matchId: string, question: string, roundIds?: number[]): Promise<AnalystResponse> {
  return request<AnalystResponse>(
    "/api/analyst/query",
    {
      method: "POST",
      body: JSON.stringify({ match_id: matchId, question, ...(roundIds && roundIds.length ? { round_ids: roundIds } : {}) }),
    },
    25000,
  );
}

export function evaluateCounterStrat(body: {
  match_id: string;
  utilities: CounterUtility[];
  round_ids?: number[];
  site?: "A" | "B";
}): Promise<CounterStratResponse> {
  return request<CounterStratResponse>("/api/counter-strat", { method: "POST", body: JSON.stringify(body) }, 12000);
}


export function queryGridAnalyst(question: string, team?: string | null, map?: string | null): Promise<GridAnalystResponse> {
  return request<GridAnalystResponse>(
    "/api/grid/analyst/query",
    {
      method: "POST",
      body: JSON.stringify({ question, ...(team ? { team } : {}), ...(map ? { map } : {}) }),
    },
    30000,
  );
}
