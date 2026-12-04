import type { CompareTarget, DocumentArtifact, ExtractedField, FindingSeverity, RunSnapshot } from "../types";

export type View = "ringkasan" | "bukti" | "riwayat";
export type InspectorTab = "fields" | "ocr" | "json";

export interface NavOrigin {
  kind: "finding" | "rule" | "citation" | "cta";
  /** DOM id to scroll back to on "Kembali ke temuan". */
  anchorId: string;
  label: string;
}

export interface EvidenceTarget {
  docId: string;
  page?: number | null;
  fieldKey?: string | null;
  evidenceId?: string | null;
  compare?: CompareTarget | null;
  compareSeverity?: FindingSeverity | null;
  origin?: NavOrigin | null;
}

export interface EvidenceState {
  docId: string | null;
  page: number;
  fieldKey: string | null;
  evidenceId: string | null;
  compare: CompareTarget | null;
  compareSeverity: FindingSeverity | null;
  compareOn: boolean;
  origin: NavOrigin | null;
}

export const EMPTY_EVIDENCE: EvidenceState = {
  docId: null,
  page: 1,
  fieldKey: null,
  evidenceId: null,
  compare: null,
  compareSeverity: null,
  compareOn: false,
  origin: null,
};

export interface ZoomState {
  /** "width" = scale relative to fit-to-width; "page" = whole page fits the viewport. */
  mode: "width" | "page";
  scale: number;
}

export const ZOOM_STEPS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 2.5, 3];

export function findDoc(snap: RunSnapshot | null, docId: string | null | undefined): DocumentArtifact | undefined {
  if (!snap || !docId) return undefined;
  return snap.documents.find((d) => d.doc_id === docId) ?? snap.documents.find((d) => d.doc_type === docId);
}

export function findField(
  doc: DocumentArtifact | undefined,
  opts: { key?: string | null; page?: number | null; evidenceId?: string | null },
): ExtractedField | undefined {
  if (!doc) return undefined;
  if (opts.evidenceId) {
    const byEv = doc.fields.find((f) => f.evidence_id === opts.evidenceId);
    if (byEv) return byEv;
  }
  if (!opts.key) return undefined;
  const k = opts.key.toLowerCase();
  const same = (f: ExtractedField) => f.key.toLowerCase() === k || f.label.toLowerCase() === k;
  return (opts.page != null ? doc.fields.find((f) => same(f) && f.page_num === opts.page) : undefined) ?? doc.fields.find(same);
}

/** Every evidence id that can be cited by a reviewer (non-valid fields first). */
export function citableEvidence(snap: RunSnapshot): Array<{ id: string; label: string; status: string }> {
  const out: Array<{ id: string; label: string; status: string }> = [];
  const seen = new Set<string>();
  const push = (id: string | null | undefined, label: string, status: string) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push({ id, label, status });
  };
  for (const f of snap.findings) {
    if (f.severity === "pass") continue;
    const doc = findDoc(snap, f.primary_doc_id);
    const fld = findField(doc, { key: f.primary_field_key, page: f.primary_page_num, evidenceId: f.primary_evidence_id });
    const pg = (doc?.page_count ?? 1) > 1 ? ` h.${f.primary_page_num}` : "";
    push(f.primary_evidence_id ?? fld?.evidence_id, `${f.primary_doc_id}${pg} • ${fld?.label ?? f.primary_field_key ?? "Hal. " + f.primary_page_num}`, fld?.status ?? f.badge);
  }
  for (const d of snap.documents) {
    for (const fl of d.fields) {
      if (fl.status !== "Valid") push(fl.evidence_id, `${d.doc_id}${d.page_count > 1 ? ` h.${fl.page_num}` : ""} • ${fl.label}`, fl.status);
    }
  }
  return out;
}
