import type { FindingItem, RuleResult, RunSnapshot, ScenarioInfo, ScoreComponent } from "../types";
import { buildDocument, fakeSha, type DocSpec, type RowSpec } from "./pages";
import { DEFAULT_CASE_META } from "../lib/format";

export const MOCK_SCENARIOS: ScenarioInfo[] = [
  {
    id: "s1_approved",
    short_label: "1 · Berkas lengkap",
    title: "Berkas Lengkap Rawat Inap UC-001",
    subtitle: "8 dokumen inti master normal • target APPROVED",
    expected_verdict: "APPROVED",
    has_cached_trace: true,
    files: ["DOC-01_Master_A.pdf", "DOC-03_Master_A.pdf", "DOC-05_Master_A.pdf", "DOC-06_Master_A.pdf", "DOC-08_Master_A.pdf", "DOC-09_Master_A.pdf", "DOC-10_Master_A.pdf", "DOC-12_Master_A.pdf"],
  },
  {
    id: "s2_missing",
    short_label: "2 · Bukti wajib kurang",
    title: "Diagnosis Kosong & Tanggal Kuitansi Tertutup",
    subtitle: "T060 DOC-03 + T056 DOC-09 • target DATA KURANG",
    expected_verdict: "DATA KURANG",
    has_cached_trace: true,
    files: ["DOC-01_Master_A.pdf", "T060_DOC-03_diagnosis_kosong.pdf", "DOC-05_Master_A.pdf", "DOC-06_Master_A.pdf", "DOC-08_Master_A.pdf", "T056_DOC-09_tanggal_tertutup.pdf", "DOC-10_Master_A.pdf", "DOC-12_Master_A.pdf"],
  },
  {
    id: "s3_fraud",
    short_label: "3 · Kuitansi berulang",
    title: "Paket Kuitansi Duplikat T076",
    subtitle: "T076 hal. 1 & 3 identik + T061 SEP tertutup • target INDIKASI FRAUD",
    expected_verdict: "INDIKASI FRAUD",
    has_cached_trace: true,
    files: ["T061_DOC-01_nomor_sep_tertutup.pdf", "DOC-03_Master_A.pdf", "DOC-05_Master_A.pdf", "DOC-06_Master_A.pdf", "DOC-08_Master_A.pdf", "T076_paket_duplikat.pdf", "DOC-12_Master_A.pdf"],
  },
  {
    id: "s4_handwritten",
    short_label: "4 · Tulisan tangan & foto",
    title: "Tulisan Tangan, Foto Gelap & Tanggal Kosong",
    subtitle: "M01 + M08 + M05 diproses dari pixel • target DATA KURANG",
    expected_verdict: "DATA KURANG",
    has_cached_trace: true,
    files: ["DOC-01_Master_A.pdf", "M01_DOC03_Handwritten_Clear.pdf", "M08_DOC05_Low_Light.pdf", "DOC-06_Master_A.pdf", "DOC-08_Master_A.pdf", "DOC-09_Master_A.pdf", "M05_DOC10_Missing_Date.pdf", "DOC-12_Master_A.pdf"],
  },
];

const NATIVE = "PyMuPDF Native";
const PATIENT = "Rizky Aditya Pratama";

const R = {
  sep: (over: Partial<RowSpec> = {}): RowSpec => ({ key: "no_sep", label: "No. SEP", value: "UJI-SEP-0001", ...over }),
  nama: (): RowSpec => ({ key: "nama_pasien", label: "Nama pasien", value: PATIENT }),
  rm: (): RowSpec => ({ key: "no_rm", label: "No. RM", value: "UJI-RM-0001" }),
};

function doc01(variant: "master" | "sep_tertutup" = "master"): DocSpec {
  const tertutup = variant === "sep_tertutup";
  return {
    doc_id: "DOC-01",
    doc_type: "DOC-01",
    display_name: "DOC-01 • SEP",
    filename: tertutup ? "T061_DOC-01_nomor_sep_tertutup.pdf" : "DOC-01_Master_A.pdf",
    needs_review: tertutup,
    status_badge: tertutup ? "Tertutup" : "Valid",
    method: tertutup ? "RapidOCR (180 DPI)" : NATIVE,
    pages: [
      {
        title: "SURAT ELEGIBILITAS PESERTA",
        formNo: "FRM-SEP/DOC-01",
        rows: [
          tertutup
            ? R.sep({ value: null, status: "Tertutup", look: "redacted", empty_reason: "Area nilai No. SEP tertutup blok gelap — tidak ditebak dari dokumen lain." })
            : R.sep(),
          { key: "tgl_sep", label: "Tanggal SEP", value: "23/11/2026" },
          R.nama(),
          { key: "no_kartu", label: "No. kartu", value: "UJI-JKN-0001 (tidak aktif)", required: false },
          R.rm(),
          { key: "jenis_rawat", label: "Jenis rawat", value: "Rawat Inap • Kelas 2" },
          { key: "diagnosis_awal", label: "Diagnosis awal", value: "Pneumonia - J18.9" },
        ],
      },
    ],
  };
}

