import type { RunSnapshot, StageState } from "../types";

const nf1 = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat("id-ID");

/** 920 → "0,9 dtk"; 61200 → "1 mnt 1 dtk" */
export function formatMs(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return "—";
  if (ms < 1000) return `${nf1.format(ms / 1000)} dtk`;
  if (ms < 60_000) return `${nf1.format(ms / 1000)} dtk`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1000);
  return `${m} mnt ${s} dtk`;
}

export function formatNumber(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return nf0.format(n);
}

/** 91.875 → "91,9"; 40 → "40" */
export function formatScore(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(Math.round(n * 10) / 10);
}

export function formatPercent(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return "—";
  return `${Math.round(v * 100)}%`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(d);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${nf1.format(n / 1024)} KB`;
  return `${nf1.format(n / 1024 / 1024)} MB`;
}

export function shortHash(h: string | null | undefined, head = 10, tail = 6): string {
  if (!h) return "—";
  if (h.length <= head + tail + 1) return h;
  return `${h.slice(0, head)}…${h.slice(-tail)}`;
}

export const STAGE_NAMES: Record<1 | 2 | 3 | 4, string> = {
  1: "Baca dokumen",
  2: "Petakan data",
  3: "Verifikasi",
  4: "Hasil",
};

export function defaultStages(): StageState[] {
  return ([1, 2, 3, 4] as const).map((n) => ({
    stage: n,
    name: STAGE_NAMES[n],
    status: "pending",
    detail: "",
    elapsed_ms: null,
    subrows: n === 3 ? { deterministic: "", ai_judge: "" } : null,
  }));
}

export const DEFAULT_CASE_META: RunSnapshot["case_meta"] = {
  episode_id: "UC-001",
  facility: "RS Nusa Arunika",
  patient_name: "Rizky Aditya Pratama",
  rm_number: "UJI-RM-0001",
  sep_number: "UJI-SEP-0001",
  period: "23–27 Nov 2026",
  total_billing_display: "Rp7.850.000",
  is_synthetic: true,
};

/**
 * Defensive normalization: the backend may return partial snapshots while a run is
 * still queued/running. The UI must never crash on a missing array/object.
 */
export function normalizeSnapshot(raw: unknown): RunSnapshot {
  const r = (raw ?? {}) as Partial<RunSnapshot>;
  const stagesIn = Array.isArray(r.stages) ? r.stages : [];
  const stages = defaultStages().map((d) => {
    const s = stagesIn.find((x) => x && x.stage === d.stage);
    return s ? { ...d, ...s, name: s.name || d.name } : d;
  });
  return {
    run_id: r.run_id ?? "",
    scenario_id: r.scenario_id ?? null,
    status: r.status ?? "queued",
    origin: r.origin ?? "Langsung",
    profile_version: "UC001-v1",
    created_at: r.created_at ?? new Date().toISOString(),
    completed_at: r.completed_at ?? null,
    total_elapsed_ms: r.total_elapsed_ms ?? 0,
    case_meta: { ...DEFAULT_CASE_META, ...(r.case_meta ?? {}) },
    stages,
    verdict: r.verdict ?? null,
    verdict_title: r.verdict_title ?? "",
    verdict_reason: r.verdict_reason ?? "",
    recommended_action: r.recommended_action ?? "",
    cta_finding_id: r.cta_finding_id ?? null,
    scores: {
      total: r.scores?.total ?? 0,
      threshold: r.scores?.threshold ?? 90,
      components: Array.isArray(r.scores?.components) ? r.scores!.components : [],
      fraud_flag: r.scores?.fraud_flag ?? { escalated: false, label: "—" },
      judge_status: r.scores?.judge_status ?? "Bukti tidak cukup",
    },
    findings: Array.isArray(r.findings) ? r.findings : [],
    rules: Array.isArray(r.rules) ? r.rules : [],
    ai_judge: {
      status: r.ai_judge?.status ?? "Bukti tidak cukup",
      summary_id: r.ai_judge?.summary_id ?? "",
      recommended_next_step: r.ai_judge?.recommended_next_step ?? "",
      model: r.ai_judge?.model ?? "",
      citations: Array.isArray(r.ai_judge?.citations) ? r.ai_judge!.citations : [],
    },
    documents: Array.isArray(r.documents)
      ? r.documents.map((d) => ({
          ...d,
          pages: Array.isArray(d.pages) ? d.pages : [],
          fields: Array.isArray(d.fields) ? d.fields : [],
        }))
      : [],
    audit: {
      input_sha256: r.audit?.input_sha256 ?? "",
      ocr_engine: r.audit?.ocr_engine ?? "",
      llm_model: r.audit?.llm_model ?? "",
      rule_profile: r.audit?.rule_profile ?? "UC001-v1",
      machine_recommendation: r.audit?.machine_recommendation ?? "",
      can_replay_cache: r.audit?.can_replay_cache ?? false,
      error_message: r.audit?.error_message ?? null,
    },
    reviewer_actions: Array.isArray(r.reviewer_actions) ? r.reviewer_actions : [],
  };
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
