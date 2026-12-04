import type { RunSnapshot, StageUpdateEvent } from "../types";
import { buildMockSnapshot } from "./scenarios";

interface MockCallbacks {
  onStage: (ev: StageUpdateEvent) => void;
  onComplete: (snap: RunSnapshot) => void;
}

/**
 * Plays a paced, believable stage sequence for the offline UI preview, mirroring the
 * SSE `stage_update` → `run_complete` contract. Returns a disposer.
 */
export function simulateMockRun(scenarioId: string, runId: string, cb: MockCallbacks): () => void {
  const snap = buildMockSnapshot(scenarioId, runId);
  const docs = snap.documents;
  const pages = docs.reduce((n, d) => n + d.pages.length, 0);
  const final = snap.stages;
  const timers: number[] = [];
  let seq = 0;
  let t = 0;
  const at = (delay: number, fn: () => void) => {
    t += delay;
    timers.push(window.setTimeout(fn, t));
  };
  const emit = (ev: Omit<StageUpdateEvent, "seq" | "origin">) =>
    cb.onStage({ ...ev, seq: ++seq, origin: "Rekaman demonstrasi" });

  let elapsed = 0;
  for (let p = 1; p <= pages; p++) {
    at(p === 1 ? 250 : 210, () => {
      elapsed += 110;
      emit({ stage: 1, name: "Baca dokumen", status: "running", detail: `Membaca halaman ${p} dari ${pages}…`, elapsed_ms: elapsed });
    });
  }
  at(260, () => emit({ stage: 1, name: "Baca dokumen", status: "done", detail: final[0].detail, elapsed_ms: final[0].elapsed_ms }));

  docs.forEach((d, i) => {
    at(i === 0 ? 200 : 170, () =>
      emit({ stage: 2, name: "Petakan data", status: "running", detail: `Memetakan ${d.display_name} (${i + 1}/${docs.length})…`, elapsed_ms: (i + 1) * 180 }),
    );
  });
  at(240, () => emit({ stage: 2, name: "Petakan data", status: "done", detail: final[1].detail, elapsed_ms: final[1].elapsed_ms }));

  const rulesTotal = snap.rules.length;
  at(220, () =>
    emit({ stage: 3, name: "Verifikasi", status: "running", detail: `Menjalankan ${rulesTotal} aturan deterministik…`, elapsed_ms: 300, subrows: { deterministic: `0/${rulesTotal} diperiksa…`, ai_judge: "Menunggu hasil aturan" } }),
  );
  at(520, () =>
    emit({ stage: 3, name: "Verifikasi", status: "running", detail: "Aturan selesai • penilaian kontekstual AI berjalan…", elapsed_ms: 1100, subrows: { deterministic: final[2].subrows?.deterministic ?? "", ai_judge: "Menilai koherensi klinis…" } }),
  );
  at(700, () => emit({ stage: 3, name: "Verifikasi", status: "done", detail: final[2].detail, elapsed_ms: final[2].elapsed_ms, subrows: final[2].subrows }));
  at(220, () => emit({ stage: 4, name: "Hasil", status: "running", detail: "Menghitung skor & gerbang keputusan…", elapsed_ms: 120 }));
  at(320, () => emit({ stage: 4, name: "Hasil", status: "done", detail: final[3].detail, elapsed_ms: final[3].elapsed_ms }));
  at(120, () => cb.onComplete(snap));

  return () => timers.forEach((id) => window.clearTimeout(id));
}
