# Shared API & Data Contract — BPJS AI Claim Verification (`UC001-v1`)

Backend runs on `http://127.0.0.1:8000` (and serves built frontend from `frontend/dist` when present).
Frontend Vite dev server proxies `/api` → `http://127.0.0.1:8000`.

---

## 1. REST & SSE Endpoints

### `GET /api/health`
Returns server status, OCR engine info (Xiaomi OCR 0 / PyMuPDF / RapidOCR), and LLM provider readiness.
```json
{
  "ok": true,
  "profile": "UC001-v1",
  "ocr_engines": {
    "native": "pymupdf",
    "remote_vlm_ocr": { "enabled": true, "name": "xiaomi-ocr-0", "reachable": true },
    "local_ocr": "rapidocr"
  },
  "llm": { "configured": true, "model": "openai/gpt-4o-mini", "provider": "openrouter" }
}
```

### `GET /api/scenarios`
Lists the 4 curated BPJS scenarios grounded in `/home/uaa/dataviz/data/bpjs/`:
```json
{
  "scenarios": [
    {
      "id": "s1_approved",
      "short_label": "1 · Berkas lengkap",
      "title": "Berkas Lengkap Rawat Inap UC-001",
      "subtitle": "8 dokumen inti master normal • target APPROVED",
      "expected_verdict": "APPROVED",
      "has_cached_trace": true,
      "files": ["DOC-01_Master_A.pdf", "DOC-03_Master_A.pdf", "DOC-05_Master_A.pdf", "DOC-06_Master_A.pdf", "DOC-08_Master_A.pdf", "DOC-09_Master_A.pdf", "DOC-10_Master_A.pdf", "DOC-12_Master_A.pdf"]
    }
  ]
}
```
Scenario IDs (fixed):
- `s1_approved` (`1 · Berkas lengkap`)
- `s2_missing` (`2 · Bukti wajib kurang`)
- `s3_fraud` (`3 · Kuitansi berulang`)
- `s4_handwritten` (`4 · Tulisan tangan & foto`)

### `POST /api/runs`
Starts a verification run asynchronously and returns `{ "run_id": "...", "status": "queued" }` immediately.
- JSON body for curated scenario:
  ```json
  { "scenario_id": "s2_missing", "mode": "live", "use_cache_fallback": true }
  ```
  (`mode`: `"live"` | `"replay"` — `"replay"` replays verified cached trace cleanly with live-paced SSE events & label `"Rekaman demonstrasi"`).
- Multipart upload endpoint: `POST /api/runs/upload` accepting `files` (`UploadFile[]`, 1+ PDFs/images) + optional `profile_id` (`UC001-v1`), returns `{ "run_id": "...", "status": "queued" }`.

### `GET /api/runs/{run_id}/events` (SSE)
Streams numbered `Server-Sent Events` (`id: <seq>`, `event: <type>`, `data: <json>`). Supports `Last-Event-ID`.
Event types:
- `stage_update`: `{ "seq": 1, "stage": 1, "name": "Baca dokumen", "status": "running"|"done"|"error", "detail": "Membaca halaman 3 dari 8...", "elapsed_ms": 920, "subrows": { "deterministic": "...", "ai_judge": "..." }, "origin": "Langsung"|"Cache"|"Rekaman demonstrasi" }`
- `run_complete`: `{ "seq": 12, "run_id": "...", "snapshot": <RunSnapshot> }`
- `run_error`: `{ "seq": 9, "run_id": "...", "message": "...", "can_replay": true, "snapshot": <RunSnapshot> }`

### `GET /api/runs/{run_id}`
Returns the full persisted `RunSnapshot` (used for initial hydration, page refresh recovery, or SSE fallback polling).

### `POST /api/runs/{run_id}/review`
Records a human-in-the-loop verifier decision WITHOUT overwriting the original machine recommendation.
Request:
```json
{
  "reviewer_name": "Verifikator BPJS",
  "decision": "Minta kelengkapan ke RS",
  "note": "Diverifikasi pada DOC-03 hal. 1, diagnosis akhir memang kosong.",
  "cited_evidence_ids": ["ev_doc03_diag"]
}
```
Response: updated `reviewer_actions` list.

