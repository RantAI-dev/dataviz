import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Equal,
  FileText,
  Focus,
  Maximize,
  Minus,
  PanelRight,
  Plus,
  SquareDashed,
  X,
} from "lucide-react";
import type { CompareTarget, DocumentArtifact, ExtractedField, FindingSeverity, RunSnapshot } from "../types";
import { cx } from "../lib/format";
import { docBadgeVisual, fieldStatusVisual, TONE, type Tone } from "../lib/status";
import { findDoc, findField, ZOOM_STEPS, type EvidenceState, type InspectorTab, type ZoomState } from "../lib/evidence";
import { cropRegion, FocusCrop, MiniMap, PageCanvas } from "./PageCanvas";
import { Inspector } from "./Inspector";
import { EmptyState, Mono, StatusBadge } from "./ui";

export interface EvidenceViewProps {
  snapshot: RunSnapshot;
  ev: EvidenceState;
  setEv: (updater: (prev: EvidenceState) => EvidenceState) => void;
  zoom: ZoomState;
  setZoom: (z: ZoomState) => void;
  inspectorTab: InspectorTab;
  setInspectorTab: (t: InspectorTab) => void;
  railOpen: { review: boolean; ok: boolean };
  setRailOpen: (r: { review: boolean; ok: boolean }) => void;
  compareMode: "focus" | "full";
  setCompareMode: (m: "focus" | "full") => void;
  onBack: () => void;
}