function doc03(variant: "master" | "diag_kosong" | "handwritten" = "master"): DocSpec {
  const kosong = variant === "diag_kosong";
  const hand = variant === "handwritten";
  return {
    doc_id: hand ? "M01" : "DOC-03",
    doc_type: "DOC-03",
    display_name: hand ? "M01 • Resume Medis (tulisan tangan)" : "DOC-03 • Resume Medis",
    filename: kosong ? "T060_DOC-03_diagnosis_kosong.pdf" : hand ? "M01_DOC03_Handwritten_Clear.pdf" : "DOC-03_Master_A.pdf",
    needs_review: kosong,
    status_badge: kosong ? "Kosong" : "Valid",
    method: kosong ? "RapidOCR (180 DPI)" : hand ? "RapidOCR + VLM Crop" : NATIVE,
    pages: [
      {
        title: "RESUME MEDIS PASIEN PULANG",
        formNo: "FRM-RM/DOC-03",
        handwritten: hand,
        qualityNote: hand ? "Diproses dari pixel gambar (tanpa teks tertanam) • tulisan tangan jelas" : null,
        rows: [
          { ...R.nama(), conf: hand ? 0.94 : undefined },
          { ...R.rm(), conf: hand ? 0.92 : undefined },
          { key: "tgl_masuk", label: "Tanggal masuk", value: "23/11/2026", conf: hand ? 0.91 : undefined },
          { key: "tgl_keluar", label: "Tanggal keluar", value: "27/11/2026", conf: hand ? 0.9 : undefined },
          kosong
            ? {
                key: "diagnosis_akhir",
                label: "Diagnosis akhir utama",
                value: null,
                status: "Kosong",
                empty_reason: "Kotak diagnosis akhir terlihat jelas namun tidak diisi pada halaman sumber. Sistem tidak menebak dari E-Klaim (anti-halusinasi).",
              }
            : { key: "diagnosis_akhir", label: "Diagnosis akhir utama", value: "Pneumonia unspecified - J18.9", conf: hand ? 0.93 : undefined },
          { key: "penunjang", label: "Pemeriksaan penunjang", value: "Leukosit 12.500 /uL; Ro toraks", conf: hand ? 0.88 : undefined },
          { key: "dpjp", label: "Dokter DPJP", value: "dr. Sinta Maharani, Sp.P", conf: hand ? 0.9 : undefined },
        ],
      },
    ],
  };
}

function doc05(variant: "master" | "lowlight" = "master"): DocSpec {
  const low = variant === "lowlight";
  return {
    doc_id: low ? "M08" : "DOC-05",
    doc_type: "DOC-05",
    display_name: low ? "M08 • Hasil Lab (foto gelap)" : "DOC-05 • Hasil Laboratorium",
    filename: low ? "M08_DOC05_Low_Light.pdf" : "DOC-05_Master_A.pdf",
    needs_review: low,
    status_badge: low ? "Tidak terbaca" : "Valid",
    method: low ? "Koreksi kontras + RapidOCR + VLM Crop" : NATIVE,
    pages: [
      {
        title: "HASIL PEMERIKSAAN LABORATORIUM",
        formNo: "FRM-LAB/DOC-05",
        lowLight: low,
        qualityNote: low ? "Foto kurang cahaya • kontras rendah • koreksi gamma diterapkan" : null,
        rows: [
          low ? { ...R.nama(), status: "Perlu tinjauan", conf: 0.74 } : R.nama(),
          { key: "tgl_periksa", label: "Tanggal periksa", value: "23/11/2026", conf: low ? 0.81 : undefined },
          low
            ? { key: "leukosit", label: "Leukosit", value: null, status: "Tidak terbaca", look: "blur", conf: 0.54, empty_reason: "Area angka terlalu gelap/buram (confidence 54% < ambang 80%). Sistem abstain — minta foto ulang." }
            : { key: "leukosit", label: "Leukosit", value: "12.500 /uL" },
          low ? { key: "hb", label: "Hemoglobin", value: "13,4 g/dL", status: "Perlu tinjauan", conf: 0.78 } : { key: "hb", label: "Hemoglobin", value: "13,4 g/dL" },
          { key: "trombosit", label: "Trombosit", value: "245.000 /uL", conf: low ? 0.82 : undefined, status: low ? "Perlu tinjauan" : undefined },
        ],
      },
    ],
  };
}

function doc06(): DocSpec {
  return {
    doc_id: "DOC-06",
    doc_type: "DOC-06",
    display_name: "DOC-06 • Radiologi",
    filename: "DOC-06_Master_A.pdf",
    needs_review: false,
    status_badge: "Valid",
    method: NATIVE,
    pages: [
      {
        title: "HASIL PEMERIKSAAN RADIOLOGI",
        formNo: "FRM-RAD/DOC-06",
        rows: [
          R.nama(),
          { key: "pemeriksaan", label: "Pemeriksaan", value: "Foto Toraks PA" },
          { key: "tgl_periksa", label: "Tanggal periksa", value: "23/11/2026" },
          { key: "kesimpulan", label: "Kesimpulan", value: "Opasitas basal kanan, sesuai pneumonia" },
        ],
      },
    ],
  };
}

function doc08(): DocSpec {
  return {
    doc_id: "DOC-08",
    doc_type: "DOC-08",
    display_name: "DOC-08 • Rincian Billing",
    filename: "DOC-08_Master_A.pdf",
    needs_review: false,
    status_badge: "Valid",
    method: NATIVE,
    pages: [
      {
        title: "RINCIAN BIAYA PERAWATAN",
        formNo: "FRM-BIL/DOC-08",
        rows: [
          { key: "no_billing", label: "No. billing", value: "UJI-BIL-001" },
          { key: "kamar", label: "Kamar rawat (4 hari)", value: "Rp3.200.000" },
          { key: "komponen_lab", label: "Laboratorium", value: "Rp350.000" },
          { key: "radiologi", label: "Radiologi", value: "Rp450.000" },
          { key: "obat", label: "Obat & BHP", value: "Rp2.150.000" },
          { key: "jasa_dokter", label: "Jasa dokter", value: "Rp1.700.000" },
          { key: "total_billing", label: "Total billing RS", value: "Rp7.850.000" },
        ],
      },
    ],
  };
}

