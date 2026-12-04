# Blueprint & Rencana Implementasi: Sistem Verifikasi Dokumen Klaim BPJS Berbasis AI

**Versi Profil Demo:** `UC001-v1`  
**Target Audiens:** Stakeholder Eksekutif & Tim Verifikator BPJS Kesehatan (Demo Live 5 Menit)  
**Dataset Utama:** BPJS UC-001 OCR Dataset v1.3 (`BPJS — OCR Research & Testing`, 18 jenis dokumen FKRTL, 126 PDF digital + 10 sampel tulisan tangan/fisik)  
**Disusun bersama:** Antigravity (Gemini 4 Neon) × Astra (`gpt-6.2-astra`)  
**Rencana Eksekusi UI:** Claude Opus (`claude-opus-5-5`)

---

## 1. Tujuan & Prinsip Utama Produk

Membangun aplikasi demo verifikasi dokumen klaim rawat inap FKRTL BPJS berbasis AI yang **transparan (bukan black-box)**, **mudah dipahami dalam 15 detik**, dan **dapat diaudit**.

### Satu Interaksi Inti (North Star UX)
> **Klik temuan → langsung lihat field terstruktur + sorotan lokasi asli pada halaman dokumen → kembali ke temuan.**

Momen paling kuat saat demo adalah **Skenario 2 (`DATA KURANG`)**:
- Pada **Luaran E-Klaim (`DOC-12`)**, kode diagnosis `J18.9` terisi.
- Pada **Resume Medis (`T060_DOC-03_diagnosis_kosong.pdf`)**, kolom *Diagnosis akhir utama* kosong.
- Sistem menampilkan **kedua halaman berdampingan**, menjaga kolom Resume Medis tetap `Kosong` (**zero AI hallucination / tidak menebak dari dokumen lain**), dan mengarahkan verifikator ke tindakan perbaikan yang konkret.

---

## 2. Arsitektur End-to-End & Pipeline 4 Tahap (Visible Pipeline)

Setiap proses klaim berjalan sebagai pipeline terstruktur dengan **streaming event real-time (SSE)** sehingga audiens melihat proses bekerja langkah demi langkah:

```text
[Upload / Pilih Skenario BPJS]
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ TAHAP 1: BACA DOKUMEN (Ingestion, Quality & Hybrid OCR)                 │
│ • PyMuPDF (fitz): ekstraksi word bounding boxes untuk PDF native        │
│ • Deteksi otomatis: halaman image-only, overlay OCR, halaman putih,     │
│   rotasi (90°/180°/270°/miring), blur/kontras rendah                    │
│ • RapidOCR lokal untuk halaman hasil scan/render (dengan transformasi   │
│   koordinat kembali ke halaman asli)                                    │
│ • VLM Fallback (mis. GLM-4.6V / OpenRouter) khusus crop tulisan tangan  │
│   atau area terdegradasi dengan confidence rendah                       │
└─────────────────────────────────────────────────────────────────────────┘
        │  Output: Page Artifacts + Raw OCR Blocks + BBox + Quality Score
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ TAHAP 2: PETAKAN DATA (LLM Unstructured → Structured Mapping)           │
│ • Klasifikasi jenis dokumen per halaman (DOC-01 s.d. DOC-18 / Unknown)  │
│ • Ekstraksi terstruktur via LLM (MiniMax M2.5/M2.7 / OpenRouter /       │
│   OpenCode endpoint) menjadi Typed Field Schema:                        │
│   { raw_value, normalized_value, status, page_id, bbox, evidence_id,    │
│     method, confidence }                                                │
│ • Guardrail Anti-Halusinasi: nilai hanya diterima jika ada bukti visual │
│   pada halaman sumber; field kosong/tertutup wajib tetap `null` dengan  │
│   status eksplisit (`Kosong`, `Tertutup`, `Tidak terbaca`)              │
└─────────────────────────────────────────────────────────────────────────┘
        │  Output: Canonical Claim JSON + Source Provenance per Field
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ TAHAP 3: VERIFIKASI HYBRID (2 Jalur Terpisah & Terlihat Jelas)          │
│                                                                         │
│  [3A] Aturan Deterministik (Rule Engine — Profil UC001-v1)              │
│   • Kelengkapan wajib per dokumen & peran (ref. PerBPJS 7/2018 Ps. 18   │
│     & Ps. 20: SEP, Resume Medis, Penunjang, Billing, Kuitansi, E-Klaim) │
│   • Rekonsiliasi lintas dokumen: Nama, No. RM, No. SEP, Tgl Masuk/Keluar│
│   • Rekonsiliasi finansial: Total Billing DOC-08 = Kuitansi DOC-09      │
│     (Rp7.850.000), Nota Lab DOC-10 (Rp350.000) cocok komponen Lab DOC-08│
│   • Deteksi Duplikasi (Anti-Fraud): Image/perceptual hash & kunci       │
│     transaksi sama (mis. kuitansi `UJI-KWT-0001` berulang di T076)      │
│                                                                         │
│  [3B] Penilaian Kontekstual AI (LLM Judge & Explanation)                │
│   • Menerima fakta terstruktur + hasil rule + evidence IDs              │
│   • Menilai koherensi klinis (mis. diagnosis J18.9 vs Leukosit 12.500   │
│     & Foto Toraks opasitas basal kanan)                                 │
│   • Menghasilkan ringkasan audit Bahasa Indonesia + rekomendasi aksi    │
│   • Status: `Selaras` | `Perlu tinjauan` | `Bukti tidak cukup`          │
│   • GUARDRAIL: LLM Judge TIDAK dapat membatalkan hard-gate deterministik│
│     dan TIDAK dapat memvonis fraud secara sepihak tanpa bukti aturan    │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ TAHAP 4: HASIL, SKOR TRANSPARAN & AUDIT TRAIL                           │
│ • Final Verdict: APPROVED | DATA KURANG | INDIKASI FRAUD                │
│ • Rincian Skor (0–100) + Hard-Gate Badge + Bukti Terkait                │
│ • Human-in-the-loop: Verifikator dapat mencatat keputusan/override      │
│   dengan alasan & sitasi bukti (rekomendasi awal AI tetap tersimpan)    │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Model Penilaian & Logika Keputusan (Auditor-Reproducible)

**Penjelasan 15 Detik untuk Eksekutif & Auditor BPJS:**
> *"Kami memeriksa bukti wajib dan indikasi duplikasi terlebih dahulu sebagai gerbang keras (hard gate). Jika ada penghalang, skor tinggi tetap memerlukan tindak lanjut. Skor 0–100 menunjukkan secara transparan berapa banyak bukti dan pemeriksaan yang berhasil diverifikasi."*

### A. Paket Inti Profil Demo (`UC001-v1`)
8 dokumen inti rawat inap: `DOC-01` (SEP), `DOC-03` (Resume Medis), `DOC-05` (Lab), `DOC-06` (Radiologi), `DOC-08` (Rincian Billing), `DOC-09` (Kuitansi Transaksi), `DOC-10` (Nota Pelayanan), `DOC-12` (Luaran E-Klaim). 10 jenis dokumen lainnya (`DOC-02`, `04`, `07`, `11`, `13`–`18`) tetap diklasifikasikan dan ditampilkan bila diunggah.

### B. Urutan Gerbang Keputusan (Hard Gates — Dievaluasi Berurutan)
1. **`INDIKASI FRAUD` (Tinjauan Antifraud):**
   - Ditemukan halaman kuitansi duplikat identik dengan kunci transaksi sama (mis. `UJI-KWT-0001` pada halaman 1 & 3 di `T076`), **atau** konflik material terverifikasi antar dua dokumen terbaca yang setara (mis. selisih nominal/identitas pasien nyata).
   - Temuan kelengkapan yang terjadi bersamaan tetap ditampilkan. Duplikat tidak pernah menggandakan total billing yang ditampilkan.
2. **`DATA KURANG` (Perlu Kelengkapan / Verifikasi Manual):**
   - Dokumen inti atau field wajib spesifik-dokumen kosong, tertutup, tidak terbaca, atau belum terselesaikan (`Kosong`, `Tertutup`, `Tidak terbaca`, `Perlu tinjauan`).
   - Atau skor komposit `< 90` tanpa eskalasi fraud.
   - Halaman putih tambahan (`T077`) dicatat sebagai temuan kualitas halaman; hanya mengubah status menjadi `DATA KURANG` bila bukti wajib ikut hilang.
3. **`APPROVED` (Lolos Verifikasi Dokumen Simulasi):**
   - Seluruh bukti wajib & aturan pemblokir lolos, tidak ada eskalasi antifraud, semua tahap selesai, dan **Skor Dokumen ≥ 90 / 100**.
4. **Kegagalan Teknis ≠ Kekurangan Klaim:**
   - Timeout / error provider API menampilkan state **`Verifikasi teknis belum selesai`** dengan tombol *Coba Lagi* atau *Putar Hasil Tersimpan* (untuk preset), sambil menyimpan artefak tahap sebelumnya.

### C. Formula Skor Transparan (Total 100 Poin)

| Komponen Skor | Bobot | Definisi Reproducible (`earned / possible`) |
|---|---:|---|
| **Keterbacaan Sumber** (*Source Readability*) | **20** | Persentase area sumber wajib yang dapat dinilai dari halaman visual. Kotak formulir kosong yang terlihat jelas tetap dihitung **terbaca** (bukan error OCR). |
| **Kelengkapan Bukti** (*Completeness*) | **40** | Persentase slot dokumen & field wajib yang terisi bukti valid dari dokumen sumber. Kotak kosong mendapat **0** di sini. |
| **Kepatuhan Aturan** (*Rule Compliance*) | **40** | Persentase pemeriksaan deterministik yang lolos (`Pass`). Aturan yang gagal dievaluasi karena bukti hilang tetap berada di penyebut sebagai `Unresolved`. |

- **Status Risiko Fraud** ditampilkan terpisah sebagai bendera berbasis bukti (`Rendah / Bersih` vs `Eskalasi Antifraud`) agar tidak tersamarkan oleh rata-rata skor.
- **Status Penilaian Kontekstual AI** ditampilkan terpisah (`Selaras` / `Perlu tinjauan` / `Bukti tidak cukup`) dengan sitasi bukti.

---

## 4. Empat Skenario Demo Terkurasi (Berbasis File Nyata Dataset)

Sumber utama dari `BPJS_UC001_OCR_Dataset_v1.3.zip` (`02_Synthetic_Documents/` & `04_Digital_Test_Samples/`) serta folder luar `04 - Manual Test Samples/Single/`.

| # | Skenario | File Eksak dari Dataset | Target Verdict | Poin Demo Utama |
|---|---|---|---|---|
| **1** | **Berkas Lengkap** | `DOC-01`, `03`, `05`, `06`, `08`, `09`, `10`, `12` (`*_Master_A.pdf`) | **`APPROVED`** (100/100) | Rekonsiliasi bersih: Billing `DOC-08` = Kuitansi `DOC-09` = **Rp7.850.000**; Nota Lab `DOC-10` **Rp350.000** cocok baris Lab di `DOC-08`; catatan konteks sintetis (`UJI-JKN-0001 (tidak aktif)`, `Tarif klaim: TIDAK DIHITUNG`) tetap transparan. |
| **2** | **Bukti Wajib Kurang** | Skenario 1, ganti `DOC-03` → `T060_DOC-03_diagnosis_kosong.pdf`, `DOC-09` → `T056_DOC-09_tanggal_tertutup.pdf` (+ opsional `T077_halaman_putih.pdf`) | **`DATA KURANG`** (~78/100) | **Momen bintang demo:** Klik temuan diagnosis kosong → tampil berdampingan kotak kosong `DOC-03` vs `J18.9` di `DOC-12` (zero hallucination!). Plus tanggal kuitansi tertutup pada `DOC-09`. Aksi jelas: *Minta Resume Medis lengkap & kuitansi bertanggal*. |
| **3** | **Kuitansi Berulang** | Skenario 1, ganti `DOC-09` + `DOC-10` → `T076_paket_duplikat.pdf`, opsional ganti `DOC-01` → `T061_DOC-01_nomor_sep_tertutup.pdf` | **`INDIKASI FRAUD`** | **Hard-gate duplikasi:** Halaman 1 & 3 di `T076` memiliki image hash kuitansi identik (`UJI-KWT-0001`), halaman 2 adalah nota lab. Klik temuan → bandingkan hal. 1 & 3 berdampingan. Total billing RS tetap Rp7.850.000 (tidak dobel). Plus temuan paralel No. SEP tertutup. |
| **4** | **Tulisan Tangan & Foto** | Skenario 1, ganti `DOC-03` → `M01_DOC03_Handwritten_Clear.pdf`, `DOC-05` → `M08_DOC05_Low_Light.pdf`, `DOC-10` → `M05_DOC10_Missing_Date.pdf` (wajib render pixel!) | **`DATA KURANG`** | Diproses dari **pixel gambar** (bukan embedded text) via RapidOCR + VLM crop. Menunjukkan ketangguhan membaca tulisan tangan, penanganan foto gelap/low-light, abstention jujur pada area buram, serta deteksi tanggal kosong pada nota `M05`. |

**Mode Upload Kustom:** Mendukung drag-and-drop 1 atau beberapa PDF sekaligus menggunakan pipeline yang sama, lengkap dengan klasifikasi halaman otomatis (`Jenis belum dikenali` jika di luar 18 formulir) dan tanpa ketergantungan nama file/ground truth.

---

## 5. Stack Teknologi & Keandalan Demo Live

| Layer | Teknologi | Alasan |
|---|---|---|
| **Frontend UI** | **Vite + React + TypeScript + Tailwind CSS + PDF.js** | Cepat, deterministik, kontrol penuh untuk PDF viewer + canvas bounding-box overlay & perbandingan side-by-side. Font & PDF worker dibundel lokal (siap presentasi offline/intranet). |
| **Backend API** | **FastAPI (Python 3 via `uv`) + SQLite** | Ringan, native SSE streaming (`POST /runs`, `GET /runs/{id}/events` dengan `Last-Event-ID`, `GET /runs/{id}` snapshot), melayani frontend build dari 1 origin. |
| **OCR & Vision** | **PyMuPDF (`fitz`) + RapidOCR (`rapidocr-onnxruntime`) + VLM Crop Adapter** | Ekstraksi native cepat + OCR lokal akurat dengan koordinat presisi + fallback VLM (mis. `glm-4.6v` / OpenRouter) untuk tulisan tangan & scan gelap. |
| **LLM Mapping & Judge** | **OpenAI-Compatible Adapter** (MiniMax `MiniMax-M2.5/M2.7` / OpenRouter / OpenCode router via `.env`) | Mendukung multi-provider lewat konfigurasi `.env` tanpa hardcode API key. |
| **Demo Resilience** | **Preflight Trace Cache + Replay Fallback** | Budget 20 dtk/panggilan eksternal, 90 dtk/run. Setiap artefak berlabel jujur: `Langsung`, `Cache`, atau `Rekaman demonstrasi`. Jika internet ruang rapat mati, tombol *Putar hasil tersimpan* tersedia untuk 4 skenario kurasi. |

---

## 6. Spesifikasi UI/UX & Panduan Handoff untuk Opus

### A. Identitas Visual (BPJS Institutional Clinical Aesthetic)
Tenang, formal, kredibel, ramah proyektor (kontras tinggi, bebas estetika neon/cyberpunk):
- **Canvas Background:** `#F5F8F7` (Off-white lembut)
- **Surface / Document Card:** `#FFFFFF` dengan border halus `#D8E2E0`
- **Primary Text:** `#17324D` (Deep Navy)
- **Institutional Accent / Links:** `#145680` (BPJS Deep Blue)
- **Pass / Approved:** `#146746` (BPJS Emerald Green) + tint `#EBF6F1`
- **Warning / Data Kurang:** `#805000` (Deep Amber) + tint `#FEF6E7`
- **Escalation / Indikasi Fraud:** `#9B303B` (Clinical Burgundy) + tint `#FDF0F1`
- **Tipografi:** `Source Sans 3` (body `16px`, verdict `28–32px`, `tabular-nums` untuk semua skor, tanggal, & nominal Rupiah) + `JetBrains Mono` untuk ID dokumen, kode ICD-10, hash, & JSON.
- **Aksesibilitas Status:** Setiap warna **wajib** dipasangkan dengan ikon + label kata.
- **6 Badge Status Field Baku:** `Valid`, `Kosong`, `Tertutup`, `Tidak terbaca`, `Tidak cocok`, `Perlu tinjauan`.

