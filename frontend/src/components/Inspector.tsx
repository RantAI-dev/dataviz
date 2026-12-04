import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Braces, FileText, ListTree, RotateCw, ScanText, TriangleAlert } from "lucide-react";
import type { DocumentArtifact, ExtractedField } from "../types";
import { cx, formatPercent, shortHash } from "../lib/format";
import { fieldStatusVisual, TONE } from "../lib/status";
import type { InspectorTab } from "../lib/evidence";
import { CopyButton, EmptyState, Mono, StatusBadge } from "./ui";

export function Inspector({
  doc,
  pageNum,
  selected,
  tab,
  onTab,
  onSelectField,
}: {
  doc: DocumentArtifact | undefined;
  pageNum: number;
  selected: ExtractedField | undefined;
  tab: InspectorTab;
  onTab: (t: InspectorTab) => void;
  onSelectField: (f: ExtractedField) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex gap-1 rounded-lg bg-subtle p-1" role="tablist" aria-label="Inspector">
        <SubTab active={tab === "fields"} onClick={() => onTab("fields")} icon={<ListTree size={13} />} label="Field terstruktur" />
        <SubTab active={tab === "ocr"} onClick={() => onTab("ocr")} icon={<ScanText size={13} />} label="Teks OCR" />
        <SubTab active={tab === "json"} onClick={() => onTab("json")} icon={<Braces size={13} />} label="JSON" />
      </div>
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-0.5 scrollbar-thin">
        {!doc ? (
          <EmptyState icon={<FileText size={22} />} title="Pilih dokumen">
            Pilih dokumen di rail kiri atau klik temuan pada Ringkasan.
          </EmptyState>
        ) : tab === "fields" ? (
          <FieldsTab doc={doc} selected={selected} onSelectField={onSelectField} pageNum={pageNum} />
        ) : tab === "ocr" ? (
          <OcrTab doc={doc} pageNum={pageNum} selected={selected} />
        ) : (
          <JsonTab doc={doc} selected={selected} />
        )}
      </div>
    </div>
  );
}

