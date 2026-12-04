import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ImageOff, LoaderCircle } from "lucide-react";
import type { BBoxNorm, DocumentPage, ExtractedField } from "../types";
import { cx } from "../lib/format";
import { bboxTone, fieldStatusVisual, TONE, type Tone } from "../lib/status";
import type { ZoomState } from "../lib/evidence";

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry.contentRect;
      setSize((s) => (Math.abs(s.w - r.width) < 0.5 && Math.abs(s.h - r.height) < 0.5 ? s : { w: r.width, h: r.height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Overlay layer: renders every field bbox on the page as an interactive highlight. */
function BBoxLayer({
  fields,
  selectedEvidenceId,
  emphasis,
  dimOthers,
  onSelect,
  showLabelFor,
}: {
  fields: ExtractedField[];
  selectedEvidenceId: string | null;
  emphasis?: Set<string>;
  dimOthers?: boolean;
  onSelect?: (f: ExtractedField) => void;
  showLabelFor?: string | null;
}) {
  return (
    <>
      {fields.map((f) => {
        if (!f.bbox) return null;
        const b = f.bbox;
        const selected = f.evidence_id === selectedEvidenceId;
        const emph = emphasis?.has(f.evidence_id) ?? false;
        const dim = !!dimOthers && !selected && !emph;
        const v = fieldStatusVisual(f.status);
        const labelled = selected || f.evidence_id === showLabelFor || emph;
        return (
          <button
            key={f.evidence_id}
            type="button"
            className={cx("bbox", f.status === "Kosong" && "bbox-empty")}
            data-tone={bboxTone(f.status)}
            data-selected={selected || emph}
            data-dim={dim}
            data-evidence={f.evidence_id}
            style={{ left: `${b.x0 * 100}%`, top: `${b.y0 * 100}%`, width: `${(b.x1 - b.x0) * 100}%`, height: `${(b.y1 - b.y0) * 100}%` }}
            title={`${f.label}: ${f.raw_value ?? `(${f.status})`}`}
            aria-label={`${f.label} — ${f.status}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.(f);
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {labelled && (
              <span
                className={cx(
                  "pointer-events-none absolute bottom-full left-[-2px] mb-1.5 inline-flex max-w-[320px] items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-[2px] text-[12px] font-bold text-white shadow-pop",
                  TONE[v.tone === "neutral" ? "info" : v.tone].solid,
                )}
              >
                <v.icon size={12} strokeWidth={2.6} />
                <span className="truncate">{f.label}</span>
                <span className="opacity-80">• {v.label}</span>
              </span>
            )}
            {f.status === "Kosong" && selected && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] font-extrabold uppercase tracking-[0.18em] text-warn/80">
                Kosong
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}

function PageImage({ page, alt }: { page: DocumentPage; alt: string }) {
  // Status is keyed by URL so a cached image that loads before effects run is never reset.
  const [loaded, setLoaded] = useState<{ url: string; status: "ok" | "error" } | null>(null);
  const state = loaded && loaded.url === page.image_url ? loaded.status : "loading";
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) setLoaded({ url: page.image_url, status: "ok" });
  }, [page.image_url]);
  return (
    <>
      <img
        ref={imgRef}
        src={page.image_url}
        alt={alt}
        draggable={false}
        onLoad={() => setLoaded({ url: page.image_url, status: "ok" })}
        onError={() => setLoaded({ url: page.image_url, status: "error" })}
        className={cx("absolute inset-0 h-full w-full select-none bg-white object-fill transition-opacity duration-200", state === "ok" ? "opacity-100" : "opacity-0")}
      />
      {state === "loading" && (
        <div className="absolute inset-0 flex items-center justify-center bg-white text-muted">
          <LoaderCircle className="animate-spin" size={26} />
        </div>
      )}
      {state === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white p-6 text-center text-muted">
          <ImageOff size={30} />
          <div className="text-[15px] font-semibold text-ink">Gambar halaman tidak dapat dimuat</div>
          <div className="text-[13.5px]">Lihat tab Teks OCR untuk isi mentah halaman ini.</div>
        </div>
      )}
    </>
  );
}

/**
 * Zoomable page viewer: crisp page image + normalized bbox overlays.
 * Auto-scrolls the selected bbox into the centre of the viewport.
 */
export function PageCanvas({
  page,
  fields,
  selectedEvidenceId,
  emphasis,
  dimOthers,
  onSelectField,
  zoom,
  focusKey,
  pageFrameTone,
  alt,
  className,
}: {
  page: DocumentPage;
  fields: ExtractedField[];
  selectedEvidenceId: string | null;
  emphasis?: Set<string>;
  dimOthers?: boolean;
  onSelectField?: (f: ExtractedField) => void;
  zoom: ZoomState;
  /** Changes whenever the scroll-to-target should re-run. */
  focusKey?: string;
  pageFrameTone?: Tone | null;
  alt: string;
  className?: string;
}) {
  const [boxRef, size] = useElementSize<HTMLDivElement>();
  const PAD = 20;
  const ratio = page.width > 0 && page.height > 0 ? page.width / page.height : 0.7071;
  const availW = Math.max(0, size.w - PAD * 2);
  const availH = Math.max(0, size.h - PAD * 2);
  const sheetW = zoom.mode === "page" ? Math.min(availW, availH * ratio) : availW * zoom.scale;
  const sheetH = sheetW / ratio;

  // Scroll selected bbox into view
  const target = fields.find((f) => f.evidence_id === selectedEvidenceId)?.bbox ?? firstEmphasis(fields, emphasis);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !sheetW) return;
    if (!target) {
      el.scrollTo({ top: 0, left: 0 });
      return;
    }
    const cx_ = PAD + ((target.x0 + target.x1) / 2) * sheetW;
    const cy_ = PAD + ((target.y0 + target.y1) / 2) * sheetH;
    const offsetX = Math.max(0, (size.w - sheetW - PAD * 2) / 2);
    el.scrollTo({ left: Math.max(0, cx_ + offsetX - size.w / 2), top: Math.max(0, cy_ - size.h / 2), behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, selectedEvidenceId, Math.round(sheetW), page.page_num]);

  // Drag-to-pan when zoomed in
  const drag = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    const el = boxRef.current;
    if (!el || e.button !== 0) return;
    if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) return;
    drag.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop };
    setGrabbing(true);
    el.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const el = boxRef.current;
    if (!el || !drag.current) return;
    el.scrollLeft = drag.current.sl - (e.clientX - drag.current.x);
    el.scrollTop = drag.current.st - (e.clientY - drag.current.y);
  };
  const endDrag = () => {
    drag.current = null;
    setGrabbing(false);
  };

  return (
    <div
      ref={boxRef}
      className={cx("viewer-stage relative h-full w-full overflow-auto scrollbar-thin", grabbing ? "cursor-grabbing" : "cursor-default", className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div style={{ padding: PAD, width: sheetW + PAD * 2, minWidth: "100%" }} className="flex justify-center">
        {sheetW > 0 && (
          <div className="relative shrink-0 rounded-[3px] bg-white shadow-page" style={{ width: sheetW, height: sheetH }}>
            <PageImage page={page} alt={alt} />
            {pageFrameTone && (
              <div
                className={cx("pointer-events-none absolute inset-0 rounded-[3px] border-[3px]", pageFrameTone === "risk" ? "border-risk" : pageFrameTone === "warn" ? "border-warn" : pageFrameTone === "ok" ? "border-ok" : "border-brand")}
                style={{ boxShadow: "inset 0 0 0 9999px rgba(155,48,59,0.04)" }}
              />
            )}
            <BBoxLayer fields={fields} selectedEvidenceId={selectedEvidenceId} emphasis={emphasis} dimOthers={dimOthers} onSelect={onSelectField} />
          </div>
        )}
      </div>
    </div>
  );
}

function firstEmphasis(fields: ExtractedField[], emphasis?: Set<string>): BBoxNorm | null {
  if (!emphasis || emphasis.size === 0) return null;
  return fields.find((f) => emphasis.has(f.evidence_id))?.bbox ?? null;
}

/** Crops the page to a horizontal band around a bbox (keeps form context, enlarges the field). */
export function FocusCrop({
  page,
  fields,
  focus,
  selectedEvidenceId,
  emphasis,
  onSelectField,
  pageFrameTone,
  alt,
}: {
  page: DocumentPage;
  fields: ExtractedField[];
  focus: BBoxNorm | null;
  selectedEvidenceId: string | null;
  emphasis?: Set<string>;
  onSelectField?: (f: ExtractedField) => void;
  pageFrameTone?: Tone | null;
  alt: string;
}) {
  const ratio = page.width > 0 && page.height > 0 ? page.width / page.height : 0.7071;
  const region = cropRegion(focus, ratio);
  const cw = region.x1 - region.x0;
  const ch = region.y1 - region.y0;
  const aspect = (cw * ratio) / ch; // width / height of crop box
  return (
    <div className="relative w-full overflow-hidden rounded-md border border-line bg-white shadow-page" style={{ aspectRatio: `${aspect}` }}>
      <div
        className="absolute"
        style={{
          width: `${100 / cw}%`,
          height: `${100 / ch}%`,
          left: `${(-region.x0 / cw) * 100}%`,
          top: `${(-region.y0 / ch) * 100}%`,
        }}
      >
        <PageImage page={page} alt={alt} />
        {pageFrameTone && <div className={cx("pointer-events-none absolute inset-0 border-[4px]", pageFrameTone === "risk" ? "border-risk" : "border-brand")} />}
        <BBoxLayer fields={fields} selectedEvidenceId={selectedEvidenceId} emphasis={emphasis} dimOthers onSelect={onSelectField} />
      </div>
    </div>
  );
}

export function cropRegion(focus: BBoxNorm | null, ratio = 0.7071): BBoxNorm {
  if (!focus) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  const bw = focus.x1 - focus.x0;
  const bh = focus.y1 - focus.y0;
  // Width: field + context, never narrower than 45% of the page (keeps the form label visible).
  const w = Math.min(1, Math.max(0.45, bw * 1.35 + 0.1));
  // Height: aim for a ~2.2:1 band, but always at least 3.2× the field height.
  const h = Math.min(1, Math.max(bh * 3.2, (w * ratio) / 2.2, 0.06));
  const fit = (c: number, size: number) => {
    let lo = c - size / 2;
    let hi = c + size / 2;
    if (lo < 0) {
      hi -= lo;
      lo = 0;
    }
    if (hi > 1) {
      lo -= hi - 1;
      hi = 1;
    }
    return [Math.max(0, lo), Math.min(1, hi)] as const;
  };
  // Bias horizontally so the label to the left of a value box stays in frame.
  const [x0, x1] = fit((focus.x0 + focus.x1) / 2 - Math.min(0.12, (w - bw) / 4), w);
  const [y0, y1] = fit((focus.y0 + focus.y1) / 2, h);
  return { x0, y0, x1, y1 };
}

/** Tiny page thumbnail with a rectangle marking the cropped region. */
export function MiniMap({ page, region, tone = "info" }: { page: DocumentPage; region: BBoxNorm; tone?: Tone }) {
  const ratio = page.width > 0 && page.height > 0 ? page.width / page.height : 0.7071;
  return (
    <div className="flex h-[62px] w-[52px] shrink-0 items-center justify-center" aria-hidden>
    <div className="relative max-h-full max-w-full overflow-hidden rounded-[2px] border border-line bg-white shadow-card" style={{ aspectRatio: `${ratio}`, width: ratio >= 52 / 62 ? 52 : undefined, height: ratio < 52 / 62 ? 62 : undefined }}>
      <img src={page.image_url} alt="" className="absolute inset-0 h-full w-full object-fill opacity-80" draggable={false} />
      <div
        className={cx("absolute border-2", tone === "risk" ? "border-risk bg-risk/15" : tone === "warn" ? "border-warn bg-warn/15" : tone === "ok" ? "border-ok bg-ok/15" : "border-brand bg-brand/15")}
        style={{ left: `${region.x0 * 100}%`, top: `${region.y0 * 100}%`, width: `${(region.x1 - region.x0) * 100}%`, height: `${(region.y1 - region.y0) * 100}%` }}
      />
    </div>
    </div>
  );
}
