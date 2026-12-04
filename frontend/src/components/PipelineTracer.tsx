import { ArrowRight, Check, ChevronRight, ListChecks, LoaderCircle, Sparkles, X } from "lucide-react";
import type { ReactNode } from "react";
import type { ExecutionOrigin, StageState } from "../types";
import { cx, formatMs } from "../lib/format";
import { originVisual } from "../lib/status";
import type { Phase, Transport } from "../lib/useRunController";
import { StatusBadge } from "./ui";

const ARTIFACT_HINT: Record<number, string> = {
  1: "Teks OCR",
  2: "Field terstruktur",
  3: "Ringkasan aturan",
  4: "Ringkasan hasil",
};

export function PipelineTracer({
  stages,
  phase,
  origin,
  transport,
  canOpen,
  onOpenStage,
}: {
  stages: StageState[];
  phase: Phase;
  origin: ExecutionOrigin | null;
  transport: Transport;
  canOpen: boolean;
  onOpenStage: (stage: number) => void;
}) {
  const transportLabel =
    transport === "sse" ? "Streaming SSE" : transport === "polling" ? "Polling snapshot (fallback)" : transport === "mock" ? "Pratinjau lokal" : null;
  return (
    <section aria-label="Tracer pipeline 4 tahap" className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted">Pipeline verifikasi</h2>
        <div className="flex items-center gap-2 text-[13px] text-muted">
          {transportLabel && phase !== "idle" && (
            <span className="inline-flex items-center gap-1.5">
              <span className={cx("h-1.5 w-1.5 rounded-full", transport === "polling" ? "bg-warn" : "bg-ok", phase === "running" && "animate-pulse")} />
              {transportLabel}
            </span>
          )}
          {origin && phase !== "idle" && <StatusBadge visual={originVisual(origin)} size="xs" />}
        </div>
      </div>
      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_auto_1fr_auto_1.35fr_auto_1fr] xl:items-stretch xl:gap-0">
        {stages.map((s, i) => (
          <StageCellWithArrow key={s.stage} s={s} last={i === stages.length - 1} canOpen={canOpen} onOpen={() => onOpenStage(s.stage)} />
        ))}
      </ol>
    </section>
  );
}

function StageCellWithArrow({ s, last, canOpen, onOpen }: { s: StageState; last: boolean; canOpen: boolean; onOpen: () => void }) {
  return (
    <>
      <li className="min-w-0">
        <StageCell s={s} canOpen={canOpen} onOpen={onOpen} />
      </li>
      {!last && (
        <li aria-hidden className="hidden items-center justify-center px-1.5 text-line xl:flex">
          <ChevronRight size={20} strokeWidth={2.5} className={s.status === "done" ? "text-ok-line" : "text-line"} />
        </li>
      )}
    </>
  );
}

function StageCell({ s, canOpen, onOpen }: { s: StageState; canOpen: boolean; onOpen: () => void }) {
  const clickable = canOpen && s.status === "done";
  const tone =
    s.status === "done"
      ? "border-ok-line bg-surface"
      : s.status === "running"
        ? "border-brand bg-brand-tint/60 shadow-[0_0_0_1px_var(--color-brand)]"
        : s.status === "error"
          ? "border-risk-line bg-risk-tint"
          : "border-line-soft bg-canvas";
  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={onOpen}
      title={clickable ? `Buka artefak: ${ARTIFACT_HINT[s.stage]}` : undefined}
      className={cx(
        "group relative flex h-full w-full flex-col rounded-lg border px-3 py-2.5 text-left transition-all disabled:cursor-default",
        tone,
        clickable && "hover:border-brand hover:shadow-card",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <StageNum s={s} />
          <span className={cx("truncate text-[16px] font-bold", s.status === "pending" && "text-faint")}>{s.name}</span>
        </span>
        <span className={cx("shrink-0 text-[13px] font-semibold num", s.status === "pending" ? "text-faint" : "text-muted")}>
          {s.status === "pending" ? "Menunggu" : formatMs(s.elapsed_ms)}
        </span>
      </div>
      <div className={cx("mt-1 line-clamp-2 min-h-[2.6em] text-[13.5px] leading-snug", s.status === "pending" ? "text-faint" : "text-ink-2")}>
        {s.detail || (s.status === "pending" ? "—" : "…")}
      </div>
      {s.stage === 3 && (
        <div className="mt-1.5 grid gap-1 border-t border-dashed border-line pt-1.5">
          <SubRow icon={<ListChecks size={13} />} label="Aturan deterministik" value={s.subrows?.deterministic} status={s.status} />
          <SubRow icon={<Sparkles size={13} />} label="Penilaian kontekstual AI" value={s.subrows?.ai_judge} status={s.status} />
        </div>
      )}
      {clickable && (
        <span className="mt-auto inline-flex items-center gap-1 pt-1.5 text-[12.5px] font-semibold text-brand opacity-70 transition-opacity group-hover:opacity-100">
          {ARTIFACT_HINT[s.stage]} <ArrowRight size={12} />
        </span>
      )}
    </button>
  );
}

function StageNum({ s }: { s: StageState }) {
  const base = "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold";
  if (s.status === "done")
    return (
      <span className={cx(base, "bg-ok text-white")}>
        <Check size={14} strokeWidth={3} />
      </span>
    );
  if (s.status === "running")
    return (
      <span className={cx(base, "relative bg-brand text-white animate-pulse-ring")}>
        <LoaderCircle size={14} className="animate-spin" strokeWidth={3} />
      </span>
    );
  if (s.status === "error")
    return (
      <span className={cx(base, "bg-risk text-white")}>
        <X size={14} strokeWidth={3} />
      </span>
    );
  return <span className={cx(base, "bg-line-soft text-faint")}>{s.stage}</span>;
}

function SubRow({ icon, label, value, status }: { icon: ReactNode; label: string; value?: string; status: StageState["status"] }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[13px]">
      <span className={cx("inline-flex min-w-0 items-center gap-1.5 font-semibold", status === "pending" ? "text-faint" : "text-ink-2")}>
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <span className={cx("shrink-0 truncate text-right font-semibold num", status === "pending" ? "text-faint" : "text-ink")}>{value || "—"}</span>
    </div>
  );
}