### B. Struktur 1 Workspace — 3 Tab Utama
1. **Header Kasus (Persistent):** Judul `Verifikasi Dokumen Klaim` · `UC-001` · `RS Nusa Arunika` · `23–27 Nov 2026` · Badge `Simulasi • Data sintetis` · Total Billing RS `Rp7.850.000` · Pemilih Skenario (4 Preset + Upload PDF) · Tombol `Mulai Verifikasi`.
2. **Tracer Pipeline 4 Tahap (Persistent):**
   `1 Baca dokumen → 2 Petakan data → 3 Verifikasi (Aturan deterministik + Penilaian AI) → 4 Hasil`
   Menampilkan status real-time, jumlah item/aturan, dan durasi; tahap selesai bisa diklik untuk melihat artefaknya.
3. **Banner Keputusan (Slot Tetap — Zero Layout Shift):**
   Saat berjalan menampilkan aktivitas live (`Membaca halaman 3 dari 8...`); saat selesai menampilkan Verdict + 1 kalimat alasan utama + 1 tombol CTA langsung ke bukti (`Lihat bagian yang kosong` / `Bandingkan kuitansi duplikat`).
4. **3 View Konten:**
   - **Tab 1 — `Ringkasan` (Default):** Temuan pemblokir di paling atas → Kalkulasi Skor (3 bar `earned / possible` + total vs ambang `90/100`) → Checklist Aturan dikelompokkan (Identitas, Kronologi, Finansial, Kelengkapan — aturan lolos bisa di-collapse, mencantumkan tag regulasi seperti `PerBPJS 7/2018 Ps. 20a/b/d/h`) → Kartu Penilaian Kontekstual AI bersitasi bukti.
   - **Tab 2 — `Bukti dokumen` (3 Kolom Desktop):**
     - Kiri (`220px`): Rail Dokumen dikelompokkan (`Perlu ditinjau` default di atas, `Lolos`).
     - Tengah (Fleksibel): PDF/Image Page Viewer dengan sorotan bounding box interaktif + **Mode Perbandingan 2 Halaman Berdampingan** (untuk Skenario 2 `DOC-03` vs `DOC-12` & Skenario 3 `T076 Hal. 1` vs `Hal. 3`), plus pill `← Kembali ke temuan`.
     - Kanan (`340px`): Inspector dengan 3 sub-tab: `Field terstruktur` (default), `Teks OCR`, `JSON`.
   - **Tab 3 — `Riwayat` (Audit Trail & Human-in-the-Loop):** SHA-256 input, timing tiap tahap, metode ekstraksi, versi model & profil aturan (`UC001-v1`), asal eksekusi (`Langsung`/`Cache`/`Rekaman`), rekomendasi sistem, dan form keputusan verifikator (Setujui / Minta Kelengkapan / Eskalasi Antifraud + catatan) tanpa menimpa rekomendasi awal AI.

