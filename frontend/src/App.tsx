import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FileSearch, FileText, History, LayoutDashboard, LoaderCircle, MonitorPlay, ScanSearch, Sparkles, ListChecks } from "lucide-react";
import type { FindingItem, HealthInfo, JudgeCitation, RuleResult, RunMode, RunSnapshot, ScenarioInfo } from "./types";
import { api, readRunFromUrl, writeRunToUrl } from "./lib/api";
import { cx, DEFAULT_CASE_META } from "./lib/format";
import { EMPTY_EVIDENCE, findDoc, findField, type EvidenceState, type InspectorTab, type NavOrigin, type View, type ZoomState } from "./lib/evidence";
import { originVisual } from "./lib/status";
import { useRunController } from "./lib/useRunController";
import { MOCK_SCENARIOS } from "./mock/scenarios";
import { CaseHeader, ScenarioBar } from "./components/Header";
import { PipelineTracer } from "./components/PipelineTracer";
import { DecisionBanner } from "./components/DecisionBanner";
import { SummaryView } from "./components/SummaryView";
import { EvidenceView } from "./components/EvidenceView";
import { AuditView } from "./components/AuditView";
import { UploadModal } from "./components/UploadModal";
import { Mono, StatusBadge } from "./components/ui";

type Backend = "checking" | "online" | "offline" | "preview";

