import type { HealthInfo, ReviewerAction, RunMode, RunSnapshot, ScenarioInfo } from "../types";
import { normalizeSnapshot } from "./format";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const ctrl = new AbortController();
  const timeout = window.setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 20_000);
  try {
    const res = await fetch(path, { ...init, signal: init?.signal ?? ctrl.signal });
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`;
      try {
        const body = await res.json();
        msg = (body && (body.detail || body.message || body.error)) ?? msg;
        if (typeof msg !== "string") msg = JSON.stringify(msg);
      } catch {
        /* non-JSON error body */
      }
      throw new ApiError(msg, res.status);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error).name === "AbortError") throw new ApiError("Permintaan ke server melewati batas waktu.", 0);
    throw new ApiError("Server verifikasi tidak dapat dihubungi.", 0);
  } finally {
    window.clearTimeout(timeout);
  }
}

export const api = {
  health: () => request<HealthInfo>("/api/health", { timeoutMs: 5000 }),

  scenarios: async (): Promise<ScenarioInfo[]> => {
    const res = await request<{ scenarios: ScenarioInfo[] } | ScenarioInfo[]>("/api/scenarios", { timeoutMs: 6000 });
    return Array.isArray(res) ? res : res.scenarios ?? [];
  },

  startRun: (scenarioId: string, mode: RunMode) =>
    request<{ run_id: string; status: string }>("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario_id: scenarioId, mode, use_cache_fallback: true }),
    }),

  uploadRun: (files: File[], profileId = "UC001-v1") => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f, f.name));
    fd.append("profile_id", profileId);
    return request<{ run_id: string; status: string }>("/api/runs/upload", {
      method: "POST",
      body: fd,
      timeoutMs: 120_000,
    });
  },

  getRun: async (runId: string): Promise<RunSnapshot> => {
    const raw = await request<unknown>(`/api/runs/${encodeURIComponent(runId)}`, { timeoutMs: 10_000 });
    return normalizeSnapshot(raw);
  },

  review: async (
    runId: string,
    body: { reviewer_name: string; decision: string; note: string; cited_evidence_ids: string[] },
  ): Promise<ReviewerAction[]> => {
    const res = await request<ReviewerAction[] | { reviewer_actions: ReviewerAction[] }>(
      `/api/runs/${encodeURIComponent(runId)}/review`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    );
    return Array.isArray(res) ? res : res.reviewer_actions ?? [];
  },

  eventsUrl: (runId: string) => `/api/runs/${encodeURIComponent(runId)}/events`,
};

/** URL `?run=<id>` persistence so a browser refresh restores the active run. */
export function readRunFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get("run");
}

export function writeRunToUrl(runId: string | null) {
  const url = new URL(window.location.href);
  if (runId) url.searchParams.set("run", runId);
  else url.searchParams.delete("run");
  window.history.replaceState(null, "", url.toString());
}