export function EvidenceView(p: EvidenceViewProps) {
  const { snapshot, ev, setEv, zoom, setZoom } = p;
  const doc = findDoc(snapshot, ev.docId) ?? snapshot.documents[0];
  const pageNum = doc ? Math.min(Math.max(1, ev.page), Math.max(1, doc.pages.length || doc.page_count)) : 1;
  const page = doc?.pages.find((x) => x.page_num === pageNum) ?? doc?.pages[0];
  const selected = findField(doc, { key: ev.fieldKey, page: pageNum, evidenceId: ev.evidenceId });
  const [drawer, setDrawer] = useState(false);

  const selectField = (f: ExtractedField, docId?: string) => {
    setEv((prev) => ({ ...prev, docId: docId ?? prev.docId ?? doc?.doc_id ?? null, page: f.page_num, fieldKey: f.key, evidenceId: f.evidence_id }));
    if (window.matchMedia("(max-width: 1279px)").matches) setDrawer(true);
  };
  const selectDoc = (d: DocumentArtifact) => {
    setEv((prev) => ({ ...prev, docId: d.doc_id, page: 1, fieldKey: null, evidenceId: null, compareOn: false }));
  };
  const setPage = (n: number) => setEv((prev) => ({ ...prev, page: n, fieldKey: null, evidenceId: null }));

  if (snapshot.documents.length === 0 || !doc) {
    return (
      <div className="rounded-xl border border-line bg-surface">
        <EmptyState icon={<FileText size={22} />} title="Belum ada artefak dokumen">
          Artefak halaman akan muncul setelah tahap 1 (Baca dokumen) selesai.
        </EmptyState>
      </div>
    );
  }

  const compareActive = ev.compareOn && !!ev.compare;
  const pageFields = page ? doc.fields.filter((f) => f.page_num === page.page_num) : [];

  return (
    <div className="space-y-3">
      {ev.origin && <BackBar ev={ev} onBack={p.onBack} />}

      {/* Rail chips for < lg */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin lg:hidden">
        {orderedDocs(snapshot.documents).map((d) => {
          const v = docBadgeVisual(d);
          return (
            <button
              key={d.doc_id}
              type="button"
              onClick={() => selectDoc(d)}
              className={cx("flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-[14px]", d.doc_id === doc.doc_id ? "border-brand bg-brand-tint font-bold" : "border-line bg-surface")}
            >
              <Mono>{d.doc_id}</Mono>
              <StatusBadge visual={v} size="xs" />
            </button>
          );
        })}
      </div>

      <div className="grid h-[clamp(560px,calc(100vh-210px),960px)] grid-cols-1 gap-3 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_340px]">
        <aside className="hidden min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-surface lg:flex">
          <DocRail docs={snapshot.documents} activeId={doc.doc_id} onSelect={selectDoc} open={p.railOpen} setOpen={p.setRailOpen} compare={compareActive ? ev.compare : null} />
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface">
          <ViewerToolbar
            doc={doc}
            pageNum={pageNum}
            onPage={setPage}
            zoom={zoom}
            setZoom={setZoom}
            compareAvailable={!!ev.compare}
            compareOn={compareActive}
            onToggleCompare={() => setEv((prev) => ({ ...prev, compareOn: !prev.compareOn }))}
            compareMode={p.compareMode}
            setCompareMode={p.setCompareMode}
            onOpenDrawer={() => setDrawer(true)}
          />
          <div className="relative min-h-0 flex-1">
            {!compareActive && selected && !selected.bbox && (
              <div className="absolute left-1/2 top-3 z-10 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-lg border border-warn-line bg-warn-tint px-3 py-1.5 text-[13.5px] font-semibold text-warn shadow-pop">
                <SquareDashed size={15} className="shrink-0" />
                <span>
                  {selected.label}: koordinat sumber (bbox) tidak tersedia — periksa nilai & alasan di Inspector.
                </span>
              </div>
            )}
            {compareActive && ev.compare ? (
              <CompareViewer
                snapshot={snapshot}
                compare={ev.compare}
                severity={ev.compareSeverity}
                mode={p.compareMode}
                zoom={zoom}
                selectedEvidenceId={selected?.evidence_id ?? null}
                onSelectField={(f, d) => selectField(f, d)}
                onOpenSingle={(docId, page, key) => setEv((prev) => {
                  const d = findDoc(snapshot, docId);
                  const fld = findField(d, { key, page });
                  return { ...prev, docId, page, fieldKey: fld?.key ?? null, evidenceId: fld?.evidence_id ?? null, compareOn: false };
                })}
              />
            ) : page ? (
              <PageCanvas
                page={page}
                fields={pageFields}
                selectedEvidenceId={selected?.evidence_id ?? null}
                onSelectField={(f) => selectField(f)}
                zoom={zoom}
                focusKey={`${doc.doc_id}:${page.page_num}:${selected?.evidence_id ?? ""}`}
                pageFrameTone={doc.status_badge === "Duplikat" && page.quality_note ? "risk" : null}
                alt={`${doc.display_name} halaman ${page.page_num}`}
              />
            ) : (
              <EmptyState icon={<FileText size={22} />} title="Halaman tidak tersedia" />
            )}
          </div>
          <ViewerFooter doc={doc} pageNum={pageNum} pageFields={pageFields} />
        </section>

        <aside className="hidden min-h-0 flex-col rounded-xl border border-line bg-surface p-3 xl:flex">
          <InspectorHeader doc={doc} />
          <Inspector doc={doc} pageNum={pageNum} selected={selected} tab={p.inspectorTab} onTab={p.setInspectorTab} onSelectField={(f) => selectField(f)} />
        </aside>
      </div>

      {/* Drawer inspector for < xl */}
      {drawer && (
        <div className="fixed inset-0 z-40 xl:hidden" role="dialog" aria-modal="true" aria-label="Inspector">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[min(380px,92vw)] flex-col bg-surface p-3 shadow-pop animate-fade-in">
            <div className="mb-2 flex items-center justify-between">
              <InspectorHeader doc={doc} />
              <button type="button" onClick={() => setDrawer(false)} className="rounded-md p-1.5 text-muted hover:bg-subtle" aria-label="Tutup inspector">
                <X size={18} />
              </button>
            </div>
            <Inspector doc={doc} pageNum={pageNum} selected={selected} tab={p.inspectorTab} onTab={p.setInspectorTab} onSelectField={(f) => selectField(f)} />
          </div>
        </div>
      )}
    </div>
  );
}

function BackBar({ ev, onBack }: { ev: EvidenceState; onBack: () => void }) {
  const kindLabel = ev.origin?.kind === "rule" ? "aturan" : ev.origin?.kind === "citation" ? "sitasi AI" : "temuan";
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-line bg-brand-tint/70 px-3 py-2 animate-fade-in">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-3.5 text-[15px] font-bold text-white shadow-card hover:bg-brand-600"
      >
        <ArrowLeft size={17} strokeWidth={2.6} /> Kembali ke temuan
      </button>
      <div className="min-w-0 flex-1 text-[14.5px]">
        <span className="text-muted">Dari {kindLabel}: </span>
        <span className="font-semibold text-ink">{ev.origin?.label}</span>
      </div>
      {ev.compare && (
        <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-brand">
          <Columns2 size={15} /> {ev.compare.label}
        </span>
      )}
    </div>
  );
}

