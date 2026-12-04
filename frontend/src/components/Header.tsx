import { Database, FlaskConical, LoaderCircle, Play, Radio, RotateCcw, Upload, Film, CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { HealthInfo, RunMode, RunSnapshot, ScenarioInfo } from "../types";
import { cx } from "../lib/format";
import { verdictVisual, TONE } from "../lib/status";
import type { Phase } from "../lib/useRunController";
import { Button, Mono } from "./ui";

export function CaseHeader({
  meta,
  phase,
  mode,
  onModeChange,
  onStart,
  startDisabled,
  health,
  backend,
  hasResult,
}: {
  meta: RunSnapshot["case_meta"];
  phase: Phase;
  mode: RunMode;
  onModeChange: (m: RunMode) => void;
  onStart: () => void;
  startDisabled: boolean;
  health: HealthInfo | null;
  backend: "checking" | "online" | "offline" | "preview";
  hasResult: boolean;
}) {
  const busy = phase === "starting" || phase === "running";
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div className="h-1 w-full bg-gradient-to-r from-brand via-brand to-ok" aria-hidden />
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand text-white shadow-card">
            <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
              <path d="M16 5.5l8.5 3.2v6.6c0 5.3-3.6 9.3-8.5 10.9-4.9-1.6-8.5-5.6-8.5-10.9V8.7z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M12.2 15.9l2.7 2.7 5.1-5.4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[21px] font-bold leading-tight tracking-[-0.01em]">Verifikasi Dokumen Klaim</h1>
              <span className="rounded-md border border-brand-line bg-brand-tint px-1.5 py-[1px] font-mono text-[12.5px] font-semibold text-brand">{meta.episode_id || "UC-001"}</span>
              {meta.is_synthetic !== false && (
                <span className="inline-flex items-center gap-1 rounded-md border border-warn-line bg-warn-tint px-1.5 py-[1px] text-[12.5px] font-semibold text-warn">
                  <FlaskConical size={13} strokeWidth={2.4} aria-hidden /> Simulasi • Data sintetis
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[14px] text-muted">
              <span className="font-semibold text-ink">{meta.facility}</span>
              <Dot />
              <span>
                Pasien <span className="font-semibold text-ink">{meta.patient_name}</span> <Mono className="text-ink-2">({meta.rm_number})</Mono>
              </span>
              <Dot />
              <span>
                Rawat inap <span className="font-semibold text-ink num">{meta.period}</span>
              </span>
              <Dot />
              <span>
                Profil <Mono className="font-semibold text-ink">UC001-v1</Mono>
              </span>
              <BackendDot backend={backend} health={health} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-lg border border-line bg-canvas px-3 py-1 text-right">
            <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">Total billing RS</div>
            <div className="text-[19px] font-bold leading-tight num">{meta.total_billing_display || "Rp7.850.000"}</div>
          </div>
          <div className="flex h-11 items-center rounded-lg border border-line bg-canvas p-1" role="radiogroup" aria-label="Mode eksekusi">
            <ModeBtn active={mode === "live"} onClick={() => onModeChange("live")} disabled={busy} icon={<Radio size={14} />} label="Langsung" title="Jalankan pipeline OCR + LLM secara langsung" />
            <ModeBtn active={mode === "replay"} onClick={() => onModeChange("replay")} disabled={busy} icon={<Film size={14} />} label="Rekaman" title="Putar ulang trace terverifikasi (Rekaman demonstrasi)" />
          </div>
          <Button variant="primary" size="lg" onClick={onStart} disabled={busy || startDisabled} className="min-w-[188px]">
            {busy ? (
              <>
                <LoaderCircle size={18} className="animate-spin" /> Memverifikasi…
              </>
            ) : hasResult ? (
              <>
                <RotateCcw size={18} /> Verifikasi ulang
              </>
            ) : (
              <>
                <Play size={18} fill="currentColor" /> Mulai verifikasi
              </>
            )}
          </Button>
        </div>
      </div>
    </header>
  );
}

function Dot() {
  return <span className="text-line" aria-hidden>•</span>;
}

function ModeBtn({ active, onClick, disabled, icon, label, title }: { active: boolean; onClick: () => void; disabled: boolean; icon: ReactNode; label: string; title: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-[13.5px] font-semibold transition-colors",
        active ? "bg-surface text-brand shadow-card ring-1 ring-brand-line" : "text-muted hover:text-ink",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function BackendDot({ backend, health }: { backend: "checking" | "online" | "offline" | "preview"; health: HealthInfo | null }) {
  const map = {
    checking: { c: "bg-faint", t: "Memeriksa server…" },
    online: { c: "bg-ok", t: "Server terhubung" },
    offline: { c: "bg-risk", t: "Server tidak terhubung" },
    preview: { c: "bg-warn", t: "Pratinjau lokal (tanpa server)" },
  }[backend];
  const engines = health
    ? [health.ocr_engines?.native, health.ocr_engines?.local_ocr, health.ocr_engines?.remote_vlm_ocr?.enabled ? health.ocr_engines.remote_vlm_ocr.name : null, health.llm?.configured ? health.llm.model : null]
        .filter(Boolean)
        .join(" • ")
    : "";
  return (
    <span className="ml-1 inline-flex items-center gap-1.5 text-[13px]" title={engines || map.t}>
      <span className={cx("h-2 w-2 rounded-full", map.c, backend === "checking" && "animate-pulse")} />
      {map.t}
      {backend === "online" && health?.llm && !health.llm.configured && <span className="text-warn">(LLM belum dikonfigurasi)</span>}
    </span>
  );
}

export function ScenarioBar({
  scenarios,
  selected,
  onSelect,
  onUpload,
  disabled,
  uploadDisabledReason,
  activeRunScenario,
}: {
  scenarios: ScenarioInfo[];
  selected: string | null;
  onSelect: (id: string) => void;
  onUpload: () => void;
  disabled: boolean;
  uploadDisabledReason?: string | null;
  activeRunScenario: string | null;
}) {
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5" role="radiogroup" aria-label="Pilih skenario demo">
      {scenarios.map((s, i) => {
        const v = verdictVisual(s.expected_verdict);
        const active = selected === s.id;
        const t = TONE[v.tone];
        const [num, ...rest] = s.short_label.split("·");
        const label = rest.length ? rest.join("·").trim() : s.short_label;
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onSelect(s.id)}
            className={cx(
              "group relative flex min-h-[88px] flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60",
              active ? "border-brand bg-brand-tint/70 shadow-[0_0_0_1px_var(--color-brand)]" : "border-line bg-surface hover:border-brand-line hover:shadow-card",
            )}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className={cx("flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-bold num", active ? "bg-brand text-white" : "bg-subtle text-ink-2")}>
                  {rest.length ? num.trim() : i + 1}
                </span>
                <span className="text-[15.5px] font-bold leading-tight">{label}</span>
              </span>
              {activeRunScenario === s.id && <span className="h-2 w-2 shrink-0 rounded-full bg-brand" title="Run aktif" />}
            </div>
            <div className="mt-1 line-clamp-1 text-[13px] text-muted">{s.subtitle || s.title}</div>
            <div className="mt-auto flex w-full items-center justify-between gap-2 pt-1.5">
              <span className={cx("inline-flex items-center gap-1 text-[12.5px] font-bold", t.text)}>
                <v.icon size={13} strokeWidth={2.5} aria-hidden /> Target: {s.expected_verdict}
              </span>
              {s.has_cached_trace && (
                <span className="inline-flex items-center gap-1 text-[12px] text-faint" title="Rekaman terverifikasi tersedia untuk fallback">
                  <Database size={12} /> Rekaman
                </span>
              )}
            </div>
          </button>
        );
      })}
      <button
        type="button"
        onClick={onUpload}
        disabled={disabled || !!uploadDisabledReason}
        title={uploadDisabledReason ?? "Unggah PDF/gambar klaim sendiri"}
        className={cx(
          "flex min-h-[88px] flex-col items-start justify-center rounded-xl border-2 border-dashed px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
          selected === "upload" ? "border-brand bg-brand-tint/70" : "border-brand-line bg-surface hover:border-brand hover:bg-brand-tint/40",
        )}
      >
        <span className="flex items-center gap-2 text-[15.5px] font-bold text-brand">
          <Upload size={18} strokeWidth={2.4} /> Upload PDF kustom
        </span>
        <span className="mt-1 text-[13px] text-muted">
          {uploadDisabledReason ? (
            <span className="inline-flex items-center gap-1"><CircleAlert size={12} /> {uploadDisabledReason}</span>
          ) : (
            "Seret & lepas 1+ PDF/gambar • pipeline yang sama"
          )}
        </span>
      </button>
    </div>
  );
}