function SubTab({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cx(
        "inline-flex flex-auto items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1.5 text-[13px] font-semibold transition-colors",
        active ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink",
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function SelectedFieldCard({ f }: { f: ExtractedField }) {
  const v = fieldStatusVisual(f.status);
  const t = TONE[v.tone];
  const empty = f.raw_value == null || f.raw_value === "";
  return (
    <div className={cx("rounded-lg border-[1.5px] p-3.5", t.border, "bg-surface")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[12.5px] font-bold uppercase tracking-wide text-muted">Field terpilih</div>
          <div className="text-[17px] font-bold leading-snug">{f.label}</div>
        </div>
        <StatusBadge visual={v} size="sm" />
      </div>
      <div className={cx("mt-2 rounded-md border px-3 py-2", empty ? `${t.bg} ${t.border} border-dashed` : "border-line bg-canvas")}>
        <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">Nilai mentah (raw)</div>
        {empty ? (
          <div className={cx("mt-0.5 text-[15px] font-semibold italic", t.text)}>— {f.status === "Valid" ? "kosong" : f.status.toLowerCase()} pada halaman sumber —</div>
        ) : (
          <div className="mt-0.5 break-words text-[18px] font-bold leading-snug num">{f.raw_value}</div>
        )}
        {f.normalized_value && f.normalized_value !== f.raw_value && (
          <div className="mt-1 text-[13.5px] text-muted">
            Normalisasi: <Mono className="text-ink">{f.normalized_value}</Mono>
          </div>
        )}
      </div>
      {f.empty_reason && (
        <div className={cx("mt-2 flex gap-2 rounded-md px-2.5 py-2 text-[13.5px] leading-snug", t.bg, t.text)}>
          <TriangleAlert size={15} className="mt-0.5 shrink-0" />
          <span className="font-semibold">{f.empty_reason}</span>
        </div>
      )}
      <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13.5px]">
        <dt className="text-muted">Halaman</dt>
        <dd className="text-right font-semibold num">Hal. {f.page_num}</dd>
        <dt className="text-muted">Metode</dt>
        <dd className="text-right font-semibold">{f.method}</dd>
        <dt className="text-muted">Keyakinan</dt>
        <dd className="flex items-center justify-end gap-2 font-semibold num">
          {f.confidence != null && (
            <span className="h-1.5 w-14 overflow-hidden rounded-full bg-subtle">
              <span className={cx("block h-full rounded-full", f.confidence >= 0.8 ? "bg-ok" : "bg-warn")} style={{ width: `${f.confidence * 100}%` }} />
            </span>
          )}
          {f.confidence_label || formatPercent(f.confidence)}
        </dd>
        <dt className="text-muted">Wajib</dt>
        <dd className="text-right font-semibold">{f.required ? "Ya" : "Tidak"}</dd>
        <dt className="text-muted">Evidence ID</dt>
        <dd className="text-right">
          <Mono className="text-ink-2">{f.evidence_id}</Mono>
        </dd>
        {f.bbox && (
          <>
            <dt className="text-muted">BBox</dt>
            <dd className="text-right">
              <Mono className="text-ink-2">
                [{f.bbox.x0.toFixed(3)}, {f.bbox.y0.toFixed(3)}, {f.bbox.x1.toFixed(3)}, {f.bbox.y1.toFixed(3)}]
              </Mono>
            </dd>
          </>
        )}
      </dl>
    </div>
  );
}

function FieldsTab({ doc, selected, onSelectField, pageNum }: { doc: DocumentArtifact; selected: ExtractedField | undefined; onSelectField: (f: ExtractedField) => void; pageNum: number }) {
  const [filter, setFilter] = useState<"all" | "review">("all");
  const flagged = doc.fields.filter((f) => f.status !== "Valid");
  const list = filter === "review" ? flagged : doc.fields;
  const pages = useMemo(() => Array.from(new Set(list.map((f) => f.page_num))).sort((a, b) => a - b), [list]);
  return (
    <div className="space-y-3">
      {selected ? (
        <SelectedFieldCard f={selected} />
      ) : (
        <div className="rounded-lg border border-dashed border-line px-3 py-3 text-[14px] text-muted">Klik kotak sorotan pada halaman atau field di bawah untuk melihat provenance lengkap.</div>
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="text-[12.5px] font-bold uppercase tracking-wide text-muted">{doc.fields.length} field diekstrak</div>
        <div className="flex rounded-md border border-line p-0.5 text-[12.5px] font-semibold">
          <button type="button" onClick={() => setFilter("all")} className={cx("rounded px-2 py-0.5", filter === "all" ? "bg-brand text-white" : "text-muted")}>
            Semua
          </button>
          <button type="button" onClick={() => setFilter("review")} className={cx("rounded px-2 py-0.5", filter === "review" ? "bg-brand text-white" : "text-muted")}>
            Perlu tinjauan ({flagged.length})
          </button>
        </div>
      </div>
      {list.length === 0 && <div className="py-3 text-center text-[14px] text-muted">Tidak ada field pada filter ini.</div>}
      {pages.map((p) => (
        <Fragment key={p}>
          {(doc.page_count > 1 || pages.length > 1) && (
            <div className={cx("flex items-center gap-2 pt-1 text-[12.5px] font-bold uppercase tracking-wide", p === pageNum ? "text-brand" : "text-faint")}>
              Halaman {p} {p === pageNum && <span className="font-semibold normal-case">• sedang dilihat</span>}
              <span className="h-px flex-1 bg-line" />
            </div>
          )}
          <ul className="space-y-1.5">
            {list
              .filter((f) => f.page_num === p)
              .map((f) => {
                const v = fieldStatusVisual(f.status);
                const sel = selected?.evidence_id === f.evidence_id;
                return (
                  <li key={f.evidence_id}>
                    <button
                      type="button"
                      onClick={() => onSelectField(f)}
                      className={cx(
                        "w-full rounded-lg border px-3 py-2 text-left transition-colors",
                        sel ? "border-brand bg-brand-tint/60 shadow-[0_0_0_1px_var(--color-brand)]" : "border-line-soft bg-surface hover:border-brand-line",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13.5px] font-semibold text-ink-2">
                          {f.label}
                          {f.required && <span className="ml-1 text-risk" title="Wajib">*</span>}
                        </span>
                        <StatusBadge visual={v} size="xs" />
                      </div>
                      {f.raw_value ? (
                        <div className="mt-0.5 break-words text-[15px] font-semibold leading-snug num">{f.raw_value}</div>
                      ) : (
                        <div className={cx("mt-0.5 text-[14px] italic", TONE[v.tone].text)}>{f.empty_reason ? f.empty_reason : `(${f.status})`}</div>
                      )}
                      <div className="mt-0.5 text-[12px] text-faint">
                        {f.method} • {f.confidence_label || formatPercent(f.confidence)}
                        {!f.bbox && " • tanpa bbox"}
                      </div>
                    </button>
                  </li>
                );
              })}
          </ul>
        </Fragment>
      ))}
    </div>
  );
}

function highlight(text: string, needle: string | null | undefined) {
  if (!needle || needle.length < 3) return text;
  const idx = text.toLowerCase().indexOf(needle.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-sm bg-[#ffe7a3] px-0.5 text-ink">{text.slice(idx, idx + needle.length)}</mark>
      {text.slice(idx + needle.length)}
    </>
  );
}

function OcrTab({ doc, pageNum, selected }: { doc: DocumentArtifact; pageNum: number; selected: ExtractedField | undefined }) {
  const page = doc.pages.find((p) => p.page_num === pageNum) ?? doc.pages[0];
  if (!page) return <EmptyState icon={<ScanText size={22} />} title="Teks OCR belum tersedia" />;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-[13px]">
        <Meta k="Halaman" v={`${page.page_num} / ${doc.page_count}`} />
        <Meta k="Rotasi" v={<span className="inline-flex items-center gap-1"><RotateCw size={12} /> {page.rotation_deg}°</span>} />
        <Meta k="Metode" v={doc.extraction_method} />
        <Meta k="Halaman kosong" v={page.is_blank ? "Ya" : "Tidak"} />
        <div className="col-span-2">
          <Meta k="Kualitas" v={page.quality_note || "Normal • tidak ada catatan kualitas"} />
        </div>
        <div className="col-span-2">
          <Meta k="Image SHA-256" v={<Mono>{shortHash(page.image_sha256, 16, 8)}</Mono>} />
        </div>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] font-bold uppercase tracking-wide text-muted">Teks mentah halaman {page.page_num}</span>
        <CopyButton text={page.raw_ocr_text || ""} />
      </div>
      <pre className="code-scroll max-h-[520px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-[#f6f8f9] p-3 font-mono text-[12.5px] leading-relaxed text-ink">
        {page.raw_ocr_text ? highlight(page.raw_ocr_text, selected?.page_num === page.page_num ? selected?.raw_value : null) : "(Tidak ada teks terdeteksi pada halaman ini)"}
      </pre>
    </div>
  );
}

function Meta({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="rounded-md border border-line-soft bg-canvas px-2.5 py-1.5">
      <div className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{k}</div>
      <div className="mt-0.5 font-semibold text-ink num">{v}</div>
    </div>
  );
}

function JsonTab({ doc, selected }: { doc: DocumentArtifact; selected: ExtractedField | undefined }) {
  const [scope, setScope] = useState<"field" | "doc">(selected ? "field" : "doc");
  const effective = scope === "field" && selected ? "field" : "doc";
  const json = useMemo(() => {
    if (effective === "field" && selected) return JSON.stringify(selected, null, 2);
    const clean = {
      ...doc,
      pages: doc.pages.map((p) => ({
        ...p,
        image_url: p.image_url.startsWith("data:") ? "data:image/svg+xml;… (pratinjau lokal)" : p.image_url,
        raw_ocr_text: p.raw_ocr_text.length > 400 ? `${p.raw_ocr_text.slice(0, 400)}…` : p.raw_ocr_text,
      })),
    };
    return JSON.stringify(clean, null, 2);
  }, [doc, selected, effective]);
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex rounded-md border border-line p-0.5 text-[12.5px] font-semibold">
          <button type="button" disabled={!selected} onClick={() => setScope("field")} className={cx("rounded px-2 py-0.5 disabled:opacity-40", effective === "field" ? "bg-brand text-white" : "text-muted")}>
            Field terpilih
          </button>
          <button type="button" onClick={() => setScope("doc")} className={cx("rounded px-2 py-0.5", effective === "doc" ? "bg-brand text-white" : "text-muted")}>
            Dokumen
          </button>
        </div>
        <CopyButton text={json} label="Salin JSON" />
      </div>
      <pre className="code-scroll max-h-[620px] overflow-auto rounded-lg border border-line bg-[#f6f8f9] p-3 font-mono text-[12px] leading-relaxed text-ink">
        <JsonHighlight json={json} />
      </pre>
    </div>
  );
}

/** Minimal syntax colouring for canonical JSON (keys, strings, numbers, null/bool). */
function JsonHighlight({ json }: { json: string }) {
  const parts = useMemo(() => {
    const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
    const out: ReactNode[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    let i = 0;
    while ((m = re.exec(json))) {
      if (m.index > last) out.push(json.slice(last, m.index));
      if (m[1] && m[2]) out.push(<span key={i++} className="text-brand">{m[1]}</span>, m[2]);
      else if (m[1]) out.push(<span key={i++} className="text-ok">{m[1]}</span>);
      else if (m[3]) out.push(<span key={i++} className="font-semibold text-risk">{m[3]}</span>);
      else if (m[4]) out.push(<span key={i++} className="text-warn">{m[4]}</span>);
      last = re.lastIndex;
    }
    out.push(json.slice(last));
    return out;
  }, [json]);
  return <>{parts}</>;
}