### `GET /api/runs/{run_id}/documents/{doc_id}/pages/{page_num}/image`
Returns rendered PNG (`image/png`) of the exact PDF page (150–180 DPI) so the frontend can display crisp page images WITH exact normalized bounding-box overlays (`[x0, y0, x1, y1]` in `0..1` relative page coordinates!) — works 100% reliably for native, scanned, rotated, and handwritten PDFs!
Also expose `GET /api/runs/{run_id}/documents/{doc_id}/pdf` returning raw `application/pdf` if needed.

---

## 2. Canonical `RunSnapshot` JSON Schema

```ts
export type Verdict = "APPROVED" | "DATA KURANG" | "INDIKASI FRAUD" | "TEKNIS BELUM SELESAI";
export type FieldStatus = "Valid" | "Kosong" | "Tertutup" | "Tidak terbaca" | "Tidak cocok" | "Perlu tinjauan";
export type JudgeStatus = "Selaras" | "Perlu tinjauan" | "Bukti tidak cukup";
export type ExecutionOrigin = "Langsung" | "Cache" | "Rekaman demonstrasi";

export interface BBoxNorm {
  // Normalized 0..1 coordinates on the rendered page image
  x0: number; y0: number; x1: number; y1: number;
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
  method: string; // e.g. "PyMuPDF Native", "Xiaomi OCR 0", "RapidOCR", "VLM Crop"
  confidence: number | null; // 0..1
  confidence_label: string;
  required: boolean;
}

export interface DocumentArtifact {
  doc_id: string;          // unique in run, e.g. "DOC-03" or "T076"
  doc_type: string;        // "DOC-01".."DOC-18" | "UNKNOWN"
  display_name: string;    // e.g. "DOC-03 • Resume Medis"
  filename: string;
  page_count: number;
  needs_review: boolean;
  status_badge: FieldStatus | "Duplikat" | "Pembanding";
  extraction_method: string;
  sha256: string;
  pages: Array<{
    page_num: number;
    image_url: string;
    width: number;
    height: number;
    image_sha256: string;
    is_blank: boolean;
    rotation_deg: number;
    quality_note: string | null;
    raw_ocr_text: string;
  }>;
  fields: ExtractedField[];
}

export interface FindingItem {
  id: string;
  severity: "fraud" | "blocking" | "warning" | "info" | "pass";
  badge: string;
  title: string;
  description: string;
  rule_id: string | null;
  regulatory_ref: string | null; // e.g. "PerBPJS 7/2018 Ps. 20b"
  primary_doc_id: string;
  primary_page_num: number;
  primary_field_key: string | null;
  primary_evidence_id: string | null;
  compare_target?: {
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
  } | null;
}

export interface RuleResult {
  rule_id: string;
  group: "Identitas" | "Kronologi" | "Finansial" | "Kelengkapan" | "Klinis" | "Antifraud" | "Kualitas";
  regulatory_ref: string | null;
  name: string;
  status: "Lolos" | "Gagal" | "Belum pasti" | "Eskalasi" | "Terjaga";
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
    total_billing_display: string; // Always deduplicated "Rp7.850.000" for UC-001
    is_synthetic: boolean;
  };
  stages: Array<{
    stage: 1 | 2 | 3 | 4;
    name: string;
    status: "pending" | "running" | "done" | "error";
    detail: string;
    elapsed_ms: number | null;
    subrows?: { deterministic: string; ai_judge: string } | null;
  }>;
  verdict: Verdict | null;
  verdict_title: string;
  verdict_reason: string;
  recommended_action: string;
  cta_finding_id: string | null;
  scores: {
    total: number;
    threshold: number; // 90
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
    citations: Array<{
      label: string;
      doc_id: string;
      page_num: number;
      field_key: string | null;
      finding_id: string | null;
    }>;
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
  reviewer_actions: Array<{
    id: string;
    reviewer_name: string;
    decision: string;
    note: string;
    cited_evidence_ids: string[];
    created_at: string;
  }>;
}
```
