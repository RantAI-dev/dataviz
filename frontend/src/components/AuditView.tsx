import { useMemo, useState } from "react";
import { CircleCheck, Clock, FileStack, Fingerprint, Gavel, History, LoaderCircle, Lock, Save, ShieldAlert, ClipboardList, UserCheck, FileWarning } from "lucide-react";
import type { ReviewerAction, RunSnapshot } from "../types";
import { cx, formatDateTime, formatMs, shortHash } from "../lib/format";
import { fieldStatusVisual, originVisual, TONE, verdictVisual } from "../lib/status";
import { citableEvidence } from "../lib/evidence";
import { Button, Card, CopyButton, KV, Mono, SectionTitle, StatusBadge } from "./ui";

const DECISIONS = [
  { value: "Sesuai rekomendasi AI", hint: "Menyetujui rekomendasi mesin apa adanya", icon: CircleCheck, tone: "ok" as const },
  { value: "Minta kelengkapan ke RS", hint: "Pending • kirim permintaan dokumen", icon: FileWarning, tone: "warn" as const },
  { value: "Eskalasi Tim Antifraud", hint: "Teruskan ke tinjauan antifraud", icon: ShieldAlert, tone: "risk" as const },
  { value: "Override: Setujui bersyarat", hint: "Wajib alasan & sitasi bukti", icon: Gavel, tone: "info" as const },
];

