import { useEffect, useState } from "react";
import { ArrowRight, ClipboardCheck, Film, LoaderCircle, MonitorPlay, RefreshCw, RotateCcw, ServerOff } from "lucide-react";
import type { RunSnapshot, StageState } from "../types";
import { cx } from "../lib/format";
import { TONE, verdictVisual } from "../lib/status";
import type { Phase } from "../lib/useRunController";
import { Button } from "./ui";

export function DecisionBanner({
  phase,
  snapshot,
  stages,
  liveDetail,
  startedAt,
  errorMessage,
  canReplay,
  ctaLabel,
  onCta,
  onRetry,
  retryLabel = "Coba lagi",
  onReplay,
  backend,
  onOpenPreview,
  onRecheckBackend,
  selectedLabel,
}: {
  phase: Phase;
  snapshot: RunSnapshot | null;
  stages: StageState[];
  liveDetail: string;
  startedAt: number | null;
  errorMessage: string | null;
  canReplay: boolean;
  ctaLabel: string | null;
  onCta: () => void;
  onRetry: () => void;
  retryLabel?: string;
  onReplay: () => void;
  backend: "checking" | "online" | "offline" | "preview";
  onOpenPreview: () => void;
  onRecheckBackend: () => void;
  selectedLabel: string | null;
}) {
  // Fixed-height slot: every state renders inside the same min-height box → zero layout shift.
  const shell = "relative flex min-h-[132px] flex-wrap items-center justify-between gap-x-6 gap-y-3 overflow-hidden rounded-xl border-[1.5px] px-5 py-4 shadow-card";

  if (phase === "starting" || phase === "running") {
    const done = stages.filter((s) => s.status === "done").length;
    const running = stages.find((s) => s.status === "running");
    const pct = Math.min(98, Math.round(((done + (running ? 0.5 : 0)) / 4) * 100));
    return (
      <section aria-live="polite" className={cx(shell, "border-brand-line bg-brand-tint/70")}>
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand text-white">
            <LoaderCircle size={28} className="animate-spin" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <div className="text-[28px] font-bold leading-tight tracking-[-0.015em] text-brand">Memverifikasi berkas…</div>
              <Elapsed startedAt={startedAt} />
            </div>
            <div className="mt-0.5 truncate text-[17px] font-semibold text-ink num">{liveDetail || "Menunggu event pertama dari server…"}</div>
            <div className="mt-2.5 h-2 w-full max-w-[720px] overflow-hidden rounded-full bg-surface ring-1 ring-brand-line">
              <div className="h-full rounded-full bg-brand transition-[width] duration-500 ease-out" style={{ width: `${Math.max(pct, 4)}%` }} />
            </div>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[13px] font-semibold uppercase tracking-wide text-muted">Tahap</div>
          <div className="text-[24px] font-bold leading-tight num">{running ? running.stage : Math.min(done + 1, 4)} / 4</div>
          <div className="text-[14px] font-semibold text-brand">{running?.name ?? "Menyiapkan"}</div>
        </div>
      </section>
    );
  }

  if (phase === "error") {
    const v = verdictVisual("TEKNIS BELUM SELESAI");
    return (
      <section role="alert" className={cx(shell, "border-ink-2/40 bg-surface")}>
        <div className="absolute inset-y-0 left-0 w-1.5 bg-ink-2" aria-hidden />
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-subtle text-ink">
            <v.icon size={28} />
          </div>
          <div className="min-w-0">
            <div className="text-[28px] font-bold leading-tight tracking-[-0.015em]">TEKNIS BELUM SELESAI</div>
            <div className="mt-0.5 text-[16px] text-ink">{errorMessage || snapshot?.audit.error_message || "Verifikasi teknis belum selesai."}</div>
            <div className="mt-1 text-[14px] text-muted">Kegagalan teknis ≠ kekurangan klaim. Artefak tahap yang sudah selesai tetap tersimpan.</div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="primary" size="lg" onClick={onRetry}>
            <RotateCcw size={18} /> {retryLabel}
          </Button>
          {canReplay && (
            <Button variant="secondary" size="lg" onClick={onReplay}>
              <Film size={18} /> Putar hasil tersimpan
            </Button>
          )}
        </div>
      </section>
    );
  }

  if (phase === "completed" && snapshot?.verdict) {
    const v = verdictVisual(snapshot.verdict);
    const t = TONE[v.tone];
    const sub = (() => {
      const title = snapshot.verdict_title || "";
      const idx = title.indexOf("—");
      if (title.toUpperCase().startsWith(snapshot.verdict) && idx >= 0) return title.slice(idx + 1).trim();
      return title.toUpperCase() === snapshot.verdict ? "" : title;
    })();
    return (
      <section aria-live="polite" className={cx(shell, t.bg, t.border, "animate-fade-in")}>
        <div className={cx("absolute inset-y-0 left-0 w-1.5", t.solid)} aria-hidden />
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className={cx("flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-white", t.solid)}>
            <v.icon size={32} strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className={cx("text-[31px] font-extrabold leading-tight tracking-[-0.02em]", t.text)}>{snapshot.verdict}</span>
              {sub && <span className="text-[19px] font-semibold text-ink">{sub}</span>}
            </div>
            <p className="mt-1 max-w-[880px] text-[16.5px] leading-snug text-ink">{snapshot.verdict_reason}</p>
            {snapshot.recommended_action && (
              <p className="mt-1 text-[14.5px] text-ink-2">
                <span className="font-semibold">Tindak lanjut:</span> {snapshot.recommended_action}
              </p>
            )}
          </div>
        </div>
        {ctaLabel && (
          <Button
            variant="custom"
            size="lg"
            onClick={onCta}
            className={cx("shrink-0 border-transparent text-white hover:brightness-110", t.solid)}
          >
            {ctaLabel} <ArrowRight size={18} />
          </Button>
        )}
      </section>
    );
  }

  // Idle / ready
  if (backend === "offline") {
    return (
      <section className={cx(shell, "border-line bg-surface")}>
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-subtle text-muted">
            <ServerOff size={26} />
          </div>
          <div className="min-w-0">
            <div className="text-[24px] font-bold leading-tight">Server verifikasi belum berjalan</div>
            <div className="mt-0.5 text-[15.5px] text-ink-2">
              Jalankan backend FastAPI di <span className="font-mono text-[13.5px]">127.0.0.1:8000</span>, lalu klik <b>Periksa lagi</b>. Untuk latihan presentasi, buka pratinjau lokal berisi data contoh antarmuka.
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="secondary" size="lg" onClick={onRecheckBackend}>
            <RefreshCw size={17} /> Periksa lagi
          </Button>
          <Button variant="outline" size="lg" onClick={onOpenPreview}>
            <MonitorPlay size={17} /> Buka pratinjau lokal
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className={cx(shell, "border-line bg-surface")}>
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-tint text-brand">
          <ClipboardCheck size={26} />
        </div>
        <div className="min-w-0">
          <div className="text-[26px] font-bold leading-tight tracking-[-0.015em]">Siap memverifikasi</div>
          <div className="mt-0.5 text-[16px] text-ink-2">
            {selectedLabel ? (
              <>
                Skenario terpilih: <b className="text-ink">{selectedLabel}</b>. Klik <b>Mulai verifikasi</b> untuk menjalankan 4 tahap: baca dokumen → petakan data → verifikasi → hasil.
              </>
            ) : (
              "Pilih skenario atau unggah PDF, lalu klik Mulai verifikasi."
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Elapsed({ startedAt }: { startedAt: number | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  if (!startedAt) return null;
  const s = Math.max(0, (now - startedAt) / 1000);
  return <span className="text-[16px] font-semibold text-muted num">{s.toFixed(1).replace(".", ",")} dtk</span>;
}