### C. Urutan Implementasi & Kriteria Penerimaan (Acceptance Criteria)
1. **Milestone 1 (Backend & Dataset Extraction):** Ekstrak dataset, bangun pipeline OCR (PyMuPDF + RapidOCR + VLM crop), LLM mapper & judge adapter, deterministic rule engine `UC001-v1`, SSE endpoints, dan preflight cache untuk 4 skenario.
2. **Milestone 2 (Frontend UI oleh Opus):** Implementasi dulu interaksi inti **`Temuan → field → halaman sumber → kembali ke temuan`** (mempertahankan state dokumen, halaman, zoom, & filter), lalu sambungkan ke SSE tracer, switcher 4 skenario + custom upload, dan Audit view.
3. **5 Uji Wajib Sebelum Demo:**
   - [ ] Klik temuan diagnosis kosong membuka kotak kosong `DOC-03` berdampingan dengan `J18.9` pada `DOC-12` tanpa mengisi otomatis.
   - [ ] `T076` membuka halaman 1 & 3 berdampingan dengan sorotan `UJI-KWT-0001`; total billing RS tetap `Rp7.850.000`.
   - [ ] Penanda sintetis (`UJI-JKN-0001 (tidak aktif)`, watermark uji, tarif INA-CBG belum dihitung) tetap tampil jujur di konteks.
   - [ ] Memutus endpoint LLM memunculkan recovery path yang jelas & refresh browser memulihkan state run dari SQLite.
   - [ ] Verifikator dapat menyimpan keputusan + catatan + sitasi bukti di tab Riwayat tanpa menghapus rekomendasi awal mesin.
