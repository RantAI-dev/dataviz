// Canonical contract — mirrors docs/API_CONTRACT.md (UC001-v1). Keep in sync with backend.

export type Verdict = "APPROVED" | "DATA KURANG" | "INDIKASI FRAUD" | "TEKNIS BELUM SELESAI";
export type FieldStatus = "Valid" | "Kosong" | "Tertutup" | "Tidak terbaca" | "Tidak cocok" | "Perlu tinjauan";
export type JudgeStatus = "Selaras" | "Perlu tinjauan" | "Bukti tidak cukup";
export type ExecutionOrigin = "Langsung" | "Cache" | "Rekaman demonstrasi";

export interface BBoxNorm {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface ExtractedField {
  evidence_id: string;
  key: string;
  label: string;
  raw_value: string | null;
  normalized_value: string | null;
  status: FieldStatus;
  empty_reason?: string | null;
  page_num: number;
  bbox: BBoxNorm | null;
  method: string;
  confidence: number | null;
  confidence_label: string;
  required: boolean;
}

export interface DocumentPage {
  page_num: number;
  image_url: string;
  width: number;
  height: number;
  image_sha256: string;
  is_blank: boolean;
  rotation_deg: number;
  quality_note: string | null;
  raw_ocr_text: string;
}

export interface DocumentArtifact {
  doc_id: string;
  doc_type: string;
  display_name: string;
  filename: string;
  page_count: number;
  needs_review: boolean;
  status_badge: FieldStatus | "Duplikat" | "Pembanding";
  extraction_method: string;
  sha256: string;
  pages: DocumentPage[];
  fields: ExtractedField[];
}

export interface CompareTarget {
  label: string;
  left_title: string;
  left_doc_id: string;
  left_page_num: number;
  left_field_key: string | null;
  left_raw_value: string | null;
  right_title: string;
  right_doc_id: string;
  right_page_num: number;
  right_field_key: string | null;
  right_raw_value: string | null;
}

export type FindingSeverity = "fraud" | "blocking" | "warning" | "info" | "pass";

export interface FindingItem {
  id: string;
  severity: FindingSeverity;
  badge: string;
  title: string;
  description: string;
  rule_id: string | null;
  regulatory_ref: string | null;
  primary_doc_id: string;
  primary_page_num: number;
  primary_field_key: string | null;
  primary_evidence_id: string | null;
  compare_target?: CompareTarget | null;
}

export type RuleGroup = "Identitas" | "Kronologi" | "Finansial" | "Kelengkapan" | "Klinis" | "Antifraud" | "Kualitas";
export type RuleStatus = "Lolos" | "Gagal" | "Belum pasti" | "Eskalasi" | "Terjaga";

export interface RuleResult {
  rule_id: string;
  group: RuleGroup;
  regulatory_ref: string | null;
  name: string;
  status: RuleStatus;
  hard_gate: "fraud" | "incomplete" | null;
  detail: string;
  doc_id: string | null;
  page_num: number | null;
  field_key: string | null;
  finding_id: string | null;
}

export interface ScoreComponent {
  key: "readability" | "completeness" | "rules";
  label: string;
  earned: number;
  max: number;
  numerator: number;
  denominator: number;
  note: string;
}

export type StageStatus = "pending" | "running" | "done" | "error";

export interface StageState {
  stage: 1 | 2 | 3 | 4;
  name: string;
  status: StageStatus;
  detail: string;
  elapsed_ms: number | null;
  subrows?: { deterministic: string; ai_judge: string } | null;
}

export interface JudgeCitation {
  label: string;
  doc_id: string;
  page_num: number;
  field_key: string | null;
  finding_id: string | null;
}

export interface ReviewerAction {
  id: string;
  reviewer_name: string;
  decision: string;
  note: string;
  cited_evidence_ids: string[];
  created_at: string;
}

export interface RunSnapshot {
  run_id: string;
  scenario_id: string | null;
  status: "queued" | "running" | "completed" | "error";
  origin: ExecutionOrigin;
  profile_version: "UC001-v1";
  created_at: string;
  completed_at: string | null;
  total_elapsed_ms: number;
  case_meta: {
    episode_id: string;
    facility: string;
    patient_name: string;
    rm_number: string;
    sep_number: string;
    period: string;
    total_billing_display: string;
    is_synthetic: boolean;
  };
  stages: StageState[];
  verdict: Verdict | null;
  verdict_title: string;
  verdict_reason: string;
  recommended_action: string;
  cta_finding_id: string | null;
  scores: {
    total: number;
    threshold: number;
    components: ScoreComponent[];
    fraud_flag: { escalated: boolean; label: string };
    judge_status: JudgeStatus;
  };
  findings: FindingItem[];
  rules: RuleResult[];
  ai_judge: {
    status: JudgeStatus;
    summary_id: string;
    recommended_next_step: string;
    model: string;
    citations: JudgeCitation[];
  };
  documents: DocumentArtifact[];
  audit: {
    input_sha256: string;
    ocr_engine: string;
    llm_model: string;
    rule_profile: string;
    machine_recommendation: string;
    can_replay_cache: boolean;
    error_message: string | null;
  };
  reviewer_actions: ReviewerAction[];
}

export interface ScenarioInfo {
  id: string;
  short_label: string;
  title: string;
  subtitle: string;
  expected_verdict: Verdict;
  has_cached_trace: boolean;
  files: string[];
}

export interface HealthInfo {
  ok: boolean;
  profile: string;
  ocr_engines?: {
    native?: string;
    remote_vlm_ocr?: { enabled: boolean; name: string; reachable: boolean };
    local_ocr?: string;
  };
  llm?: { configured: boolean; model: string; provider: string };
}

// SSE payloads
export interface StageUpdateEvent {
  seq: number;
  stage: 1 | 2 | 3 | 4;
  name: string;
  status: "running" | "done" | "error";
  detail: string;
  elapsed_ms: number | null;
  subrows?: { deterministic: string; ai_judge: string } | null;
  origin?: ExecutionOrigin;
}

export interface RunCompleteEvent {
  seq: number;
  run_id: string;
  snapshot: RunSnapshot;
}

export interface RunErrorEvent {
  seq: number;
  run_id: string;
  message: string;
  can_replay: boolean;
  snapshot?: RunSnapshot;
}

export type RunMode = "live" | "replay";
