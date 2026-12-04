import { useMemo, useState } from "react";
import {
  ArrowRight,
  Bot,
  ChevronDown,
  ChevronRight,
  Columns2,
  FileSearch,
  Gauge,
  Info,
  ListChecks,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import type { FindingItem, JudgeCitation, RuleGroup, RuleResult, RunSnapshot, ScoreComponent } from "../types";
import { cx, formatScore } from "../lib/format";
import { findDoc, findField } from "../lib/evidence";
import { isPassingRule, judgeVisual, ruleVisual, SEVERITY_ORDER, severityVisual, TONE, fieldStatusVisual } from "../lib/status";
import { Card, EmptyState, Mono, SectionTitle, StatusBadge } from "./ui";

export function SummaryView({
  snapshot,
  onOpenFinding,
  onOpenRule,
  onOpenCitation,
  showPassedRules,
  onTogglePassedRules,
}: {
  snapshot: RunSnapshot;
  onOpenFinding: (f: FindingItem) => void;
  onOpenRule: (r: RuleResult) => void;
  onOpenCitation: (c: JudgeCitation, index: number) => void;
  showPassedRules: boolean;
  onTogglePassedRules: () => void;
}) {
  const sorted = useMemo(
    () => [...snapshot.findings].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]),
    [snapshot.findings],
  );
  const issues = sorted.filter((f) => f.severity === "fraud" || f.severity === "blocking" || f.severity === "warning");
  const notes = sorted.filter((f) => f.severity === "info" || f.severity === "pass");

  return (
    <div className="grid gap-5 xl:grid-cols-12">
      <div className="space-y-5 xl:col-span-7">
        <Card className="p-5">
          <SectionTitle
            icon={<TriangleAlert size={15} />}
            right={<span className="text-[13px] text-muted">Klik temuan → bukti asli pada halaman sumber</span>}
          >
            Temuan utama
          </SectionTitle>
          {issues.length === 0 && (
            <div className="mb-3 flex items-center gap-3 rounded-lg border border-ok-line bg-ok-tint px-4 py-3 text-[15px] text-ok">
              <ShieldCheck size={20} />
              <span className="font-semibold">Tidak ada temuan pemblokir. Seluruh bukti wajib dan aturan pemblokir lolos.</span>
            </div>
          )}
          <div className="space-y-3">
            {issues.map((f) => (
              <FindingCard key={f.id} f={f} snapshot={snapshot} onOpen={() => onOpenFinding(f)} />
            ))}
          </div>
          {notes.length > 0 && (
            <>
              <div className="mb-2 mt-5 text-[13px] font-bold uppercase tracking-[0.06em] text-muted">Konfirmasi & catatan konteks</div>
              <div className="space-y-2.5">
                {notes.map((f) => (
                  <FindingCard key={f.id} f={f} snapshot={snapshot} onOpen={() => onOpenFinding(f)} compact />
                ))}
              </div>
            </>
          )}
        </Card>

        <RuleChecklist rules={snapshot.rules} onOpenRule={onOpenRule} showPassed={showPassedRules} onToggle={onTogglePassedRules} />
      </div>

      <div className="space-y-5 xl:col-span-5">
        <ScoreCard snapshot={snapshot} />
        <JudgeCard snapshot={snapshot} onOpenCitation={onOpenCitation} />
      </div>
    </div>
  );
}

function evidenceLinkText(f: FindingItem, snapshot: RunSnapshot): string {
  const c = f.compare_target;
  if (c) {
    if (c.left_doc_id === c.right_doc_id) return `Bandingkan ${c.left_doc_id} hal. ${c.left_page_num} vs hal. ${c.right_page_num}`;
    return `Bandingkan ${c.left_doc_id} vs ${c.right_doc_id}`;
  }
  const doc = findDoc(snapshot, f.primary_doc_id);
  const fld = findField(doc, { key: f.primary_field_key, page: f.primary_page_num, evidenceId: f.primary_evidence_id });
  return `${f.primary_doc_id} • Hal. ${f.primary_page_num}${fld ? ` • ${fld.label}` : ""}`;
}