function orderedDocs(docs: DocumentArtifact[]) {
  return [...docs.filter((d) => d.needs_review), ...docs.filter((d) => !d.needs_review)];
}

function DocRail({
  docs,
  activeId,
  onSelect,
  open,
  setOpen,
  compare,
}: {
  docs: DocumentArtifact[];
  activeId: string;
  onSelect: (d: DocumentArtifact) => void;
  open: { review: boolean; ok: boolean };
  setOpen: (o: { review: boolean; ok: boolean }) => void;
  compare: CompareTarget | null;
}) {
  const review = docs.filter((d) => d.needs_review);
  const ok = docs.filter((d) => !d.needs_review);
  const inCompare = (id: string) => !!compare && (compare.left_doc_id === id || compare.right_doc_id === id);
  const Group = ({ title, items, isOpen, toggle, tone }: { title: string; items: DocumentArtifact[]; isOpen: boolean; toggle: () => void; tone: Tone }) => (
    <div>
      <button type="button" onClick={toggle} className="flex w-full items-center justify-between px-3 py-2 text-left">
        <span className={cx("flex items-center gap-1.5 text-[12.5px] font-bold uppercase tracking-wide", TONE[tone].text)}>
          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {title}
        </span>
        <span className={cx("rounded-full px-1.5 text-[12px] font-bold num", TONE[tone].bg, TONE[tone].text)}>{items.length}</span>
      </button>
      {isOpen && (
        <ul className="space-y-1 px-2 pb-2">
          {items.map((d) => {
            const v = docBadgeVisual(d);
            const active = d.doc_id === activeId;
            const flagged = d.fields.filter((f) => f.status !== "Valid").length;
            const name = d.display_name.includes("•") ? d.display_name.split("•").slice(1).join("•").trim() : d.display_name;
            return (
              <li key={d.doc_id}>
                <button
                  type="button"
                  onClick={() => onSelect(d)}
                  className={cx(
                    "relative w-full rounded-lg border px-2.5 py-2 text-left transition-colors",
                    active ? "border-brand bg-brand-tint/70 shadow-[0_0_0_1px_var(--color-brand)]" : "border-transparent hover:border-line hover:bg-canvas",
                  )}
                >
                  {inCompare(d.doc_id) && <span className="absolute right-1.5 top-1.5 text-brand" title="Dalam perbandingan"><Columns2 size={13} /></span>}
                  <div className="flex items-center gap-1.5">
                    <Mono className="font-bold text-ink">{d.doc_id}</Mono>
                    {d.page_count > 1 && <span className="text-[11.5px] text-faint num">{d.page_count} hal.</span>}
                  </div>
                  <div className="truncate text-[14px] font-semibold leading-snug">{name}</div>
                  <div className="mt-1 flex items-center justify-between gap-1">
                    <StatusBadge visual={v} size="xs" />
                    {flagged > 0 && <span className="text-[11.5px] font-semibold text-warn num">{flagged} field</span>}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
  return (
    <>
      <div className="border-b border-line px-3 py-2.5">
        <div className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted">Dokumen klaim</div>
        <div className="text-[13px] text-faint num">{docs.length} berkas • {docs.reduce((n, d) => n + d.page_count, 0)} halaman</div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        {review.length > 0 && <Group title="Perlu ditinjau" items={review} isOpen={open.review} toggle={() => setOpen({ ...open, review: !open.review })} tone="warn" />}
        {ok.length > 0 && <Group title="Lolos" items={ok} isOpen={open.ok} toggle={() => setOpen({ ...open, ok: !open.ok })} tone="ok" />}
      </div>
    </>
  );
}

function InspectorHeader({ doc }: { doc: DocumentArtifact }) {
  return (
    <div className="mb-2.5 min-w-0">
      <div className="text-[12.5px] font-bold uppercase tracking-[0.06em] text-muted">Inspector</div>
      <div className="truncate text-[15px] font-bold">{doc.display_name}</div>
    </div>
  );
}

function ToolBtn({ onClick, disabled, title, children, active }: { onClick: () => void; disabled?: boolean; title: string; children: ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={cx(
        "inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-md px-2 text-[13.5px] font-semibold transition-colors disabled:opacity-35",
        active ? "bg-brand text-white" : "text-ink-2 hover:bg-subtle hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function ViewerToolbar({
  doc,
  pageNum,
  onPage,
  zoom,
  setZoom,
  compareAvailable,
  compareOn,
  onToggleCompare,
  compareMode,
  setCompareMode,
  onOpenDrawer,
}: {
  doc: DocumentArtifact;
  pageNum: number;
  onPage: (n: number) => void;
  zoom: ZoomState;
  setZoom: (z: ZoomState) => void;
  compareAvailable: boolean;
  compareOn: boolean;
  onToggleCompare: () => void;
  compareMode: "focus" | "full";
  setCompareMode: (m: "focus" | "full") => void;
  onOpenDrawer: () => void;
}) {
  const pages = Math.max(doc.pages.length, doc.page_count, 1);
  const step = (dir: 1 | -1) => {
    const cur = zoom.mode === "page" ? 1 : zoom.scale;
    const next =
      dir === 1
        ? ZOOM_STEPS.find((z) => z > cur + 0.001) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]
        : [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.001) ?? ZOOM_STEPS[0];
    setZoom({ mode: "width", scale: next });
  };
  const zoomDisabled = compareOn && compareMode === "focus";
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[16px] font-bold">{compareOn ? "Perbandingan berdampingan" : doc.display_name}</span>
          {!compareOn && <StatusBadge visual={docBadgeVisual(doc)} size="xs" />}
        </div>
        {!compareOn && (
          <div className="truncate text-[12.5px] text-muted">
            <Mono>{doc.filename}</Mono> • {doc.extraction_method}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {!compareOn && pages > 1 && (
          <div className="flex items-center rounded-lg border border-line bg-canvas p-0.5">
            <ToolBtn title="Halaman sebelumnya" onClick={() => onPage(pageNum - 1)} disabled={pageNum <= 1}>
              <ChevronLeft size={16} />
            </ToolBtn>
            <span className="px-1.5 text-[13.5px] font-bold num">
              Hal. {pageNum} / {pages}
            </span>
            <ToolBtn title="Halaman berikutnya" onClick={() => onPage(pageNum + 1)} disabled={pageNum >= pages}>
              <ChevronRight size={16} />
            </ToolBtn>
          </div>
        )}
        {compareOn && (
          <div className="flex items-center rounded-lg border border-line bg-canvas p-0.5">
            <ToolBtn title="Fokus area field" active={compareMode === "focus"} onClick={() => setCompareMode("focus")}>
              <Focus size={14} /> Fokus area
            </ToolBtn>
            <ToolBtn title="Halaman penuh" active={compareMode === "full"} onClick={() => setCompareMode("full")}>
              <FileText size={14} /> Halaman penuh
            </ToolBtn>
          </div>
        )}
        <div className={cx("flex items-center rounded-lg border border-line bg-canvas p-0.5", zoomDisabled && "opacity-40")}>
          <ToolBtn title="Perkecil" onClick={() => step(-1)} disabled={zoomDisabled || (zoom.mode === "width" && zoom.scale <= ZOOM_STEPS[0])}>
            <Minus size={15} />
          </ToolBtn>
          <ToolBtn title="Reset ke 100% (lebar penuh)" onClick={() => setZoom({ mode: "width", scale: 1 })} disabled={zoomDisabled}>
            <span className="min-w-[44px] num">{zoom.mode === "page" ? "Fit" : `${Math.round(zoom.scale * 100)}%`}</span>
          </ToolBtn>
          <ToolBtn title="Perbesar" onClick={() => step(1)} disabled={zoomDisabled || (zoom.mode === "width" && zoom.scale >= ZOOM_STEPS[ZOOM_STEPS.length - 1])}>
            <Plus size={15} />
          </ToolBtn>
          <ToolBtn title="Muat satu halaman penuh" active={zoom.mode === "page" && !zoomDisabled} onClick={() => setZoom({ mode: "page", scale: 1 })} disabled={zoomDisabled}>
            <Maximize size={14} /> Fit
          </ToolBtn>
        </div>
        {compareAvailable && (
          <button
            type="button"
            onClick={onToggleCompare}
            className={cx(
              "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[14px] font-bold transition-colors",
              compareOn ? "border-brand bg-brand text-white" : "border-brand-line bg-brand-tint text-brand hover:border-brand",
            )}
          >
            <Columns2 size={15} /> {compareOn ? "Mode berdampingan" : "Bandingkan berdampingan"}
          </button>
        )}
        <button type="button" onClick={onOpenDrawer} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[14px] font-semibold text-ink-2 hover:border-brand xl:hidden">
          <PanelRight size={15} /> Inspector
        </button>
      </div>
    </div>
  );
}

function ViewerFooter({ doc, pageNum, pageFields }: { doc: DocumentArtifact; pageNum: number; pageFields: ExtractedField[] }) {
  const page = doc.pages.find((p) => p.page_num === pageNum);
  const counts = pageFields.reduce<Record<string, number>>((acc, f) => ((acc[f.status] = (acc[f.status] ?? 0) + 1), acc), {});
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-1.5 text-[12.5px] text-muted">
      <div className="flex flex-wrap items-center gap-2">
        {Object.entries(counts).map(([s, n]) => {
          const v = fieldStatusVisual(s);
          return (
            <span key={s} className={cx("inline-flex items-center gap-1 font-semibold", TONE[v.tone].text)}>
              <v.icon size={12} /> {n} {v.label}
            </span>
          );
        })}
        <span className="text-faint">• Klik kotak sorotan untuk memeriksa field • seret untuk menggeser saat diperbesar</span>
      </div>
      {page && (
        <span className="num">
          {page.width}×{page.height}px{page.rotation_deg ? ` • rotasi ${page.rotation_deg}°` : ""}{page.quality_note ? ` • ${page.quality_note}` : ""}
        </span>
      )}
    </div>
  );
}

/* ───────────────────────── Side-by-side comparison ───────────────────────── */

function CompareViewer({
  snapshot,
  compare,
  severity,
  mode,
  zoom,
  selectedEvidenceId,
  onSelectField,
  onOpenSingle,
}: {
  snapshot: RunSnapshot;
  compare: CompareTarget;
  severity: FindingSeverity | null;
  mode: "focus" | "full";
  zoom: ZoomState;
  selectedEvidenceId: string | null;
  onSelectField: (f: ExtractedField, docId: string) => void;
  onOpenSingle: (docId: string, page: number, key: string | null) => void;
}) {
  const sides = useMemo(
    () =>
      (["left", "right"] as const).map((side) => {
        const docId = side === "left" ? compare.left_doc_id : compare.right_doc_id;
        const pageNum = side === "left" ? compare.left_page_num : compare.right_page_num;
        const key = side === "left" ? compare.left_field_key : compare.right_field_key;
        const raw = side === "left" ? compare.left_raw_value : compare.right_raw_value;
        const title = side === "left" ? compare.left_title : compare.right_title;
        const doc = findDoc(snapshot, docId);
        const page = doc?.pages.find((x) => x.page_num === pageNum) ?? doc?.pages[0];
        const field = findField(doc, { key, page: pageNum });
        return { side, docId, pageNum, key, raw, title, doc, page, field };
      }),
    [snapshot, compare],
  );
  const [l, r] = sides;
  const rel = relation(l.raw, r.raw, l.docId === r.docId, severity);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-center gap-2 border-b border-line-soft bg-canvas px-3 py-1.5 text-[14px]">
        <Columns2 size={15} className="text-brand" />
        <span className="font-bold">{compare.label}</span>
        <span className={cx("inline-flex items-center gap-1 rounded-full border-2 bg-surface px-2.5 py-[1px] text-[13px] font-extrabold", TONE[rel.tone].border, TONE[rel.tone].text)}>
          <rel.icon size={13} strokeWidth={3} /> {rel.label}
        </span>
        <span className="hidden text-muted lg:inline">• kedua sumber ditampilkan apa adanya, tanpa pengisian otomatis</span>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2">
        {sides.map((s, i) => (
          <ComparePane
            key={s.side}
            s={s}
            mode={mode}
            zoom={zoom}
            selectedEvidenceId={selectedEvidenceId}
            onSelectField={onSelectField}
            onOpenSingle={() => onOpenSingle(s.docId, s.pageNum, s.key)}
            className={i === 0 ? "md:border-r md:border-line" : ""}
            tone={paneTone(s.field, s.raw, severity)}
          />
        ))}
      </div>
    </div>
  );
}

function relation(a: string | null, b: string | null, sameDoc: boolean, severity: FindingSeverity | null) {
  const norm = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!a || !b) return { label: "Satu sisi kosong", tone: "warn" as Tone, icon: SquareDashed };
  if (norm(a) === norm(b)) {
    if (sameDoc || severity === "fraud") return { label: "Identik • duplikat", tone: "risk" as Tone, icon: Equal };
    return { label: "Cocok", tone: "ok" as Tone, icon: Equal };
  }
  return { label: "Berbeda", tone: (severity === "fraud" ? "risk" : "warn") as Tone, icon: X };
}

function paneTone(field: ExtractedField | undefined, raw: string | null, severity: FindingSeverity | null): Tone {
  if (severity === "fraud") return "risk";
  if (field) {
    const t = fieldStatusVisual(field.status).tone;
    return t === "neutral" ? "info" : t;
  }
  return raw ? "ok" : "warn";
}

type Side = {
  side: "left" | "right";
  docId: string;
  pageNum: number;
  key: string | null;
  raw: string | null;
  title: string;
  doc: DocumentArtifact | undefined;
  page: DocumentArtifact["pages"][number] | undefined;
  field: ExtractedField | undefined;
};

function ComparePane({
  s,
  mode,
  zoom,
  selectedEvidenceId,
  onSelectField,
  onOpenSingle,
  className,
  tone,
}: {
  s: Side;
  mode: "focus" | "full";
  zoom: ZoomState;
  selectedEvidenceId: string | null;
  onSelectField: (f: ExtractedField, docId: string) => void;
  onOpenSingle: () => void;
  className?: string;
  tone: Tone;
}) {
  const emphasis = useMemo(() => new Set(s.field ? [s.field.evidence_id] : []), [s.field]);
  const pageFields = s.doc && s.page ? s.doc.fields.filter((f) => f.page_num === s.page!.page_num) : [];
  const v = s.field ? fieldStatusVisual(s.field.status) : null;
  const t = TONE[tone];
  const region = cropRegion(s.field?.bbox ?? null, s.page && s.page.height ? s.page.width / s.page.height : 0.7071);
  const raw = s.raw ?? s.field?.raw_value ?? null;

  return (
    <div className={cx("flex min-h-0 flex-col", className)}>
      <div className="flex items-start gap-3 border-b border-line-soft px-3 py-2.5">
        {s.page && <MiniMap page={s.page} region={s.field?.bbox ? region : { x0: 0, y0: 0, x1: 1, y1: 1 }} tone={tone} />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-ink px-1.5 py-[1px] text-[11px] font-bold uppercase tracking-wide text-white">{s.side === "left" ? "Kiri" : "Kanan"}</span>
            <span className="truncate text-[15px] font-bold">{s.title}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-muted">
            <Mono className="font-semibold text-ink-2">{s.docId}</Mono>
            <span className="num">Hal. {s.pageNum}</span>
            {s.field && <span>• {s.field.label}</span>}
            {v && <StatusBadge visual={v} size="xs" />}
          </div>
        </div>
        <button type="button" onClick={onOpenSingle} className="shrink-0 rounded-md border border-line px-2 py-1 text-[12.5px] font-semibold text-brand hover:border-brand" title="Buka di penampil tunggal">
          Buka
        </button>
      </div>
      <div className={cx("mx-3 mt-2.5 rounded-lg border px-3 py-2", raw ? "border-line bg-canvas" : `${t.bg} ${t.border} border-dashed`)}>
        <div className="text-[11.5px] font-bold uppercase tracking-wide text-muted">Nilai mentah terekstrak</div>
        {raw ? (
          <div className="text-[22px] font-bold leading-tight num">{raw}</div>
        ) : (
          <div className={cx("flex items-center gap-1.5 text-[18px] font-bold italic", t.text)}>
            <SquareDashed size={18} /> {s.field?.status ?? "Kosong"} — tidak ditebak
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 p-3 pt-2.5">
        {!s.doc || !s.page ? (
          <EmptyState icon={<FileText size={22} />} title={`Dokumen ${s.docId} tidak ditemukan pada run ini`} />
        ) : mode === "focus" ? (
          <div className="viewer-stage flex h-full flex-col justify-center overflow-auto rounded-lg p-3 scrollbar-thin">
            <FocusCrop
              page={s.page}
              fields={pageFields}
              focus={s.field?.bbox ?? null}
              selectedEvidenceId={selectedEvidenceId}
              emphasis={emphasis}
              onSelectField={(f) => onSelectField(f, s.docId)}
              pageFrameTone={!s.field && tone === "risk" ? "risk" : null}
              alt={`${s.title} halaman ${s.pageNum}`}
            />
            {s.field?.empty_reason && <p className={cx("mt-2.5 text-[13.5px] font-semibold leading-snug", t.text)}>{s.field.empty_reason}</p>}
          </div>
        ) : (
          <div className="h-full overflow-hidden rounded-lg">
            <PageCanvas
              page={s.page}
              fields={pageFields}
              selectedEvidenceId={selectedEvidenceId}
              emphasis={emphasis}
              dimOthers
              onSelectField={(f) => onSelectField(f, s.docId)}
              zoom={zoom}
              focusKey={`${s.docId}:${s.pageNum}:${s.field?.evidence_id}:${mode}`}
              pageFrameTone={!s.field && tone === "risk" ? "risk" : null}
              alt={`${s.title} halaman ${s.pageNum}`}
            />
          </div>
        )}
      </div>
    </div>
  );
}
