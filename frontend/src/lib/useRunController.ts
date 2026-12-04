import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ExecutionOrigin,
  ReviewerAction,
  RunCompleteEvent,
  RunErrorEvent,
  RunMode,
  RunSnapshot,
  StageState,
  StageUpdateEvent,
} from "../types";
import { api, writeRunToUrl } from "./api";
import { defaultStages, normalizeSnapshot } from "./format";
import { simulateMockRun } from "../mock/engine";

export type Phase = "idle" | "starting" | "running" | "completed" | "error";
export type Transport = "sse" | "polling" | "mock" | null;

export type RunSource =
  | { kind: "scenario"; scenarioId: string; mode: RunMode }
  | { kind: "upload"; files: File[] }
  | { kind: "restore"; runId: string };

export interface RunState {
  runId: string | null;
  snapshot: RunSnapshot | null;
  stages: StageState[];
  liveDetail: string;
  liveOrigin: ExecutionOrigin | null;
  phase: Phase;
  errorMessage: string | null;
  canReplay: boolean;
  transport: Transport;
  source: RunSource | null;
  startedAt: number | null;
}

const INITIAL: RunState = {
  runId: null,
  snapshot: null,
  stages: defaultStages(),
  liveDetail: "",
  liveOrigin: null,
  phase: "idle",
  errorMessage: null,
  canReplay: false,
  transport: null,
  source: null,
  startedAt: null,
};

const POLL_MS = 1200;
const MAX_POLL_FAILURES = 6;

function mergeStage(stages: StageState[], ev: StageUpdateEvent): StageState[] {
  return stages.map((s) => {
    if (s.stage === ev.stage) {
      return {
        ...s,
        name: ev.name || s.name,
        status: ev.status,
        detail: ev.detail ?? s.detail,
        elapsed_ms: ev.elapsed_ms ?? s.elapsed_ms,
        subrows: ev.subrows ?? s.subrows,
      };
    }
    // A later stage starting implies earlier pending stages are finished.
    if (s.stage < ev.stage && s.status !== "done" && s.status !== "error" && ev.status !== "error") {
      return { ...s, status: "done" };
    }
    return s;
  });
}

function isTechnicalFailure(s: RunSnapshot): boolean {
  return s.status === "error" || s.verdict === "TEKNIS BELUM SELESAI";
}