export default function App() {
  const initialPreview = new URLSearchParams(window.location.search).get("preview") === "1";
  const [backend, setBackend] = useState<Backend>(initialPreview ? "preview" : "checking");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioInfo[]>(MOCK_SCENARIOS);
  const [selected, setSelected] = useState<string>("s2_missing");
  const [mode, setMode] = useState<RunMode>("live");
  const [uploadOpen, setUploadOpen] = useState(false);

  // Workspace state — lives here so it survives tab switches (zoom, filters, selection).
  const [view, setView] = useState<View>("ringkasan");
  const [ev, setEvState] = useState<EvidenceState>(EMPTY_EVIDENCE);
  const [zoom, setZoom] = useState<ZoomState>({ mode: "width", scale: 1 });
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("fields");
  const [railOpen, setRailOpen] = useState({ review: true, ok: true });
  const [compareMode, setCompareMode] = useState<"focus" | "full">("focus");
  const [showPassedRules, setShowPassedRules] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const { state, startScenario, startUpload, restore, setReviewerActions } = useRunController({ offline: backend === "preview" });
  const snapshot = state.snapshot;
  const setEv = useCallback((u: (p: EvidenceState) => EvidenceState) => setEvState(u), []);

  /* ── Boot: health + scenarios + ?run= restore ── */
  const boot = useCallback(async () => {
    if (backend === "preview") return;
    setBackend("checking");
    const [h, sc] = await Promise.allSettled([api.health(), api.scenarios()]);
    if (h.status === "fulfilled") setHealth(h.value);
    if (sc.status === "fulfilled" && sc.value.length) {
      setScenarios(sc.value);
      setBackend("online");
      if (!sc.value.some((s) => s.id === "s2_missing")) setSelected(sc.value[0].id);
      const runId = readRunFromUrl();
      if (runId) {
        const snap = await restore(runId);
        if (snap?.scenario_id) setSelected(snap.scenario_id);
        else if (snap) setSelected("upload");
      }
    } else if (h.status === "fulfilled") {
      setBackend("online");
    } else {
      setBackend("offline");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  /* ── New result → reset evidence focus to the first document needing review ── */
  const lastRunRef = useRef<string | null>(null);
  useEffect(() => {
    if (!snapshot || snapshot.documents.length === 0) return;
    const key = `${snapshot.run_id}:${snapshot.status}`;
    if (lastRunRef.current === key) return;
    lastRunRef.current = key;
    const first = snapshot.documents.find((d) => d.needs_review) ?? snapshot.documents[0];
    setEvState({ ...EMPTY_EVIDENCE, docId: first.doc_id });
    setRailOpen({ review: true, ok: !snapshot.documents.some((d) => d.needs_review) || snapshot.documents.length <= 6 });
  }, [snapshot]);

  useEffect(() => {
    if (state.phase === "starting") setView("ringkasan");
  }, [state.phase]);

  /* ── Evidence navigation (North Star: temuan → field → halaman sumber → kembali) ── */
  const scrollToWorkspace = () => {
    requestAnimationFrame(() => workspaceRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };

  const openFinding = useCallback(
    (f: FindingItem, origin: NavOrigin, focus?: { docId: string; page: number; fieldKey: string | null }) => {
      if (!snapshot) return;
      const docId = focus?.docId ?? f.primary_doc_id;
      const page = focus?.page ?? f.primary_page_num;
      const doc = findDoc(snapshot, docId);
      const fld = findField(doc, {
        key: focus ? focus.fieldKey : f.primary_field_key,
        page,
        evidenceId: focus ? null : f.primary_evidence_id,
      });
      setEvState({
        docId: doc?.doc_id ?? docId,
        page: fld?.page_num ?? page ?? 1,
        fieldKey: fld?.key ?? null,
        evidenceId: fld?.evidence_id ?? null,
        compare: f.compare_target ?? null,
        compareSeverity: f.severity,
        compareOn: !!f.compare_target,
        origin,
      });
      setInspectorTab("fields");
      setView("bukti");
      scrollToWorkspace();
    },
    [snapshot],
  );

  const openDocTarget = useCallback(
    (docId: string, page: number, fieldKey: string | null, origin: NavOrigin) => {
      if (!snapshot) return;
      const doc = findDoc(snapshot, docId);
      const fld = findField(doc, { key: fieldKey, page });
      setEvState({ ...EMPTY_EVIDENCE, docId: doc?.doc_id ?? docId, page: fld?.page_num ?? page ?? 1, fieldKey: fld?.key ?? null, evidenceId: fld?.evidence_id ?? null, origin });
      setInspectorTab("fields");
      setView("bukti");
      scrollToWorkspace();
    },
    [snapshot],
  );

  const onOpenFinding = (f: FindingItem) => openFinding(f, { kind: "finding", anchorId: `finding-${f.id}`, label: f.title });

  const onOpenRule = (r: RuleResult) => {
    const origin: NavOrigin = { kind: "rule", anchorId: `rule-${r.rule_id}`, label: `${r.rule_id} • ${r.name}` };
    const f = r.finding_id ? snapshot?.findings.find((x) => x.id === r.finding_id) : undefined;
    if (f) openFinding(f, origin);
    else if (r.doc_id) openDocTarget(r.doc_id, r.page_num ?? 1, r.field_key, origin);
  };

  const onOpenCitation = (c: JudgeCitation, i: number) => {
    const origin: NavOrigin = { kind: "citation", anchorId: `citation-${i}`, label: `Sitasi AI: ${c.label}` };
    const f = c.finding_id ? snapshot?.findings.find((x) => x.id === c.finding_id) : undefined;
    if (f) openFinding(f, origin, { docId: c.doc_id, page: c.page_num, fieldKey: c.field_key });
    else openDocTarget(c.doc_id, c.page_num, c.field_key, origin);
  };

  const ctaFinding = useMemo(() => {
    if (!snapshot) return undefined;
    return snapshot.findings.find((f) => f.id === snapshot.cta_finding_id) ?? snapshot.findings.find((f) => f.severity !== "pass" && f.severity !== "info") ?? snapshot.findings[0];
  }, [snapshot]);

  const ctaLabel = useMemo(() => {
    if (!snapshot || !ctaFinding) return null;
    const doc = findDoc(snapshot, ctaFinding.primary_doc_id);
    const fld = findField(doc, { key: ctaFinding.primary_field_key, page: ctaFinding.primary_page_num, evidenceId: ctaFinding.primary_evidence_id });
    const c = ctaFinding.compare_target;
    if (ctaFinding.severity === "fraud") return c ? (c.left_doc_id === c.right_doc_id ? `Bandingkan duplikat (hal. ${c.left_page_num} vs ${c.right_page_num})` : "Bandingkan bukti duplikat") : "Lihat bukti antifraud";
    if (fld?.status === "Kosong") return "Lihat bagian yang kosong";
    if (fld?.status === "Tertutup") return "Lihat area yang tertutup";
    if (fld?.status === "Tidak terbaca") return "Lihat area yang tidak terbaca";
    if (ctaFinding.severity === "pass") return c ? "Lihat bukti rekonsiliasi" : "Lihat bukti utama";
    return "Lihat bukti penentu";
  }, [snapshot, ctaFinding]);

  const onCta = () => ctaFinding && openFinding(ctaFinding, { kind: "cta", anchorId: `finding-${ctaFinding.id}`, label: ctaFinding.title });

  const goBack = useCallback(() => {
    setView("ringkasan");
    setFlash(ev.origin?.anchorId ?? null);
  }, [ev.origin]);

  // Return-to-finding: scroll and flash the originating card.
  useEffect(() => {
    if (view !== "ringkasan" || !flash) return;
    const id = flash;
    const t = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.classList.remove("animate-flash");
        void el.offsetWidth;
        el.classList.add("animate-flash");
        el.focus({ preventScroll: true });
        window.setTimeout(() => el.classList.remove("animate-flash"), 1700);
      }
      setFlash(null);
    }, 60);
    return () => window.clearTimeout(t);
  }, [view, flash, showPassedRules]);

  // Esc on the evidence view = "Kembali ke temuan"
  useEffect(() => {
    if (view !== "bukti" || !ev.origin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) goBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, ev.origin, goBack]);

  const onOpenStage = (stage: number) => {
    if (!snapshot) return;
    if (stage === 1 || stage === 2) {
      if (!ev.docId && snapshot.documents[0]) setEvState((p) => ({ ...p, docId: (snapshot.documents.find((d) => d.needs_review) ?? snapshot.documents[0]).doc_id }));
      setEvState((p) => ({ ...p, compareOn: false }));
      setInspectorTab(stage === 1 ? "ocr" : "fields");
      setView("bukti");
    } else {
      setView("ringkasan");
    }
    scrollToWorkspace();
  };

  /* ── Run actions ── */
  const startSelected = () => {
    if (selected === "upload") return setUploadOpen(true);
    void startScenario(selected, mode);
  };
  const retry = () => {
    const s = state.source;
    if (s?.kind === "upload") void startUpload(s.files);
    else if (s?.kind === "restore") {
      // The stored run could not be restored — start a fresh run of the selected scenario instead.
      writeRunToUrl(null);
      if (selected === "upload") setUploadOpen(true);
      else void startScenario(selected, mode);
    }
    else void startScenario(s?.kind === "scenario" ? s.scenarioId : selected, "live");
  };
  const replay = () => {
    const sid = state.source?.kind === "scenario" ? state.source.scenarioId : snapshot?.scenario_id ?? (selected !== "upload" ? selected : "s2_missing");
    void startScenario(sid, "replay");
  };

  const submitReview = async (body: { reviewer_name: string; decision: string; note: string; cited_evidence_ids: string[] }) => {
    if (!snapshot) return [];
    if (backend === "preview") {
      const next = [...snapshot.reviewer_actions, { id: `rev_${Date.now()}`, created_at: new Date().toISOString(), ...body }];
      setReviewerActions(next);
      return next;
    }
    const actions = await api.review(snapshot.run_id, body);
    setReviewerActions(actions);
    return actions;
  };

  const meta = snapshot?.case_meta ?? DEFAULT_CASE_META;
  const busy = state.phase === "starting" || state.phase === "running";
  const selectedInfo = scenarios.find((s) => s.id === selected);
  const issueCount = snapshot?.findings.filter((f) => f.severity !== "pass" && f.severity !== "info").length ?? 0;
  const activeRunScenario = state.source?.kind === "scenario" ? state.source.scenarioId : snapshot?.scenario_id ?? null;

  return (
    <div className="min-h-screen pb-16">
      <CaseHeader
        meta={meta}
        phase={state.phase}
        mode={mode}
        onModeChange={setMode}
        onStart={startSelected}
        startDisabled={backend === "offline" || backend === "checking"}
        health={health}
        backend={backend}
        hasResult={!!snapshot && state.phase === "completed"}
      />

      {backend === "preview" && (
        <div className="border-b border-warn-line bg-warn-tint">
          <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-2 px-4 py-1.5 text-[14px] text-warn sm:px-6">
            <MonitorPlay size={16} />
            <b>Pratinjau lokal</b> — data contoh antarmuka untuk latihan presentasi (bukan hasil pipeline). Halaman dokumen dirender sintetis di browser.
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[1680px] space-y-4 px-4 pt-4 sm:px-6">
        <ScenarioBar
          scenarios={scenarios}
          selected={selected}
          onSelect={setSelected}
          onUpload={() => {
            setSelected("upload");
            setUploadOpen(true);
          }}
          disabled={busy}
          uploadDisabledReason={backend === "preview" ? "Butuh server backend" : backend === "offline" ? "Server belum terhubung" : null}
          activeRunScenario={activeRunScenario}
        />

        <PipelineTracer stages={state.stages} phase={state.phase} origin={state.liveOrigin ?? snapshot?.origin ?? null} transport={state.transport} canOpen={!!snapshot && snapshot.documents.length > 0} onOpenStage={onOpenStage} />

        <DecisionBanner
          phase={state.phase}
          snapshot={snapshot}
          stages={state.stages}
          liveDetail={state.liveDetail}
          startedAt={state.startedAt}
          errorMessage={state.errorMessage}
          canReplay={state.canReplay || !!snapshot?.audit.can_replay_cache || (state.source?.kind === "scenario" && !!scenarios.find((s) => s.id === (state.source as { scenarioId: string }).scenarioId)?.has_cached_trace)}
          ctaLabel={ctaLabel}
          onCta={onCta}
          onRetry={retry}
          retryLabel={state.source?.kind === "restore" ? "Mulai verifikasi baru" : "Coba lagi"}
          onReplay={replay}
          backend={backend}
          onOpenPreview={() => setBackend("preview")}
          onRecheckBackend={() => void boot()}
          selectedLabel={selected === "upload" ? "Upload PDF kustom" : selectedInfo ? `${selectedInfo.short_label} — ${selectedInfo.title}` : null}
        />

        <div ref={workspaceRef} className="scroll-mt-[92px]">
          {snapshot && (snapshot.documents.length > 0 || snapshot.findings.length > 0) ? (
            <Workspace
              snapshot={snapshot}
              view={view}
              setView={setView}
              issueCount={issueCount}
              hasBack={!!ev.origin}
            >
              {view === "ringkasan" && (
                <SummaryView
                  snapshot={snapshot}
                  onOpenFinding={onOpenFinding}
                  onOpenRule={onOpenRule}
                  onOpenCitation={onOpenCitation}
                  showPassedRules={showPassedRules}
                  onTogglePassedRules={() => setShowPassedRules((v) => !v)}
                />
              )}
              {view === "bukti" && (
                <EvidenceView
                  snapshot={snapshot}
                  ev={ev}
                  setEv={setEv}
                  zoom={zoom}
                  setZoom={setZoom}
                  inspectorTab={inspectorTab}
                  setInspectorTab={setInspectorTab}
                  railOpen={railOpen}
                  setRailOpen={setRailOpen}
                  compareMode={compareMode}
                  setCompareMode={setCompareMode}
                  onBack={goBack}
                />
              )}
              {view === "riwayat" && <AuditView snapshot={snapshot} readOnly={busy} onSubmitReview={submitReview} />}
            </Workspace>
          ) : (
            <ReadyPanel scenario={selected === "upload" ? null : selectedInfo ?? null} phase={state.phase} />
          )}
        </div>
      </main>

      <footer className="mx-auto mt-8 max-w-[1680px] px-4 text-[13px] text-faint sm:px-6">
        Demo verifikasi dokumen klaim berbasis AI • Profil UC001-v1 • Data sintetis BPJS UC-001 OCR Dataset v1.3 • Bukan keputusan klaim resmi.
      </footer>

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onSubmit={(files) => {
          setUploadOpen(false);
          setSelected("upload");
          void startUpload(files);
        }}
      />
    </div>
  );
}

function Workspace({
  snapshot,
  view,
  setView,
  issueCount,
  hasBack,
  children,
}: {
  snapshot: RunSnapshot;
  view: View;
  setView: (v: View) => void;
  issueCount: number;
  hasBack: boolean;
  children: ReactNode;
}) {
  const ov = originVisual(snapshot.origin);
  const tabs: Array<{ id: View; label: string; icon: ReactNode; count?: number; tone?: string }> = [
    { id: "ringkasan", label: "Ringkasan", icon: <LayoutDashboard size={17} />, count: issueCount, tone: issueCount ? "bg-warn text-white" : "bg-ok text-white" },
    { id: "bukti", label: "Bukti dokumen", icon: <FileSearch size={17} />, count: snapshot.documents.length },
    { id: "riwayat", label: "Riwayat & Audit", icon: <History size={17} />, count: snapshot.reviewer_actions.length || undefined },
  ];
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line">
        <nav className="-mb-px flex gap-1" role="tablist" aria-label="Tampilan workspace">
          {tabs.map((t) => {
            const active = view === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setView(t.id)}
                className={cx(
                  "inline-flex items-center gap-2 border-b-[3px] px-4 pb-2.5 pt-2 text-[16px] font-bold transition-colors",
                  active ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink",
                )}
              >
                {t.icon}
                {t.label}
                {t.count != null && (
                  <span className={cx("rounded-full px-1.5 py-[1px] text-[12px] font-bold num", t.tone ?? (active ? "bg-brand text-white" : "bg-subtle text-ink-2"))}>{t.count}</span>
                )}
                {t.id === "bukti" && hasBack && view !== "bukti" && <span className="h-1.5 w-1.5 rounded-full bg-brand" title="Ada konteks bukti terbuka" />}
              </button>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 pb-2 text-[13px] text-muted">
          <StatusBadge visual={ov} size="xs" />
          <span>
            Run <Mono className="text-ink-2">{snapshot.run_id}</Mono>
          </span>
        </div>
      </div>
      {children}
    </div>
  );
}

function ReadyPanel({ scenario, phase }: { scenario: ScenarioInfo | null; phase: string }) {
  const running = phase === "starting" || phase === "running";
  const steps = [
    { icon: <ScanSearch size={20} />, title: "1 · Baca dokumen", body: "PyMuPDF untuk PDF native, RapidOCR/VLM untuk scan, foto & tulisan tangan — lengkap dengan koordinat sumber." },
    { icon: <FileText size={20} />, title: "2 · Petakan data", body: "LLM memetakan teks ke field terstruktur. Kotak kosong tetap Kosong — tidak pernah ditebak." },
    { icon: <ListChecks size={20} />, title: "3 · Verifikasi", body: "Aturan deterministik UC001-v1 (PerBPJS 7/2018) + penilaian kontekstual AI bersitasi bukti." },
    { icon: <Sparkles size={20} />, title: "4 · Hasil", body: "Verdict + skor transparan. Klik temuan apa pun untuk melihat bukti asli di halaman sumber." },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="rounded-xl border border-line bg-surface p-5 shadow-card lg:col-span-7">
        <h3 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted">Cara kerja verifikasi</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {steps.map((s, i) => (
            <div key={i} className="flex gap-3 rounded-lg border border-line-soft bg-canvas p-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand">{s.icon}</div>
              <div>
                <div className="text-[16px] font-bold">{s.title}</div>
                <div className="mt-0.5 text-[14px] leading-snug text-ink-2">{s.body}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-line bg-surface p-5 shadow-card lg:col-span-5">
        <h3 className="flex items-center justify-between text-[13px] font-bold uppercase tracking-[0.06em] text-muted">
          Berkas yang akan diperiksa
          {running && <LoaderCircle size={15} className="animate-spin text-brand" />}
        </h3>
        {scenario ? (
          <>
            <div className="mt-2 text-[17px] font-bold">{scenario.title}</div>
            <div className="text-[14px] text-muted">{scenario.subtitle}</div>
            <ul className="mt-3 grid gap-1.5">
              {scenario.files.map((f) => {
                const anomaly = !/_Master_/i.test(f);
                return (
                  <li key={f} className={cx("flex items-center gap-2 rounded-md border px-2.5 py-1.5", anomaly ? "border-warn-line bg-warn-tint" : "border-line-soft bg-canvas")}>
                    <FileText size={15} className={anomaly ? "text-warn" : "text-brand"} />
                    <span className="min-w-0 flex-1 truncate font-mono text-[12.5px]">{f}</span>
                    {anomaly && <span className="text-[12px] font-bold text-warn">uji anomali</span>}
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <div className="mt-2 text-[15px] text-ink-2">Berkas kustom dari unggahan. Halaman diklasifikasikan otomatis ke 18 jenis dokumen FKRTL atau "Jenis belum dikenali".</div>
        )}
      </div>
    </div>
  );
}
