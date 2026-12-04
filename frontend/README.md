# Frontend — Verifikasi Dokumen Klaim BPJS (`UC001-v1`)

React 19 + TypeScript + Vite + Tailwind CSS v4. Font Source Sans 3 dan JetBrains Mono dibundel lokal
(`@fontsource/*`), jadi UI tetap bisa dipakai tanpa internet atau di intranet.

## Menjalankan

```bash
cd frontend
npm install
npm run dev        # http://127.0.0.1:5173  (proxy /api → http://127.0.0.1:8000)
npm run build      # tsc -b && vite build → dist/ (disajikan oleh backend FastAPI)
npm run typecheck
```

## Alur yang didukung

| Area | Perilaku |
|---|---|
| Boot | `GET /api/health` + `GET /api/scenarios`. `?run=<id>` di URL → `GET /api/runs/<id>` (refresh browser memulihkan run). Default skenario `s2_missing`. |
| Mulai verifikasi | `POST /api/runs` `{scenario_id, mode: "live" \| "replay", use_cache_fallback: true}`. Mode diganti lewat toggle **Langsung / Rekaman** di header. |
| Upload kustom | `POST /api/runs/upload` (multipart `files[]` + `profile_id=UC001-v1`). |
| Live tracer | `EventSource /api/runs/{id}/events` (`stage_update`, `run_complete`, `run_error`). Jika SSE error, otomatis beralih ke polling `GET /api/runs/{id}` tiap 1,2 dtk. |
| Error teknis | Banner `TEKNIS BELUM SELESAI` dengan **Coba lagi** dan **Putar hasil tersimpan** (`mode: "replay"`). |
| North Star | Klik temuan / baris aturan / sitasi AI / CTA banner → **Bukti dokumen** pada dokumen + halaman + bbox yang tepat, field terpilih di Inspector, bar **← Kembali ke temuan** (juga `Esc`). Zoom, filter, dan mode perbandingan tetap tersimpan. |
| Perbandingan | Temuan dengan `compare_target` otomatis membuka mode berdampingan (**Fokus area** crop atau **Halaman penuh** dengan zoom yang disinkronkan). |
| Keputusan verifikator | `POST /api/runs/{id}/review`; rekomendasi awal mesin ditampilkan terkunci. |

## Pratinjau lokal (tanpa backend)

Kalau server tidak bisa dihubungi, banner menawarkan **Buka pratinjau lokal** (atau buka `/?preview=1`).
Mode ini memutar 4 skenario dengan data contoh antarmuka. Halaman dokumennya berupa SVG sintetis yang posisi
field-nya sama persis dengan bbox, dan selalu diberi label *Pratinjau lokal*. Gunakan mode ini hanya untuk
latihan presentasi, karena isinya bukan hasil pipeline.

## Struktur

```
src/
  types.ts                 # kontrak RunSnapshot (docs/API_CONTRACT.md)
  lib/api.ts               # klien REST + persistensi ?run=
  lib/useRunController.ts  # siklus run: SSE → polling fallback, retry/replay, restore
  lib/evidence.ts          # state navigasi bukti, pencarian field
  lib/status.ts            # pemetaan status → warna + ikon + label (aksesibel)
  components/              # Header, PipelineTracer, DecisionBanner, SummaryView,
                           # EvidenceView (rail/viewer/compare), PageCanvas, Inspector, AuditView, UploadModal
  mock/                    # data pratinjau lokal (khusus offline)
```