export function useRunController(opts: { offline: boolean }) {
  const [state, setState] = useState<RunState>(INITIAL);
  const tokenRef = useRef(0);
  const disposeRef = useRef<(() => void) | null>(null);
  const offlineRef = useRef(opts.offline);
  offlineRef.current = opts.offline;

  const teardown = useCallback(() => {
    disposeRef.current?.();
    disposeRef.current = null;
  }, []);

  useEffect(() => teardown, [teardown]);

  const applySnapshot = useCallback((token: number, snap: RunSnapshot, transport?: Transport) => {
    if (token !== tokenRef.current) return;
    setState((prev) => {
      const terminal = snap.status === "completed" || snap.status === "error";
      const failed = isTechnicalFailure(snap);
      const running = snap.stages.find((s) => s.status === "running");
      return {
        ...prev,
        runId: snap.run_id || prev.runId,
        snapshot: snap,
        stages: snap.stages,
        liveDetail: running?.detail || prev.liveDetail,
        liveOrigin: snap.origin ?? prev.liveOrigin,
        phase: terminal ? (failed ? "error" : "completed") : "running",
        errorMessage: failed ? snap.audit.error_message ?? prev.errorMessage ?? "Verifikasi teknis belum selesai." : null,
        canReplay: failed ? snap.audit.can_replay_cache : prev.canReplay,
        transport: transport ?? prev.transport,
      };
    });
  }, []);

  const failWith = useCallback((token: number, message: string, canReplay: boolean) => {
    if (token !== tokenRef.current) return;
    setState((prev) => ({
      ...prev,
      phase: "error",
      errorMessage: message,
      canReplay,
      stages: prev.stages.map((s) => (s.status === "running" ? { ...s, status: "error" } : s)),
    }));
  }, []);

  /** Snapshot polling — used as the SSE fallback. */
  const startPolling = useCallback(
    (token: number, runId: string) => {
      let failures = 0;
      let stopped = false;
      setState((p) => (token === tokenRef.current ? { ...p, transport: "polling" } : p));
      const tick = async () => {
        if (stopped || token !== tokenRef.current) return;
        try {
          const snap = await api.getRun(runId);
          failures = 0;
          applySnapshot(token, snap, "polling");
          if (snap.status === "completed" || snap.status === "error") {
            stopped = true;
            return;
          }
        } catch (e) {
          failures += 1;
          if (failures >= MAX_POLL_FAILURES) {
            stopped = true;
            failWith(token, `Koneksi ke server terputus: ${(e as Error).message}`, true);
            return;
          }
        }
        timer = window.setTimeout(tick, POLL_MS);
      };
      let timer = window.setTimeout(tick, 150);
      return () => {
        stopped = true;
        window.clearTimeout(timer);
      };
    },
    [applySnapshot, failWith],
  );

  /** Live SSE stream with automatic fallback to snapshot polling. */
  const connect = useCallback(
    (token: number, runId: string) => {
      teardown();
      let finished = false;
      let pollDispose: (() => void) | null = null;
      let es: EventSource | null = null;

      const fallback = () => {
        if (finished || pollDispose || token !== tokenRef.current) return;
        es?.close();
        pollDispose = startPolling(token, runId);
      };

      try {
        es = new EventSource(api.eventsUrl(runId));
        setState((p) => (token === tokenRef.current ? { ...p, transport: "sse" } : p));

        es.addEventListener("stage_update", (e) => {
          if (token !== tokenRef.current) return;
          try {
            const ev = JSON.parse((e as MessageEvent).data) as StageUpdateEvent;
            setState((p) => ({
              ...p,
              phase: p.phase === "completed" ? p.phase : "running",
              stages: mergeStage(p.stages, ev),
              liveDetail: ev.detail || p.liveDetail,
              liveOrigin: ev.origin ?? p.liveOrigin,
            }));
          } catch {
            /* ignore malformed event */
          }
        });

        es.addEventListener("run_complete", (e) => {
          try {
            const ev = JSON.parse((e as MessageEvent).data) as RunCompleteEvent;
            finished = true;
            es?.close();
            if (ev.snapshot) applySnapshot(token, normalizeSnapshot(ev.snapshot), "sse");
            else void api.getRun(runId).then((s) => applySnapshot(token, s, "sse"));
          } catch {
            fallback();
          }
        });

        es.addEventListener("run_error", (e) => {
          try {
            const ev = JSON.parse((e as MessageEvent).data) as RunErrorEvent;
            finished = true;
            es?.close();
            if (ev.snapshot) applySnapshot(token, normalizeSnapshot(ev.snapshot), "sse");
            failWith(token, ev.message || "Verifikasi teknis belum selesai.", !!ev.can_replay);
          } catch {
            fallback();
          }
        });

        es.onerror = () => {
          if (finished) return;
          fallback();
        };
      } catch {
        fallback();
      }

      // Hydrate immediately (covers events emitted before the stream attached).
      void api
        .getRun(runId)
        .then((snap) => {
          if (finished || token !== tokenRef.current) return;
          if (snap.status === "completed" || snap.status === "error") {
            finished = true;
            es?.close();
          }
          setState((p) => {
            if (token !== tokenRef.current) return p;
            // Only take stage info from hydration if it is at least as advanced.
            const advanced = snap.stages.filter((s) => s.status !== "pending").length >= p.stages.filter((s) => s.status !== "pending").length;
            return advanced ? { ...p, stages: snap.stages } : p;
          });
          if (snap.status === "completed" || snap.status === "error") applySnapshot(token, snap);
        })
        .catch(() => undefined);

      disposeRef.current = () => {
        finished = true;
        es?.close();
        pollDispose?.();
      };
    },
    [applySnapshot, failWith, startPolling, teardown],
  );

  const begin = useCallback((source: RunSource) => {
    teardown();
    tokenRef.current += 1;
    const token = tokenRef.current;
    setState({
      ...INITIAL,
      stages: defaultStages(),
      phase: "starting",
      source,
      liveDetail: source.kind === "upload" ? "Mengunggah berkas ke server…" : "Menyiapkan run verifikasi…",
      startedAt: Date.now(),
    });
    return token;
  }, [teardown]);

  const startScenario = useCallback(
    async (scenarioId: string, mode: RunMode) => {
      const token = begin({ kind: "scenario", scenarioId, mode });
      if (offlineRef.current) {
        const runId = `PREVIEW-${scenarioId}-${Date.now().toString(36).toUpperCase()}`;
        setState((p) => ({ ...p, runId, transport: "mock" }));
        disposeRef.current = simulateMockRun(scenarioId, runId, {
          onStage: (ev) =>
            token === tokenRef.current &&
            setState((p) => ({
              ...p,
              phase: "running",
              stages: mergeStage(p.stages, ev),
              liveDetail: ev.detail || p.liveDetail,
              liveOrigin: ev.origin ?? p.liveOrigin,
            })),
          onComplete: (snap) => applySnapshot(token, snap, "mock"),
        });
        return;
      }
      try {
        const res = await api.startRun(scenarioId, mode);
        if (token !== tokenRef.current) return;
        setState((p) => ({ ...p, runId: res.run_id, phase: "running" }));
        writeRunToUrl(res.run_id);
        connect(token, res.run_id);
      } catch (e) {
        failWith(token, (e as Error).message, mode === "live");
      }
    },
    [applySnapshot, begin, connect, failWith],
  );

  const startUpload = useCallback(
    async (files: File[]) => {
      const token = begin({ kind: "upload", files });
      try {
        const res = await api.uploadRun(files);
        if (token !== tokenRef.current) return;
        setState((p) => ({ ...p, runId: res.run_id, phase: "running", liveDetail: "Berkas diterima • memulai pipeline…" }));
        writeRunToUrl(res.run_id);
        connect(token, res.run_id);
      } catch (e) {
        failWith(token, (e as Error).message, false);
      }
    },
    [begin, connect, failWith],
  );

  const restore = useCallback(
    async (runId: string) => {
      const token = begin({ kind: "restore", runId });
      setState((p) => ({ ...p, runId, liveDetail: "Memulihkan run dari server…" }));
      try {
        const snap = await api.getRun(runId);
        if (token !== tokenRef.current) return;
        applySnapshot(token, snap);
        if (snap.status === "queued" || snap.status === "running") connect(token, runId);
        return snap;
      } catch (e) {
        failWith(token, `Run ${runId} tidak dapat dipulihkan: ${(e as Error).message}`, false);
        return null;
      }
    },
    [applySnapshot, begin, connect, failWith],
  );

  const setReviewerActions = useCallback((actions: ReviewerAction[]) => {
    setState((p) => (p.snapshot ? { ...p, snapshot: { ...p.snapshot, reviewer_actions: actions } } : p));
  }, []);

  const reset = useCallback(() => {
    teardown();
    tokenRef.current += 1;
    setState(INITIAL);
    writeRunToUrl(null);
  }, [teardown]);

  return { state, startScenario, startUpload, restore, setReviewerActions, reset };
}