function kuitansiRows(tanggalTertutup = false): RowSpec[] {
  return [
    { key: "nomor_kuitansi", label: "Nomor kuitansi", value: "UJI-KWT-0001" },
    tanggalTertutup
      ? { key: "tanggal", label: "Tanggal", value: null, status: "Tertutup", look: "redacted", empty_reason: "Area tanggal tertutup kotak gelap — kronologi pembayaran tidak dapat diverifikasi." }
      : { key: "tanggal", label: "Tanggal", value: "27/11/2026" },
    { key: "diterima_dari", label: "Diterima dari", value: "Keluarga pasien" },
    { key: "nominal", label: "Nominal", value: "Rp7.850.000" },
    { key: "terbilang", label: "Terbilang", value: "Tujuh juta delapan ratus lima puluh ribu", required: false },
  ];
}

function doc09(variant: "master" | "tgl_tertutup" = "master"): DocSpec {
  const t = variant === "tgl_tertutup";
  return {
    doc_id: "DOC-09",
    doc_type: "DOC-09",
    display_name: "DOC-09 • Kuitansi",
    filename: t ? "T056_DOC-09_tanggal_tertutup.pdf" : "DOC-09_Master_A.pdf",
    needs_review: t,
    status_badge: t ? "Tertutup" : "Valid",
    method: t ? "RapidOCR (180 DPI)" : NATIVE,
    pages: [{ title: "KUITANSI PEMBAYARAN", formNo: "FRM-KWT/DOC-09", rows: kuitansiRows(t), stamp: "LUNAS" }],
  };
}

function notaRows(missingDate = false, hand = false): RowSpec[] {
  return [
    { key: "nomor_nota", label: "Nomor nota", value: "UJI-NOTA-001", conf: hand ? 0.91 : undefined },
    missingDate
      ? { key: "tanggal", label: "Tanggal pelayanan", value: null, status: "Kosong", empty_reason: "Baris tanggal tidak ditulis pada blanko nota (dikonfirmasi VLM crop)." }
      : { key: "tanggal", label: "Tanggal pelayanan", value: "23/11/2026" },
    { key: "layanan", label: "Layanan", value: "Laboratorium", conf: hand ? 0.9 : undefined },
    { key: "jumlah", label: "Jumlah", value: "Rp350.000", conf: hand ? 0.92 : undefined },
  ];
}

function doc10(variant: "master" | "missing_date" = "master"): DocSpec {
  const m = variant === "missing_date";
  return {
    doc_id: m ? "M05" : "DOC-10",
    doc_type: "DOC-10",
    display_name: m ? "M05 • Nota Pelayanan (tulisan tangan)" : "DOC-10 • Nota Pelayanan",
    filename: m ? "M05_DOC10_Missing_Date.pdf" : "DOC-10_Master_A.pdf",
    needs_review: m,
    status_badge: m ? "Kosong" : "Valid",
    method: m ? "RapidOCR + VLM Crop" : NATIVE,
    pages: [
      {
        title: "NOTA PELAYANAN",
        formNo: "FRM-NOTA/DOC-10",
        handwritten: m,
        qualityNote: m ? "Diproses dari pixel gambar • tulisan tangan" : null,
        rows: notaRows(m, m),
      },
    ],
  };
}

function doc12(badge: "Valid" | "Pembanding" = "Valid"): DocSpec {
  return {
    doc_id: "DOC-12",
    doc_type: "DOC-12",
    display_name: "DOC-12 • Luaran E-Klaim",
    filename: "DOC-12_Master_A.pdf",
    needs_review: false,
    status_badge: badge,
    method: NATIVE,
    pages: [
      {
        title: "LUARAN APLIKASI E-KLAIM",
        formNo: "FRM-EKL/DOC-12",
        rows: [
          R.sep(),
          R.nama(),
          { key: "diagnosis_utama", label: "Diagnosis utama", value: "J18.9 - Pneumonia unspecified" },
          { key: "billing_sumber", label: "Billing sumber", value: "Rp7.850.000" },
          { key: "tarif_klaim", label: "Tarif klaim INA-CBG", value: "TIDAK DIHITUNG (simulasi)", required: false },
        ],
      },
    ],
  };
}

function t076(): DocSpec {
  return {
    doc_id: "T076",
    doc_type: "DOC-09",
    display_name: "T076 • Paket Kuitansi (3 hal.)",
    filename: "T076_paket_duplikat.pdf",
    needs_review: true,
    status_badge: "Duplikat",
    method: "RapidOCR + Image Hash",
    pages: [
      {
        title: "KUITANSI PEMBAYARAN",
        formNo: "FRM-KWT/DOC-09",
        stamp: "LUNAS",
        rows: kuitansiRows().map((r) => (r.key === "nomor_kuitansi" ? { ...r, status: "Tidak cocok" as const, conf: 0.99 } : r)),
      },
      { title: "NOTA PELAYANAN", formNo: "FRM-NOTA/DOC-10", rows: notaRows() },
      {
        title: "KUITANSI PEMBAYARAN",
        formNo: "FRM-KWT/DOC-09",
        stamp: "LUNAS",
        qualityNote: "Image hash identik dengan halaman 1",
        rows: kuitansiRows().map((r) => (r.key === "nomor_kuitansi" ? { ...r, status: "Tidak cocok" as const, conf: 0.99 } : r)),
      },
    ],
  };
}

function comps(r: [number, number, number, number], c: [number, number, number, number], k: [number, number, number, number], notes: [string, string, string]): ScoreComponent[] {
  return [
    { key: "readability", label: "Keterbacaan sumber", earned: r[0], max: r[1], numerator: r[2], denominator: r[3], note: notes[0] },
    { key: "completeness", label: "Kelengkapan bukti", earned: c[0], max: c[1], numerator: c[2], denominator: c[3], note: notes[1] },
    { key: "rules", label: "Kepatuhan aturan", earned: k[0], max: k[1], numerator: k[2], denominator: k[3], note: notes[2] },
  ];
}

