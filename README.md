# Verifikasi Dokumen Klaim BPJS Berbasis AI (`UC001-v1`)

Aplikasi demo verifikasi dokumen klaim rawat inap FKRTL BPJS berbasis AI dengan pipeline 4 tahap transparan (OCR Hybrid → LLM Unstructured-to-Structured Mapping → Rule Engine Deterministik ref. PerBPJS 7/2018 + LLM Judge → Skor & Verdict `APPROVED` / `DATA KURANG` / `INDIKASI FRAUD`).

## Struktur Proyek
- `backend/` — FastAPI + SQLite + SSE streaming + PyMuPDF + RapidOCR + Xiaomi OCR 0 (ThinkStation GPU) + OpenCode LLM adapter + Rule Engine `UC001-v1`
- `frontend/` — Vite + React + TypeScript + Tailwind CSS UI institusional BPJS
- `data/bpjs/` — Dataset BPJS UC-001 OCR v1.3 (18 jenis dokumen, master, anomali, sampel manual `M01`–`M10`, & ground truth)
- `docs/` — [PLAN.md](docs/PLAN.md), [API_CONTRACT.md](docs/API_CONTRACT.md), dan [mockup.html](docs/mockup.html)

## Setup Cepat di Device Baru

1. **Siapkan environment key:**
   ```bash
   cp .env.example .env
   # isi opencode_key=... di .env
   cp backend/.env.example backend/.env
   ```

2. **Build Frontend:**
   ```bash
   cd frontend
   npm install
   npm run build
   cd ..
   ```

3. **Install Backend & Bangun Cache 4 Skenario Demo:**
   ```bash
   cd backend
   uv sync
   uv run python preflight.py
   ```

4. **Jalankan Server (Frontend + Backend 1 Origin):**
   ```bash
   cd backend
   uv run uvicorn main:app --host 0.0.0.0 --port 8000
   ```
   Buka `http://127.0.0.1:8000` (opsional: expose via `cloudflared tunnel --url http://127.0.0.1:8000`).