function FindingCard({ f, snapshot, onOpen, compact }: { f: FindingItem; snapshot: RunSnapshot; onOpen: () => void; compact?: boolean }) {
  const sv = severityVisual(f.severity);
  const t = TONE[sv.tone];
  const doc = findDoc(snapshot, f.primary_doc_id);
  const fld = findField(doc, { key: f.primary_field_key, page: f.primary_page_num, evidenceId: f.primary_evidence_id });
  return (
    <button
      id={`finding-${f.id}`}
      type="button"
      onClick={onOpen}
      className={cx(
        "group relative block w-full overflow-hidden rounded-lg border border-line bg-surface text-left transition-all hover:border-brand hover:shadow-pop focus-visible:border-brand",
        compact ? "py-2.5 pl-5 pr-4" : "py-3.5 pl-5 pr-4",
      )}
    >
      <span className={cx("absolute inset-y-0 left-0 w-[5px]", t.solid)} aria-hidden />
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge visual={sv} size="xs" label={f.badge || sv.label} solid={f.severity === "fraud"} />
        {fld && fld.status !== "Valid" && !(f.badge || "").toLowerCase().includes(fld.status.toLowerCase()) && <StatusBadge visual={fieldStatusVisual(fld.status)} size="xs" />}
        {f.regulatory_ref && (
          <span className="inline-flex items-center gap-1 rounded border border-line bg-canvas px-1.5 text-[11.5px] font-semibold text-ink-2">
            <Scale size={11} /> {f.regulatory_ref}
          </span>
        )}
      </div>
      <div className={cx("mt-1.5 font-bold leading-snug", compact ? "text-[15.5px]" : "text-[17px]")}>{f.title}</div>
      {!compact && <p className="mt-1 text-[15px] leading-snug text-ink-2">{f.description}</p>}
      {compact && <p className="mt-0.5 line-clamp-2 text-[14px] leading-snug text-muted">{f.description}</p>}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-brand group-hover:underline">
          {f.compare_target ? <Columns2 size={15} /> : <FileSearch size={15} />}
          {evidenceLinkText(f, snapshot)}
          <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        </span>
        {f.rule_id && <Mono className="text-faint">{f.rule_id}</Mono>}
      </div>
    </button>
  );
}

function ratioTone(c: ScoreComponent) {
  const r = c.max ? c.earned / c.max : 0;
  if (r >= 0.999) return "ok" as const;
  if (r >= 0.5) return "warn" as const;
  return "risk" as const;
}

export function ScoreCard({ snapshot }: { snapshot: RunSnapshot }) {
  const { total, threshold, components, fraud_flag, judge_status } = snapshot.scores;
  const pass = total >= threshold;
  const gated = pass && snapshot.verdict != null && snapshot.verdict !== "APPROVED";
  const jv = judgeVisual(judge_status);
  return (
    <Card className="p-5">
      <SectionTitle icon={<Gauge size={15} />} right={<span className="text-[13px] font-semibold text-muted">Ambang ≥ {threshold}</span>}>
        Kalkulasi skor dokumen
      </SectionTitle>
      <div className="flex items-end justify-between gap-4">
        <div className="flex items-baseline gap-1.5">
          <span className={cx("text-[52px] font-extrabold leading-none tracking-[-0.03em] num", gated ? "text-ink" : pass ? "text-ok" : "text-warn")}>{formatScore(total)}</span>
          <span className="text-[22px] font-bold text-faint num">/ 100</span>
        </div>
        <StatusBadge
          size="md"
          visual={
            gated
              ? { tone: "warn", icon: TriangleAlert, label: `≥ ${threshold}, tetapi hard gate aktif` }
              : pass
                ? { tone: "ok", icon: ShieldCheck, label: `Memenuhi ambang ${threshold}` }
                : { tone: "warn", icon: TriangleAlert, label: `Di bawah ambang ${threshold}` }
          }
        />
      </div>
      {gated && (
        <p className="mt-2 rounded-md bg-warn-tint px-2.5 py-1.5 text-[13.5px] font-semibold text-warn">
          Skor memenuhi ambang, namun penghalang kelengkapan/antifraud tetap menentukan verdict {snapshot.verdict}.
        </p>
      )}
      {/* Total bar with threshold marker */}
      <div className="relative mt-3 h-3 rounded-full bg-subtle">
        <div className={cx("h-full rounded-full transition-[width] duration-700", gated ? "bg-ink-2" : pass ? "bg-ok" : "bg-warn")} style={{ width: `${Math.min(100, total)}%` }} />
        <div className="absolute -top-1.5 bottom-[-6px] w-[2px] bg-ink" style={{ left: `${threshold}%` }} aria-hidden />
        <div className="absolute -bottom-6 -translate-x-1/2 text-[12px] font-bold text-ink num" style={{ left: `${threshold}%` }}>
          {threshold}
        </div>
      </div>

      <div className="mt-8 space-y-3.5">
        {components.map((c) => {
          const tone = ratioTone(c);
          return (
            <div key={c.key}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[15.5px] font-semibold">{c.label}</span>
                <span className="text-[15.5px] num">
                  <b className={TONE[tone].text}>{formatScore(c.earned)}</b>
                  <span className="text-muted"> / {formatScore(c.max)}</span>
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-subtle">
                <div className={cx("h-full rounded-full transition-[width] duration-700", TONE[tone].bar)} style={{ width: `${c.max ? (c.earned / c.max) * 100 : 0}%` }} />
              </div>
              <div className="mt-1 flex justify-between gap-3 text-[13.5px] text-muted">
                <span>{c.note}</span>
                <span className="shrink-0 font-mono text-[12px] num">
                  {c.numerator}/{c.denominator}
                </span>
              </div>
            </div>
          );
        })}
        {components.length === 0 && <div className="text-[14px] text-muted">Rincian skor belum tersedia.</div>}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-line pt-4">
        <div className={cx("rounded-lg border px-3 py-2", fraud_flag.escalated ? "border-risk-line bg-risk-tint" : "border-ok-line bg-ok-tint")}>
          <div className="text-[12.5px] font-semibold uppercase tracking-wide text-muted">Bendera antifraud</div>
          <div className={cx("mt-0.5 flex items-center gap-1.5 text-[15px] font-bold", fraud_flag.escalated ? "text-risk" : "text-ok")}>
            {fraud_flag.escalated ? <ShieldAlert size={17} /> : <ShieldCheck size={17} />}
            {fraud_flag.label}
          </div>
        </div>
        <div className={cx("rounded-lg border px-3 py-2", TONE[jv.tone].border, TONE[jv.tone].bg)}>
          <div className="text-[12.5px] font-semibold uppercase tracking-wide text-muted">Penilaian AI</div>
          <div className={cx("mt-0.5 flex items-center gap-1.5 text-[15px] font-bold", TONE[jv.tone].text)}>
            <jv.icon size={17} />
            {jv.label}
          </div>
        </div>
      </div>
      <p className="mt-3 flex gap-2 text-[13.5px] leading-snug text-muted">
        <Info size={15} className="mt-0.5 shrink-0" />
        Gerbang keras (bukti wajib & duplikasi) dievaluasi lebih dulu. Skor tinggi tidak membatalkan penghalang; bendera antifraud & penilaian AI ditampilkan terpisah.
      </p>
    </Card>
  );
}