function rule(
  rule_id: string,
  group: RuleResult["group"],
  name: string,
  status: RuleResult["status"],
  extra: Partial<RuleResult> = {},
): RuleResult {
  return {
    rule_id,
    group,
    name,
    status,
    regulatory_ref: null,
    hard_gate: null,
    detail: "",
    doc_id: null,
    page_num: 1,
    field_key: null,
    finding_id: null,
    ...extra,
  };
}

function baseRules(): RuleResult[] {
  return [
    rule("KLP-01", "Kelengkapan", "No. SEP & identitas peserta terbaca pada DOC-01", "Lolos", { regulatory_ref: "PerBPJS 7/2018 Ps. 20a", doc_id: "DOC-01", field_key: "no_sep", detail: "UJI-SEP-0001 terbaca." }),
    rule("KLP-02", "Kelengkapan", "Diagnosis akhir utama terisi pada Resume Medis DOC-03", "Lolos", { regulatory_ref: "PerBPJS 7/2018 Ps. 20b", doc_id: "DOC-03", field_key: "diagnosis_akhir", detail: "J18.9 tertulis pada DOC-03." }),
    rule("KLP-03", "Kelengkapan", "Hasil penunjang (Lab DOC-05 & Radiologi DOC-06) tersedia", "Lolos", { regulatory_ref: "PerBPJS 7/2018 Ps. 20d", doc_id: "DOC-05", field_key: "leukosit", detail: "Lab & radiologi lengkap." }),
    rule("KLP-04", "Kelengkapan", "Rincian billing & kuitansi tersedia", "Lolos", { regulatory_ref: "PerBPJS 7/2018 Ps. 20h", doc_id: "DOC-08", field_key: "total_billing", detail: "DOC-08 & DOC-09 tersedia." }),
    rule("ID-01", "Identitas", "Nama pasien konsisten di seluruh dokumen inti", "Lolos", { doc_id: "DOC-01", field_key: "nama_pasien", detail: `${PATIENT} pada 8/8 dokumen.` }),
    rule("ID-02", "Identitas", "No. RM & No. SEP konsisten lintas dokumen", "Lolos", { doc_id: "DOC-12", field_key: "no_sep", detail: "UJI-RM-0001 • UJI-SEP-0001." }),
    rule("KRN-01", "Kronologi", "Tanggal masuk/keluar sesuai periode SEP (23–27 Nov 2026)", "Lolos", { doc_id: "DOC-03", field_key: "tgl_masuk", detail: "23/11 → 27/11/2026." }),
    rule("KRN-02", "Kronologi", "Tanggal kuitansi DOC-09 terbaca & dalam periode rawat", "Lolos", { doc_id: "DOC-09", field_key: "tanggal", detail: "27/11/2026." }),
    rule("FIN-01", "Finansial", "Total billing DOC-08 = Kuitansi DOC-09 (Rp7.850.000)", "Lolos", { doc_id: "DOC-09", field_key: "nominal", detail: "Rp7.850.000 = Rp7.850.000." }),
    rule("FIN-02", "Finansial", "Nota Lab DOC-10 (Rp350.000) cocok komponen Lab DOC-08", "Lolos", { doc_id: "DOC-10", field_key: "jumlah", detail: "Rp350.000 = Rp350.000." }),
    rule("KLN-01", "Klinis", "Diagnosis DOC-03 selaras kode ICD-10 DOC-12", "Lolos", { doc_id: "DOC-12", field_key: "diagnosis_utama", detail: "J18.9 = J18.9." }),
    rule("AF-01", "Antifraud", "Deteksi duplikasi image hash & nomor kuitansi", "Lolos", { doc_id: "DOC-09", field_key: "nomor_kuitansi", detail: "Tidak ada hash halaman berulang." }),
  ];
}

function patchRules(rules: RuleResult[], patches: Record<string, Partial<RuleResult>>): RuleResult[] {
  return rules.map((r) => (patches[r.rule_id] ? { ...r, ...patches[r.rule_id] } : r));
}

const STAGE_DONE = (d1: string, d2: string, det: string, ai: string, d4: string, t: [number, number, number, number]): RunSnapshot["stages"] => [
  { stage: 1, name: "Baca dokumen", status: "done", detail: d1, elapsed_ms: t[0], subrows: null },
  { stage: 2, name: "Petakan data", status: "done", detail: d2, elapsed_ms: t[1], subrows: null },
  { stage: 3, name: "Verifikasi", status: "done", detail: "Aturan & penilaian AI selesai", elapsed_ms: t[2], subrows: { deterministic: det, ai_judge: ai } },
  { stage: 4, name: "Hasil", status: "done", detail: d4, elapsed_ms: t[3], subrows: null },
];

function base(runId: string, scenarioId: string, specs: DocSpec[]): Omit<RunSnapshot, "stages" | "verdict" | "verdict_title" | "verdict_reason" | "recommended_action" | "cta_finding_id" | "scores" | "findings" | "rules" | "ai_judge"> {
  const documents = specs.map(buildDocument);
  const now = new Date();
  return {
    run_id: runId,
    scenario_id: scenarioId,
    status: "completed",
    origin: "Rekaman demonstrasi",
    profile_version: "UC001-v1",
    created_at: new Date(now.getTime() - 6000).toISOString(),
    completed_at: now.toISOString(),
    total_elapsed_ms: 0,
    case_meta: { ...DEFAULT_CASE_META },
    documents,
    audit: {
      input_sha256: fakeSha(specs.map((s) => s.filename).join("|")),
      ocr_engine: "PyMuPDF 1.25 + RapidOCR (onnxruntime) + VLM crop",
      llm_model: "openai/gpt-4o-mini (OpenRouter)",
      rule_profile: "UC001-v1",
      machine_recommendation: "",
      can_replay_cache: true,
      error_message: null,
    },
    reviewer_actions: [],
  };
}