export function AuditView({
  snapshot,
  readOnly,
  onSubmitReview,
}: {
  snapshot: RunSnapshot;
  readOnly: boolean;
  onSubmitReview: (body: { reviewer_name: string; decision: string; note: string; cited_evidence_ids: string[] }) => Promise<ReviewerAction[]>;
}) {
  const ov = originVisual(snapshot.origin);
  const vv = verdictVisual(snapshot.verdict);
  const maxStage = Math.max(1, ...snapshot.stages.map((s) => s.elapsed_ms ?? 0));
  const totalPages = snapshot.documents.reduce((n, d) => n + d.page_count, 0);

  return (
    <div className="grid gap-5 xl:grid-cols-12">
      <div className="space-y-5 xl:col-span-7">
        <Card className="p-5">
          <SectionTitle icon={<Fingerprint size={15} />} right={<StatusBadge visual={ov} size="sm" label={`Asal eksekusi: ${ov.label}`} />}>
            Metadata eksekusi & provenance
          </SectionTitle>
          <div className="grid gap-x-8 md:grid-cols-2">
            <div>
              <KV k="Run ID" mono>{snapshot.run_id || "—"}</KV>
              <KV k="Skenario" mono>{snapshot.scenario_id ?? "Upload kustom"}</KV>
              <KV k="Profil aturan" mono>{snapshot.audit.rule_profile || snapshot.profile_version}</KV>
              <KV k="Dimulai">{formatDateTime(snapshot.created_at)}</KV>
              <KV k="Selesai">{formatDateTime(snapshot.completed_at)}</KV>
              <KV k="Total durasi">{formatMs(snapshot.total_elapsed_ms)}</KV>
            </div>
            <div>
              <KV k="Mesin OCR">{snapshot.audit.ocr_engine || "—"}</KV>
              <KV k="Model LLM" mono>{snapshot.audit.llm_model || snapshot.ai_judge.model || "—"}</KV>
              <KV k="Dokumen">{snapshot.documents.length} berkas • {totalPages} halaman</KV>
              <KV k="Fallback cache">{snapshot.audit.can_replay_cache ? "Tersedia" : "Tidak tersedia"}</KV>
              <div className="border-b border-line-soft py-2 last:border-b-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] text-muted">Input SHA-256</span>
                  {snapshot.audit.input_sha256 && <CopyButton text={snapshot.audit.input_sha256} />}
                </div>
                <div className="mt-1 break-all font-mono text-[12px] leading-relaxed text-ink-2">{snapshot.audit.input_sha256 || "—"}</div>
              </div>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <SectionTitle icon={<Clock size={15} />}>Waktu per tahap</SectionTitle>
          <ul className="space-y-2.5">
            {snapshot.stages.map((s) => (
              <li key={s.stage} className="grid grid-cols-[150px_1fr_80px] items-center gap-3">
                <span className="text-[15px] font-semibold">
                  <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-subtle text-[12px] font-bold num">{s.stage}</span>
                  {s.name}
                </span>
                <div className="min-w-0">
                  <div className="h-2.5 overflow-hidden rounded-full bg-subtle">
                    <div className={cx("h-full rounded-full", s.status === "error" ? "bg-risk" : s.status === "done" ? "bg-brand" : "bg-line")} style={{ width: `${((s.elapsed_ms ?? 0) / maxStage) * 100}%` }} />
                  </div>
                  <div className="mt-0.5 truncate text-[13px] text-muted">
                    {s.detail}
                    {s.subrows && (s.subrows.deterministic || s.subrows.ai_judge) ? ` • Aturan: ${s.subrows.deterministic} • AI: ${s.subrows.ai_judge}` : ""}
                  </div>
                </div>
                <span className="text-right text-[14px] font-semibold num">{formatMs(s.elapsed_ms)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5">
          <SectionTitle icon={<FileStack size={15} />}>Berkas input & metode ekstraksi</SectionTitle>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-[14px]">
              <thead>
                <tr className="border-b border-line text-left text-[12.5px] uppercase tracking-wide text-muted">
                  <th className="py-1.5 pr-3 font-bold">Dokumen</th>
                  <th className="py-1.5 pr-3 font-bold">Berkas</th>
                  <th className="py-1.5 pr-3 font-bold">Metode</th>
                  <th className="py-1.5 pr-3 text-right font-bold">Hal.</th>
                  <th className="py-1.5 font-bold">SHA-256</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.documents.map((d) => (
                  <tr key={d.doc_id} className="border-b border-line-soft last:border-b-0">
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <Mono className="font-bold">{d.doc_id}</Mono>
                        <StatusBadge visual={fieldStatusVisual(d.status_badge)} size="xs" />
                      </div>
                    </td>
                    <td className="max-w-[240px] truncate py-2 pr-3 font-mono text-[12px] text-ink-2" title={d.filename}>{d.filename}</td>
                    <td className="py-2 pr-3">{d.extraction_method}</td>
                    <td className="py-2 pr-3 text-right num">{d.page_count}</td>
                    <td className="py-2 font-mono text-[12px] text-muted" title={d.sha256}>{shortHash(d.sha256, 8, 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="space-y-5 xl:col-span-5">
        <Card className="overflow-hidden">
          <div className={cx("flex items-start gap-3 border-b px-5 py-4", TONE[vv.tone].bg, TONE[vv.tone].border)}>
            <div className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white", TONE[vv.tone].solid)}>
              <vv.icon size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-bold uppercase tracking-wide text-muted">Rekomendasi awal mesin</span>
                <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-muted">
                  <Lock size={12} /> Tidak dapat diubah
                </span>
              </div>
              <div className={cx("text-[20px] font-extrabold leading-tight", TONE[vv.tone].text)}>{snapshot.verdict ?? "—"}</div>
              <div className="mt-0.5 text-[14.5px] text-ink">{snapshot.audit.machine_recommendation || snapshot.verdict_title}</div>
            </div>
          </div>
          <ReviewForm snapshot={snapshot} readOnly={readOnly} onSubmit={onSubmitReview} />
        </Card>

        <Card className="p-5">
          <SectionTitle icon={<History size={15} />} right={<span className="text-[13px] text-muted num">{snapshot.reviewer_actions.length} catatan</span>}>
            Riwayat keputusan verifikator
          </SectionTitle>
          <Timeline snapshot={snapshot} />
        </Card>
      </div>
    </div>
  );
}

function ReviewForm({
  snapshot,
  readOnly,
  onSubmit,
}: {
  snapshot: RunSnapshot;
  readOnly: boolean;
  onSubmit: (body: { reviewer_name: string; decision: string; note: string; cited_evidence_ids: string[] }) => Promise<ReviewerAction[]>;
}) {
  const suggested = snapshot.verdict === "INDIKASI FRAUD" ? DECISIONS[2].value : snapshot.verdict === "DATA KURANG" ? DECISIONS[1].value : DECISIONS[0].value;
  const [name, setName] = useState("Verifikator BPJS");
  const [decision, setDecision] = useState(suggested);
  const [note, setNote] = useState("");
  const evidence = useMemo(() => citableEvidence(snapshot), [snapshot]);
  const [cited, setCited] = useState<string[]>(() => evidence.slice(0, 1).map((e) => e.id));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  const needsNote = decision.startsWith("Override");
  const canSubmit = !readOnly && name.trim().length > 0 && (!needsNote || (note.trim().length > 0 && cited.length > 0)) && state !== "saving";

  const submit = async () => {
    setState("saving");
    setErr(null);
    try {
      await onSubmit({ reviewer_name: name.trim(), decision, note: note.trim(), cited_evidence_ids: cited });
      setState("saved");
      setNote("");
      window.setTimeout(() => setState("idle"), 2200);
    } catch (e) {
      setErr((e as Error).message);
      setState("error");
    }
  };

  return (
    <div className="p-5">
      <div className="mb-3 flex items-center gap-2">
        <UserCheck size={17} className="text-brand" />
        <h3 className="text-[16px] font-bold">Keputusan verifikator</h3>
      </div>
      <p className="mb-3 text-[13.5px] leading-snug text-muted">Keputusan manusia dicatat terpisah. Rekomendasi awal mesin di atas selalu disimpan dan tidak pernah ditimpa.</p>

      <label className="mb-1 block text-[13px] font-semibold text-ink-2" htmlFor="rev-name">Nama verifikator</label>
      <input
        id="rev-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        disabled={readOnly}
        className="mb-3 h-10 w-full rounded-lg border border-line bg-surface px-3 text-[15px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      />

      <div className="mb-1 text-[13px] font-semibold text-ink-2">Keputusan akhir</div>
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup">
        {DECISIONS.map((d) => {
          const active = decision === d.value;
          const t = TONE[d.tone];
          return (
            <button
              key={d.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={readOnly}
              onClick={() => setDecision(d.value)}
              className={cx(
                "flex items-start gap-2 rounded-lg border px-3 py-2 text-left transition-colors",
                active ? `${t.border} ${t.bg} shadow-[0_0_0_1px_currentColor] ${t.text}` : "border-line bg-surface hover:border-brand-line",
              )}
            >
              <d.icon size={17} className={cx("mt-0.5 shrink-0", t.text)} />
              <span className="min-w-0">
                <span className={cx("block text-[14px] font-bold leading-tight", active ? t.text : "text-ink")}>{d.value}</span>
                <span className="block text-[12.5px] leading-snug text-muted">{d.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      <label className="mb-1 block text-[13px] font-semibold text-ink-2" htmlFor="rev-note">
        Catatan {needsNote && <span className="text-risk">* wajib untuk override</span>}
      </label>
      <textarea
        id="rev-note"
        rows={3}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        disabled={readOnly}
        placeholder="Contoh: Diverifikasi pada DOC-03 hal. 1, diagnosis akhir memang kosong."
        className="mb-3 w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-[15px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      />

      <div className="mb-1 text-[13px] font-semibold text-ink-2">Sitasi bukti ({cited.length} dipilih)</div>
      <div className="mb-4 flex max-h-[132px] flex-wrap gap-1.5 overflow-y-auto scrollbar-thin">
        {evidence.length === 0 && <span className="text-[13.5px] text-muted">Tidak ada bukti non-valid untuk disitasi.</span>}
        {evidence.map((e) => {
          const on = cited.includes(e.id);
          const v = fieldStatusVisual(e.status);
          return (
            <button
              key={e.id}
              type="button"
              disabled={readOnly}
              onClick={() => setCited((c) => (on ? c.filter((x) => x !== e.id) : [...c, e.id]))}
              title={e.id}
              className={cx(
                "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[13px] font-semibold transition-colors",
                on ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-2 hover:border-brand-line",
              )}
            >
              <v.icon size={12} /> {e.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={submit} disabled={!canSubmit} size="lg">
          {state === "saving" ? <LoaderCircle size={17} className="animate-spin" /> : <Save size={17} />}
          Simpan keputusan
        </Button>
        {state === "saved" && (
          <span className="inline-flex items-center gap-1 text-[14px] font-semibold text-ok animate-fade-in">
            <CircleCheck size={16} /> Tersimpan di audit trail
          </span>
        )}
        {state === "error" && <span className="text-[14px] font-semibold text-risk">Gagal menyimpan: {err}</span>}
        {readOnly && <span className="text-[13.5px] text-muted">Formulir aktif setelah run selesai.</span>}
      </div>
    </div>
  );
}

function Timeline({ snapshot }: { snapshot: RunSnapshot }) {
  const items = [...snapshot.reviewer_actions].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const vv = verdictVisual(snapshot.verdict);
  return (
    <ol className="relative space-y-4 border-l-2 border-line pl-5">
      <li className="relative">
        <span className={cx("absolute -left-[29px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full text-white ring-4 ring-surface", TONE[vv.tone].solid)}>
          <ClipboardList size={11} />
        </span>
        <div className="text-[13px] text-muted">{formatDateTime(snapshot.completed_at ?? snapshot.created_at)} • Sistem</div>
        <div className="text-[15px] font-semibold">
          Rekomendasi mesin: <span className={TONE[vv.tone].text}>{snapshot.verdict ?? "—"}</span>
        </div>
        <div className="text-[13.5px] text-muted">Profil {snapshot.audit.rule_profile || "UC001-v1"} • asal {snapshot.origin}</div>
      </li>
      {items.map((a) => {
        const d = DECISIONS.find((x) => x.value === a.decision);
        const tone = d?.tone ?? "info";
        const Icon = d?.icon ?? UserCheck;
        return (
          <li key={a.id} className="relative animate-fade-in">
            <span className={cx("absolute -left-[29px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full text-white ring-4 ring-surface", TONE[tone].solid)}>
              <Icon size={11} />
            </span>
            <div className="text-[13px] text-muted">
              {formatDateTime(a.created_at)} • <span className="font-semibold text-ink-2">{a.reviewer_name}</span>
            </div>
            <div className={cx("text-[15px] font-bold", TONE[tone].text)}>{a.decision}</div>
            {a.note && <p className="mt-0.5 text-[14.5px] leading-snug text-ink">{a.note}</p>}
            {a.cited_evidence_ids.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {a.cited_evidence_ids.map((id) => (
                  <span key={id} className="rounded border border-line bg-canvas px-1.5 font-mono text-[11.5px] text-ink-2">{id}</span>
                ))}
              </div>
            )}
          </li>
        );
      })}
      {items.length === 0 && <li className="text-[14px] text-muted">Belum ada keputusan verifikator untuk run ini.</li>}
    </ol>
  );
}