const GROUP_ORDER: RuleGroup[] = ["Antifraud", "Kelengkapan", "Identitas", "Kronologi", "Finansial", "Klinis", "Kualitas"];

function RuleChecklist({ rules, onOpenRule, showPassed, onToggle }: { rules: RuleResult[]; onOpenRule: (r: RuleResult) => void; showPassed: boolean; onToggle: () => void }) {
  const passedCount = rules.filter(isPassingRule).length;
  const groups = GROUP_ORDER.map((g) => ({ g, items: rules.filter((r) => r.group === g) })).filter((x) => x.items.length);
  const extra = rules.filter((r) => !GROUP_ORDER.includes(r.group));
  if (extra.length) groups.push({ g: "Kualitas", items: extra });

  return (
    <Card className="p-5">
      <SectionTitle
        icon={<ListChecks size={15} />}
        right={
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-[13.5px] font-semibold text-ink-2 hover:border-brand hover:text-brand"
          >
            {showPassed ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {showPassed ? "Sembunyikan aturan lolos" : `Tampilkan ${passedCount} aturan lolos`}
          </button>
        }
      >
        Checklist aturan deterministik
      </SectionTitle>
      <div className="-mt-1 mb-3 text-[13.5px] text-muted">
        Profil <Mono>UC001-v1</Mono> • referensi PerBPJS 7/2018 • {passedCount}/{rules.length} lolos
      </div>
      {rules.length === 0 && <EmptyState icon={<ListChecks size={22} />} title="Belum ada hasil aturan" />}
      <div className="space-y-4">
        {groups.map(({ g, items }) => {
          const visible = items.filter((r) => showPassed || !isPassingRule(r));
          const passed = items.filter(isPassingRule).length;
          if (visible.length === 0) return null;
          return (
            <div key={g}>
              <div className="mb-1 flex items-center justify-between border-b border-line pb-1">
                <span className="text-[14px] font-bold">{g}</span>
                <span className={cx("text-[13px] font-semibold num", passed === items.length ? "text-ok" : "text-warn")}>
                  {passed}/{items.length} lolos
                </span>
              </div>
              <ul>
                {visible.map((r) => (
                  <RuleRow key={r.rule_id} r={r} onOpen={() => onOpenRule(r)} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {!showPassed && groups.some(({ items }) => items.every(isPassingRule)) && (
        <button
          type="button"
          onClick={onToggle}
          className="mt-4 flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-ok-line bg-ok-tint px-3 py-2 text-left text-[14px] text-ok hover:border-ok"
        >
          <ShieldCheck size={16} />
          <span className="font-bold">Lolos penuh:</span>
          {groups
            .filter(({ items }) => items.every(isPassingRule))
            .map(({ g, items }) => (
              <span key={g} className="font-semibold num">
                {g} {items.length}/{items.length}
              </span>
            ))}
        </button>
      )}
    </Card>
  );
}

function RuleRow({ r, onOpen }: { r: RuleResult; onOpen: () => void }) {
  const v = ruleVisual(r);
  const navigable = !!(r.doc_id || r.finding_id);
  return (
    <li id={`rule-${r.rule_id}`} className="border-b border-line-soft last:border-b-0">
      <button
        type="button"
        disabled={!navigable}
        onClick={onOpen}
        className={cx("group grid w-full grid-cols-[112px_1fr_auto] items-start gap-3 rounded-md px-1.5 py-2 text-left", navigable && "hover:bg-brand-tint/50")}
      >
        <span className="pt-[1px]">
          <StatusBadge visual={v} size="xs" />
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold leading-snug">
            {r.name}
            {r.hard_gate && (
              <span className={cx("ml-1.5 inline-flex rounded px-1 align-middle text-[11px] font-bold uppercase tracking-wide", r.hard_gate === "fraud" ? "bg-risk-tint text-risk" : "bg-warn-tint text-warn")}>
                Hard gate
              </span>
            )}
          </span>
          {r.detail && <span className="mt-0.5 block text-[13.5px] text-muted">{r.detail}</span>}
        </span>
        <span className="flex flex-col items-end gap-1">
          {r.regulatory_ref && (
            <span className="inline-flex items-center gap-1 rounded border border-brand-line bg-brand-tint px-1.5 text-[11.5px] font-semibold text-brand">
              <Scale size={11} /> {r.regulatory_ref}
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Mono className="text-faint">{r.rule_id}</Mono>
            {navigable && (
              <span className="inline-flex items-center gap-0.5 text-[12.5px] font-semibold text-brand opacity-70 group-hover:opacity-100">
                {r.doc_id ?? "Bukti"}
                {r.page_num ? ` h.${r.page_num}` : ""} <ArrowRight size={12} />
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

function JudgeCard({ snapshot, onOpenCitation }: { snapshot: RunSnapshot; onOpenCitation: (c: JudgeCitation, i: number) => void }) {
  const j = snapshot.ai_judge;
  const [allCitations, setAllCitations] = useState(false);
  const LIMIT = 6;
  const shown = allCitations ? j.citations : j.citations.slice(0, LIMIT);
  const v = judgeVisual(j.status);
  return (
    <Card className="p-5">
      <SectionTitle icon={<Sparkles size={15} />} right={<StatusBadge visual={v} size="sm" />}>
        Penilaian kontekstual AI
      </SectionTitle>
      {j.summary_id ? (
        <p className="text-[15.5px] leading-relaxed text-ink">{j.summary_id}</p>
      ) : (
        <p className="text-[15px] text-muted">Ringkasan penilaian AI belum tersedia.</p>
      )}
      {j.recommended_next_step && (
        <div className="mt-3 rounded-lg border border-brand-line bg-brand-tint/60 px-3.5 py-2.5">
          <div className="text-[12.5px] font-bold uppercase tracking-wide text-brand">Langkah berikutnya</div>
          <div className="mt-0.5 text-[15px] font-semibold">{j.recommended_next_step}</div>
        </div>
      )}
      {j.citations.length > 0 && (
        <div className="mt-3.5">
          <div className="mb-1.5 text-[12.5px] font-bold uppercase tracking-wide text-muted">Sitasi bukti ({j.citations.length})</div>
          <div className="flex flex-wrap gap-2">
            {shown.map((c, i) => (
              <button
                key={`${c.doc_id}-${c.field_key}-${i}`}
                id={`citation-${i}`}
                type="button"
                onClick={() => onOpenCitation(c, i)}
                className="group inline-flex items-center gap-1.5 rounded-lg border border-brand-line bg-surface px-2.5 py-1.5 text-[14px] font-semibold text-brand transition-colors hover:border-brand hover:bg-brand-tint"
              >
                <FileSearch size={14} />
                {c.label}
                {!/hal\.?\s*\d/i.test(c.label) && <span className="font-mono text-[11.5px] font-normal text-faint">h.{c.page_num}</span>}
              </button>
            ))}
            {j.citations.length > LIMIT && (
              <button
                type="button"
                onClick={() => setAllCitations((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-dashed border-line px-2.5 py-1.5 text-[14px] font-semibold text-ink-2 hover:border-brand hover:text-brand"
              >
                {allCitations ? "Ringkas" : `+${j.citations.length - LIMIT} sitasi lainnya`}
              </button>
            )}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[13px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Bot size={14} /> Model: <Mono className="text-ink-2">{j.model || snapshot.audit.llm_model || "—"}</Mono>
        </span>
        <span className="inline-flex items-center gap-1">
          <ShieldCheck size={13} /> Tidak dapat membatalkan hard gate deterministik
        </span>
      </div>
    </Card>
  );
}