export function buildMockSnapshot(scenarioId: string, runId: string): RunSnapshot {
  switch (scenarioId) {
    case "s1_approved": {
      const b = base(runId, scenarioId, [doc01(), doc03(), doc05(), doc06(), doc08(), doc09(), doc10(), doc12()]);
      const findings: FindingItem[] = [
        {
          id: "f_fin_match",
          severity: "pass",
          badge: "Rekonsiliasi cocok",
          title: "Total billing DOC-08 sama persis dengan Kuitansi DOC-09 (Rp7.850.000)",
          description: "Nota Lab DOC-10 (Rp350.000) juga cocok dengan baris laboratorium pada DOC-08. Tidak ada selisih nominal.",
          rule_id: "FIN-01",
          regulatory_ref: null,
          primary_doc_id: "DOC-09",
          primary_page_num: 1,
          primary_field_key: "nominal",
          primary_evidence_id: "ev_doc09_p1_nominal",
          compare_target: {
            label: "Rekonsiliasi Rp7.850.000",
            left_title: "DOC-08 • Rincian Billing",
            left_doc_id: "DOC-08",
            left_page_num: 1,
            left_field_key: "total_billing",
            left_raw_value: "Rp7.850.000",
            right_title: "DOC-09 • Kuitansi",
            right_doc_id: "DOC-09",
            right_page_num: 1,
            right_field_key: "nominal",
            right_raw_value: "Rp7.850.000",
          },
        },
        {
          id: "f_synthetic",
          severity: "info",
          badge: "Catatan konteks",
          title: "Penanda data sintetis tetap ditampilkan apa adanya",
          description: "No. kartu tercatat \"UJI-JKN-0001 (tidak aktif)\" dan Tarif klaim INA-CBG \"TIDAK DIHITUNG\" — sesuai batas dataset simulasi UC-001.",
          rule_id: null,
          regulatory_ref: null,
          primary_doc_id: "DOC-12",
          primary_page_num: 1,
          primary_field_key: "tarif_klaim",
          primary_evidence_id: "ev_doc12_p1_tarif_klaim",
          compare_target: null,
        },
      ];
      return {
        ...b,
        total_elapsed_ms: 4800,
        stages: STAGE_DONE("8/8 PDF native • 100% terbaca", "8 jenis dokumen • 44 field valid", "12/12 lolos", "Selaras", "Skor 100/100 • APPROVED", [900, 1600, 2000, 300]),
        verdict: "APPROVED",
        verdict_title: "APPROVED — Lolos verifikasi dokumen simulasi",
        verdict_reason: "Seluruh 8 dokumen inti lengkap, billing cocok Rp7.850.000, dan tidak ada indikasi duplikasi.",
        recommended_action: "Lanjutkan ke proses verifikasi klaim berikutnya.",
        cta_finding_id: "f_fin_match",
        scores: {
          total: 100,
          threshold: 90,
          components: comps([20, 20, 32, 32], [40, 40, 32, 32], [40, 40, 12, 12], ["32/32 area sumber wajib terbaca", "32/32 slot bukti wajib terisi", "12/12 aturan lolos"]),
          fraud_flag: { escalated: false, label: "Bersih • 0 eskalasi" },
          judge_status: "Selaras",
        },
        findings,
        rules: patchRules(baseRules(), { "FIN-01": { finding_id: "f_fin_match" } }),
        ai_judge: {
          status: "Selaras",
          summary_id:
            "Diagnosis Pneumonia unspecified (J18.9) pada Resume Medis DOC-03 dan E-Klaim DOC-12 didukung leukositosis 12.500 /uL (DOC-05) serta opasitas basal kanan pada foto toraks (DOC-06). Nominal billing dan kuitansi konsisten; tidak ditemukan anomali duplikasi.",
          recommended_next_step: "Tidak ada tindak lanjut dokumen. Berkas siap diproses.",
          model: "openai/gpt-4o-mini",
          citations: [
            { label: "DOC-03 Diagnosis J18.9", doc_id: "DOC-03", page_num: 1, field_key: "diagnosis_akhir", finding_id: null },
            { label: "DOC-05 Leukosit 12.500", doc_id: "DOC-05", page_num: 1, field_key: "leukosit", finding_id: null },
            { label: "DOC-06 Opasitas basal", doc_id: "DOC-06", page_num: 1, field_key: "kesimpulan", finding_id: null },
            { label: "DOC-09 Rp7.850.000", doc_id: "DOC-09", page_num: 1, field_key: "nominal", finding_id: "f_fin_match" },
          ],
        },
        audit: { ...b.audit, machine_recommendation: "APPROVED • Skor 100/100 • tanpa hard gate" },
      };
    }

    case "s3_fraud": {
      const b = base(runId, scenarioId, [t076(), doc01("sep_tertutup"), doc03(), doc05(), doc06(), doc08(), doc12()]);
      const findings: FindingItem[] = [
        {
          id: "f_dup_receipt",
          severity: "fraud",
          badge: "Hard gate • Duplikat",
          title: "Kuitansi UJI-KWT-0001 (Rp7.850.000) terlampir ganda secara identik",
          description: "Halaman 1 dan 3 pada T076_paket_duplikat.pdf memiliki image hash identik dan nomor transaksi sama. Total billing RS tetap Rp7.850.000 (tidak digandakan).",
          rule_id: "AF-01",
          regulatory_ref: null,
          primary_doc_id: "T076",
          primary_page_num: 1,
          primary_field_key: "nomor_kuitansi",
          primary_evidence_id: "ev_t076_p1_nomor_kuitansi",
          compare_target: {
            label: "Kuitansi berulang T076",
            left_title: "T076 • Kuitansi",
            left_doc_id: "T076",
            left_page_num: 1,
            left_field_key: "nomor_kuitansi",
            left_raw_value: "UJI-KWT-0001",
            right_title: "T076 • Kuitansi (lampiran ulang)",
            right_doc_id: "T076",
            right_page_num: 3,
            right_field_key: "nomor_kuitansi",
            right_raw_value: "UJI-KWT-0001",
          },
        },
        {
          id: "f_sep_tertutup",
          severity: "blocking",
          badge: "Tertutup • Paralel",
          title: "Nomor SEP pada DOC-01 tertutup",
          description: "T061 menutup nilai No. SEP. Temuan kelengkapan tetap dicatat paralel bersama eskalasi antifraud.",
          rule_id: "KLP-01",
          regulatory_ref: "PerBPJS 7/2018 Ps. 20a",
          primary_doc_id: "DOC-01",
          primary_page_num: 1,
          primary_field_key: "no_sep",
          primary_evidence_id: "ev_doc01_p1_no_sep",
          compare_target: null,
        },
      ];
      return {
        ...b,
        total_elapsed_ms: 7100,
        stages: STAGE_DONE("T076 (3 hal.) + T061 + 5 master", "Hash gambar identik hal. 1 & 3", "Hard gate antifraud", "Perlu tinjauan", "INDIKASI FRAUD • Skor 81/100", [1900, 2200, 2600, 400]),
        verdict: "INDIKASI FRAUD",
        verdict_title: "INDIKASI FRAUD — Eskalasi tinjauan antifraud",
        verdict_reason: "Kuitansi UJI-KWT-0001 muncul identik pada halaman 1 dan 3 (T076); No. SEP DOC-01 juga tertutup.",
        recommended_action: "Eskalasi ke tim antifraud & minta klarifikasi lampiran kuitansi ke RS.",
        cta_finding_id: "f_dup_receipt",
        scores: {
          total: 81,
          threshold: 90,
          components: comps([18, 20, 30, 32], [36, 40, 29, 32], [27, 40, 8, 12], ["30/32 area terbaca (SEP tertutup)", "29/32 slot bukti wajib terisi", "8/12 lolos • 1 hard gate • 1 gagal"]),
          fraud_flag: { escalated: true, label: "ESKALASI ANTIFRAUD" },
          judge_status: "Perlu tinjauan",
        },
        findings,
        rules: patchRules(baseRules(), {
          "AF-01": { status: "Eskalasi", hard_gate: "fraud", doc_id: "T076", finding_id: "f_dup_receipt", detail: "Hash hal. 1 = hal. 3 • UJI-KWT-0001 ×2." },
          "KLP-01": { status: "Gagal", hard_gate: "incomplete", finding_id: "f_sep_tertutup", detail: "Nilai No. SEP tertutup." },
          "ID-02": { status: "Belum pasti", detail: "No. SEP DOC-01 tidak terbaca untuk dicocokkan." },
          "KRN-02": { doc_id: "T076", detail: "27/11/2026 (hal. 1)." },
          "FIN-01": { status: "Terjaga", doc_id: "T076", name: "Deduplikasi total billing RS (tetap Rp7.850.000, tidak dobel)", finding_id: "f_dup_receipt", detail: "Halaman duplikat tidak dijumlahkan." },
          "FIN-02": { doc_id: "T076", page_num: 2, detail: "Nota hal. 2 Rp350.000 cocok." },
        }),
        ai_judge: {
          status: "Perlu tinjauan",
          summary_id:
            "Terdeteksi lampiran kuitansi berulang identik (UJI-KWT-0001 pada T076 hal. 1 dan 3; hal. 2 adalah Nota Lab Rp350.000). Pengulangan membuktikan duplikasi berkas dalam paket; penagihan ganda perlu klarifikasi tim antifraud. No. SEP DOC-01 tertutup sehingga perlu dokumen asli.",
          recommended_next_step: "Eskalasi antifraud; jangan menjumlahkan halaman duplikat.",
          model: "openai/gpt-4o-mini",
          citations: [
            { label: "T076 hal. 1 vs hal. 3", doc_id: "T076", page_num: 1, field_key: "nomor_kuitansi", finding_id: "f_dup_receipt" },
            { label: "T076 hal. 2 Nota Lab", doc_id: "T076", page_num: 2, field_key: "jumlah", finding_id: null },
            { label: "DOC-01 SEP tertutup", doc_id: "DOC-01", page_num: 1, field_key: "no_sep", finding_id: "f_sep_tertutup" },
          ],
        },
        audit: { ...b.audit, machine_recommendation: "INDIKASI FRAUD • Hard gate duplikasi • Skor 81/100" },
      };
    }

    case "s4_handwritten": {
      const b = base(runId, scenarioId, [doc10("missing_date"), doc05("lowlight"), doc03("handwritten"), doc01(), doc06(), doc08(), doc09(), doc12()]);
      const findings: FindingItem[] = [
        {
          id: "f_m05_date",
          severity: "blocking",
          badge: "Kosong • Penghalang",
          title: "Tanggal pelayanan pada Nota tulisan tangan (M05) kosong",
          description: "Diproses dari pixel gambar. VLM crop mengonfirmasi baris tanggal benar-benar tidak diisi — bukan kegagalan OCR.",
          rule_id: "KRN-03",
          regulatory_ref: null,
          primary_doc_id: "M05",
          primary_page_num: 1,
          primary_field_key: "tanggal",
          primary_evidence_id: "ev_m05_p1_tanggal",
          compare_target: null,
        },
        {
          id: "f_m08_lowlight",
          severity: "warning",
          badge: "Tidak terbaca • Foto gelap",
          title: "Angka Leukosit pada foto Hasil Lab (M08) di bawah ambang keyakinan",
          description: "Koreksi kontras diterapkan, namun area angka masih buram (confidence 54%). Sistem abstain secara jujur agar diverifikasi manusia.",
          rule_id: "QLT-01",
          regulatory_ref: null,
          primary_doc_id: "M08",
          primary_page_num: 1,
          primary_field_key: "leukosit",
          primary_evidence_id: "ev_m08_p1_leukosit",
          compare_target: null,
        },
        {
          id: "f_m01_ok",
          severity: "pass",
          badge: "Tulisan tangan terbaca",
          title: "Resume Medis tulisan tangan (M01) berhasil diekstrak",
          description: "Diagnosis \"Pneumonia unspecified - J18.9\" dan identitas pasien terbaca dengan confidence 93%.",
          rule_id: "KLP-02",
          regulatory_ref: "PerBPJS 7/2018 Ps. 20b",
          primary_doc_id: "M01",
          primary_page_num: 1,
          primary_field_key: "diagnosis_akhir",
          primary_evidence_id: "ev_m01_p1_diagnosis_akhir",
          compare_target: null,
        },
      ];
      const rules = patchRules(baseRules(), {
        "KLP-02": { doc_id: "M01", finding_id: "f_m01_ok", detail: "J18.9 terbaca dari tulisan tangan (93%)." },
        "KLP-03": { status: "Belum pasti", doc_id: "M08", finding_id: "f_m08_lowlight", detail: "Leukosit tidak terbaca pada foto gelap." },
        "FIN-02": { doc_id: "M05", detail: "Rp350.000 = Rp350.000." },
        "KRN-01": { doc_id: "M01" },
        "KLN-01": { status: "Belum pasti", doc_id: "M08", field_key: "leukosit", detail: "Dukungan lab belum dapat dikonfirmasi." },
      });
      rules.splice(8, 0, rule("KRN-03", "Kronologi", "Tanggal pelayanan wajib terisi pada Nota DOC-10 (M05)", "Gagal", { hard_gate: "incomplete", doc_id: "M05", field_key: "tanggal", finding_id: "f_m05_date", detail: "Baris tanggal kosong." }));
      rules.push(rule("QLT-01", "Kualitas", "Keterbacaan nilai lab wajib pada foto DOC-05 (M08)", "Gagal", { doc_id: "M08", field_key: "leukosit", finding_id: "f_m08_lowlight", detail: "Confidence 54% < ambang 80%." }));
      return {
        ...b,
        total_elapsed_ms: 11400,
        stages: STAGE_DONE("Render pixel + VLM crop (M01/M05/M08)", "M01 terbaca • M05 tgl kosong • M08 gelap", "9/14 lolos • 2 gagal", "Bukti tidak cukup", "DATA KURANG • Skor 71/100", [4600, 3800, 2600, 400]),
        verdict: "DATA KURANG",
        verdict_title: "DATA KURANG — Tulisan tangan & foto perlu kelengkapan",
        verdict_reason: "Nota tulisan tangan M05 tidak bertanggal dan angka Leukosit pada foto lab M08 tidak terbaca.",
        recommended_action: "Minta nota bertanggal & foto ulang hasil lab dengan pencahayaan cukup.",
        cta_finding_id: "f_m05_date",
        scores: {
          total: 71,
          threshold: 90,
          components: comps([15, 20, 24, 32], [30, 40, 24, 32], [26, 40, 9, 14], ["Foto gelap M08 menurunkan keterbacaan", "Tanggal nota M05 kosong", "9/14 lolos • 2 gagal • 3 belum pasti"]),
          fraud_flag: { escalated: false, label: "Bersih • 0 eskalasi" },
          judge_status: "Bukti tidak cukup",
        },
        findings,
        rules,
        ai_judge: {
          status: "Bukti tidak cukup",
          summary_id:
            "Resume Medis tulisan tangan (M01) terbaca jelas dan konsisten dengan J18.9. Namun Nota (M05) tidak mencantumkan tanggal pelayanan dan foto Hasil Lab (M08) terlalu gelap untuk mengonfirmasi leukositosis. Penilaian klinis belum dapat dinyatakan selaras.",
          recommended_next_step: "Minta nota bertanggal dan foto ulang hasil laboratorium.",
          model: "openai/gpt-4o-mini",
          citations: [
            { label: "M01 Diagnosis tulisan tangan", doc_id: "M01", page_num: 1, field_key: "diagnosis_akhir", finding_id: "f_m01_ok" },
            { label: "M05 Tanggal kosong", doc_id: "M05", page_num: 1, field_key: "tanggal", finding_id: "f_m05_date" },
            { label: "M08 Leukosit buram", doc_id: "M08", page_num: 1, field_key: "leukosit", finding_id: "f_m08_lowlight" },
          ],
        },
        audit: { ...b.audit, ocr_engine: "RapidOCR (render 180 DPI) + VLM crop (GLM-4.6V)", machine_recommendation: "DATA KURANG • Skor 71/100 • 2 penghalang kelengkapan" },
      };
    }

    case "s2_missing":
    default: {
      const b = base(runId, "s2_missing", [doc03("diag_kosong"), doc09("tgl_tertutup"), doc12("Pembanding"), doc01(), doc05(), doc06(), doc08(), doc10()]);
      const findings: FindingItem[] = [
        {
          id: "f_diag_kosong",
          severity: "blocking",
          badge: "Kosong • Penghalang",
          title: "Diagnosis akhir utama pada Resume Medis (DOC-03) belum terisi",
          description: "E-Klaim DOC-12 mencantumkan J18.9, namun kotak diagnosis akhir pada sumber klinis DOC-03 kosong. Sistem tidak mengisi otomatis (anti-halusinasi).",
          rule_id: "KLP-02",
          regulatory_ref: "PerBPJS 7/2018 Ps. 20b",
          primary_doc_id: "DOC-03",
          primary_page_num: 1,
          primary_field_key: "diagnosis_akhir",
          primary_evidence_id: "ev_doc03_p1_diagnosis_akhir",
          compare_target: {
            label: "Diagnosis: Resume Medis vs E-Klaim",
            left_title: "DOC-03 • Resume Medis",
            left_doc_id: "DOC-03",
            left_page_num: 1,
            left_field_key: "diagnosis_akhir",
            left_raw_value: null,
            right_title: "DOC-12 • Luaran E-Klaim",
            right_doc_id: "DOC-12",
            right_page_num: 1,
            right_field_key: "diagnosis_utama",
            right_raw_value: "J18.9 - Pneumonia unspecified",
          },
        },
        {
          id: "f_tgl_tertutup",
          severity: "blocking",
          badge: "Tertutup • Penghalang",
          title: "Tanggal transaksi pada Kuitansi (DOC-09) tertutup",
          description: "Area tanggal pada T056 tertutup kotak gelap sehingga kronologi pembayaran tidak dapat diverifikasi.",
          rule_id: "KRN-02",
          regulatory_ref: null,
          primary_doc_id: "DOC-09",
          primary_page_num: 1,
          primary_field_key: "tanggal",
          primary_evidence_id: "ev_doc09_p1_tanggal",
          compare_target: null,
        },
        {
          id: "f_fin_ok",
          severity: "pass",
          badge: "Rekonsiliasi cocok",
          title: "Nominal billing tetap cocok Rp7.850.000",
          description: "Total billing DOC-08 sama dengan nominal kuitansi DOC-09 meskipun tanggalnya tertutup.",
          rule_id: "FIN-01",
          regulatory_ref: null,
          primary_doc_id: "DOC-09",
          primary_page_num: 1,
          primary_field_key: "nominal",
          primary_evidence_id: "ev_doc09_p1_nominal",
          compare_target: {
            label: "Rekonsiliasi Rp7.850.000",
            left_title: "DOC-08 • Rincian Billing",
            left_doc_id: "DOC-08",
            left_page_num: 1,
            left_field_key: "total_billing",
            left_raw_value: "Rp7.850.000",
            right_title: "DOC-09 • Kuitansi",
            right_doc_id: "DOC-09",
            right_page_num: 1,
            right_field_key: "nominal",
            right_raw_value: "Rp7.850.000",
          },
        },
      ];
      return {
        ...b,
        total_elapsed_ms: 6200,
        stages: STAGE_DONE("8 PDF (2 scan anomali) • 180 DPI", "42 valid • 1 kosong • 1 tertutup", "9/12 lolos • 2 gagal", "Bukti tidak cukup", "DATA KURANG • Skor 78/100", [1500, 2100, 2300, 300]),
        verdict: "DATA KURANG",
        verdict_title: "DATA KURANG — Perlu kelengkapan berkas",
        verdict_reason: "Diagnosis akhir utama pada Resume Medis (DOC-03) kosong dan tanggal Kuitansi (DOC-09) tertutup.",
        recommended_action: "Minta Resume Medis lengkap & kuitansi bertanggal ke RS Nusa Arunika.",
        cta_finding_id: "f_diag_kosong",
        scores: {
          total: 78,
          threshold: 90,
          components: comps([19, 20, 31, 32], [31, 40, 25, 32], [28, 40, 9, 12], ["31/32 area terbaca (1 tertutup)", "25/32 slot bukti wajib terisi", "9/12 lolos • 2 gagal • 1 belum pasti"]),
          fraud_flag: { escalated: false, label: "Bersih • 0 eskalasi" },
          judge_status: "Bukti tidak cukup",
        },
        findings,
        rules: patchRules(baseRules(), {
          "KLP-02": { status: "Gagal", hard_gate: "incomplete", finding_id: "f_diag_kosong", detail: "Kotak diagnosis akhir kosong." },
          "KRN-02": { status: "Gagal", hard_gate: "incomplete", finding_id: "f_tgl_tertutup", detail: "Tanggal tertutup blok gelap." },
          "KLN-01": { status: "Belum pasti", doc_id: "DOC-03", field_key: "diagnosis_akhir", finding_id: "f_diag_kosong", detail: "DOC-03 kosong; tidak dapat dicocokkan dengan J18.9." },
          "FIN-01": { finding_id: "f_fin_ok" },
        }),
        ai_judge: {
          status: "Bukti tidak cukup",
          summary_id:
            "Data penunjang (Lab & Radiologi) dan luaran E-Klaim konsisten mengarah ke Pneumonia (J18.9), tetapi Resume Medis DOC-03 tidak memiliki diagnosis akhir tertulis dan Kuitansi DOC-09 tidak menampilkan tanggal transaksi. AI tidak mengisi kekosongan dari dokumen lain.",
          recommended_next_step: "Minta Resume Medis lengkap dan kuitansi dengan tanggal terbaca dari RS Nusa Arunika.",
          model: "openai/gpt-4o-mini",
          citations: [
            { label: "DOC-03 kotak kosong", doc_id: "DOC-03", page_num: 1, field_key: "diagnosis_akhir", finding_id: "f_diag_kosong" },
            { label: "DOC-12 J18.9", doc_id: "DOC-12", page_num: 1, field_key: "diagnosis_utama", finding_id: null },
            { label: "DOC-09 tanggal tertutup", doc_id: "DOC-09", page_num: 1, field_key: "tanggal", finding_id: "f_tgl_tertutup" },
          ],
        },
        audit: { ...b.audit, machine_recommendation: "DATA KURANG • Skor 78/100 • 2 penghalang kelengkapan" },
      };
    }
  }
}
