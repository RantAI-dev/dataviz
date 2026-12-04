// Offline UI preview data (used ONLY when the backend is unreachable and the presenter
// explicitly opens "Pratinjau lokal"). Page images are generated SVG forms whose field
// positions match the bounding boxes exactly, so every interaction can be rehearsed.
import type { DocumentArtifact, ExtractedField, FieldStatus } from "../types";

export const PAGE_W = 850;
export const PAGE_H = 1200;

export interface RowSpec {
  key: string;
  label: string;
  value: string | null;
  status?: FieldStatus;
  empty_reason?: string;
  conf?: number;
  required?: boolean;
  /** Visual treatment of the value on the generated page. */
  look?: "normal" | "empty" | "redacted" | "hand" | "blur";
}

export interface PageSpec {
  title: string;
  formNo: string;
  rows: RowSpec[];
  handwritten?: boolean;
  lowLight?: boolean;
  rotation?: number;
  qualityNote?: string | null;
  stamp?: string;
}

export interface DocSpec {
  doc_id: string;
  doc_type: string;
  display_name: string;
  filename: string;
  needs_review: boolean;
  status_badge: DocumentArtifact["status_badge"];
  method: string;
  pages: PageSpec[];
}

const ROW_TOP = 300;
const ROW_H = 74;
const VAL_X0 = 330;
const VAL_X1 = 790;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function rowBox(i: number) {
  const y = ROW_TOP + i * ROW_H;
  return { x0: VAL_X0, y0: y + 10, x1: VAL_X1, y1: y + ROW_H - 14 };
}

function renderPageSvg(doc: DocSpec, page: PageSpec, pageNum: number): string {
  const hand = page.handwritten;
  const valueFont = hand
    ? `font-family="'Segoe Script','Bradley Hand','Comic Sans MS',cursive" font-size="25" fill="#1d3a8a"`
    : `font-family="'Source Sans 3',Arial,sans-serif" font-size="22" font-weight="600" fill="#1b2733"`;
  const rows = page.rows
    .map((r, i) => {
      const b = rowBox(i);
      const midY = (b.y0 + b.y1) / 2 + 8;
      const look = r.look ?? (r.value == null ? "empty" : hand ? "hand" : "normal");
      let val = "";
      if (look === "empty") {
        val = `<rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="#fff" stroke="#9aa7b3" stroke-width="1.5"/>`;
      } else if (look === "redacted") {
        val = `<rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="#fff" stroke="#9aa7b3" stroke-width="1.5"/>
               <rect x="${b.x0 + 6}" y="${b.y0 + 6}" width="${(b.x1 - b.x0) * 0.62}" height="${b.y1 - b.y0 - 12}" fill="#111"/>`;
      } else {
        const blur = look === "blur" ? ` filter="url(#blur)" opacity="0.55"` : "";
        val = `<rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="#fff" stroke="#c4cdd5" stroke-width="1"/>
               <text x="${b.x0 + 12}" y="${midY}" ${valueFont}${blur}>${esc(r.value ?? "")}</text>`;
      }
      return `<g>
        <text x="70" y="${midY}" font-family="'Source Sans 3',Arial,sans-serif" font-size="20" fill="#44505c">${esc(r.label)}</text>
        <text x="312" y="${midY}" font-family="Arial" font-size="20" fill="#44505c">:</text>
        ${val}
        <line x1="70" y1="${b.y1 + 12}" x2="${VAL_X1}" y2="${b.y1 + 12}" stroke="#eef1f3" stroke-width="1"/>
      </g>`;
    })
    .join("");

  const lowLight = page.lowLight
    ? `<rect x="0" y="0" width="${PAGE_W}" height="${PAGE_H}" fill="url(#dark)"/>`
    : "";
  const stamp = page.stamp
    ? `<g transform="translate(560 ${ROW_TOP + page.rows.length * ROW_H + 40}) rotate(-8)">
         <rect x="0" y="0" width="210" height="70" rx="8" fill="none" stroke="#9b303b" stroke-width="3" opacity="0.7"/>
         <text x="105" y="44" text-anchor="middle" font-family="Arial" font-weight="700" font-size="22" fill="#9b303b" opacity="0.75">${esc(page.stamp)}</text>
       </g>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_W}" height="${PAGE_H}" viewBox="0 0 ${PAGE_W} ${PAGE_H}">
  <defs>
    <filter id="blur"><feGaussianBlur stdDeviation="2.6"/></filter>
    <radialGradient id="dark" cx="0.35" cy="0.3" r="0.95"><stop offset="0" stop-color="#000" stop-opacity="0.12"/><stop offset="1" stop-color="#000" stop-opacity="0.58"/></radialGradient>
  </defs>
  <rect width="${PAGE_W}" height="${PAGE_H}" fill="${hand ? "#fbfaf4" : "#ffffff"}"/>
  <rect x="40" y="40" width="${PAGE_W - 80}" height="120" fill="none"/>
  <circle cx="98" cy="98" r="34" fill="#e7f0ee" stroke="#146746" stroke-width="2"/>
  <text x="98" y="106" text-anchor="middle" font-family="Arial" font-weight="700" font-size="20" fill="#146746">RS</text>
  <text x="150" y="88" font-family="Arial" font-weight="700" font-size="26" fill="#17324d">RS NUSA ARUNIKA</text>
  <text x="150" y="116" font-family="Arial" font-size="16" fill="#5b6f82">Jl. Kenanga Raya No. 12 • Fasilitas Kesehatan Rujukan Tingkat Lanjut</text>
  <text x="${PAGE_W - 60}" y="88" text-anchor="end" font-family="'JetBrains Mono',monospace" font-size="16" fill="#5b6f82">${esc(page.formNo)}</text>
  <text x="${PAGE_W - 60}" y="114" text-anchor="end" font-family="Arial" font-size="15" fill="#5b6f82">Hal. ${pageNum} / ${doc.pages.length}</text>
  <line x1="60" y1="160" x2="${PAGE_W - 60}" y2="160" stroke="#17324d" stroke-width="3"/>
  <text x="${PAGE_W / 2}" y="222" text-anchor="middle" font-family="Arial" font-weight="700" font-size="28" letter-spacing="1.5" fill="#17324d">${esc(page.title)}</text>
  <text x="${PAGE_W / 2}" y="252" text-anchor="middle" font-family="Arial" font-size="15" fill="#8798a8">Episode UC-001 • Rawat Inap 23–27 Nov 2026</text>
  ${rows}
  ${stamp}
  <text x="${PAGE_W / 2}" y="${PAGE_H / 2 + 120}" text-anchor="middle" transform="rotate(-28 ${PAGE_W / 2} ${PAGE_H / 2})" font-family="Arial" font-weight="700" font-size="54" fill="#145680" opacity="0.06">DOKUMEN UJI • DATA SINTETIS</text>
  <line x1="60" y1="${PAGE_H - 110}" x2="${PAGE_W - 60}" y2="${PAGE_H - 110}" stroke="#d8e2e0" stroke-width="1.5" stroke-dasharray="6 5"/>
  <text x="${PAGE_W / 2}" y="${PAGE_H - 78}" text-anchor="middle" font-family="Arial" font-size="15" letter-spacing="1" fill="#8798a8">DOKUMEN UJI — DATA SINTETIS — TIDAK UNTUK PENAGIHAN</text>
  ${lowLight}
</svg>`;
}

function svgUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function fakeSha(seed: string): string {
  let h1 = 0x811c9dc5;
  let out = "";
  for (let round = 0; round < 8; round++) {
    for (let i = 0; i < seed.length; i++) {
      h1 ^= seed.charCodeAt(i) + round * 31;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
    }
    out += h1.toString(16).padStart(8, "0");
  }
  return out;
}

export function buildDocument(spec: DocSpec): DocumentArtifact {
  const fields: ExtractedField[] = [];
  const pages = spec.pages.map((p, pi) => {
    const pageNum = pi + 1;
    p.rows.forEach((r, ri) => {
      const b = rowBox(ri);
      const status: FieldStatus = r.status ?? (r.value == null ? "Kosong" : "Valid");
      const conf = r.conf ?? (status === "Valid" ? (spec.method.includes("Native") ? 0.99 : 0.95) : null);
      fields.push({
        evidence_id: `ev_${spec.doc_id.toLowerCase().replace(/[^a-z0-9]/g, "")}_p${pageNum}_${r.key}`,
        key: r.key,
        label: r.label,
        raw_value: r.value,
        normalized_value: r.value,
        status,
        empty_reason: r.empty_reason ?? null,
        page_num: pageNum,
        bbox: { x0: b.x0 / PAGE_W, y0: b.y0 / PAGE_H, x1: b.x1 / PAGE_W, y1: b.y1 / PAGE_H },
        method: spec.method,
        confidence: conf,
        confidence_label:
          conf != null ? `${Math.round(conf * 100)}%` : status === "Kosong" ? "Area terbaca, nilai kosong" : status === "Tertutup" ? "Area teroklusi" : "Di bawah ambang",
        required: r.required ?? true,
      });
    });
    const svg = renderPageSvg(spec, p, pageNum);
    const pageSha = fakeSha(JSON.stringify(p.rows.map((r) => [r.key, r.value])) + p.title);
    return {
      page_num: pageNum,
      image_url: svgUri(svg),
      width: PAGE_W,
      height: PAGE_H,
      image_sha256: pageSha,
      is_blank: false,
      rotation_deg: p.rotation ?? 0,
      quality_note: p.qualityNote ?? null,
      raw_ocr_text: [
        "RS NUSA ARUNIKA",
        `${p.formNo}    Hal. ${pageNum}/${spec.pages.length}`,
        p.title,
        "Episode UC-001 • Rawat Inap 23–27 Nov 2026",
        ...p.rows.map((r) => `${r.label} : ${r.value == null ? "" : r.look === "redacted" ? "████████" : r.value}`),
        "DOKUMEN UJI — DATA SINTETIS — TIDAK UNTUK PENAGIHAN",
      ].join("\n"),
    };
  });
  return {
    doc_id: spec.doc_id,
    doc_type: spec.doc_type,
    display_name: spec.display_name,
    filename: spec.filename,
    page_count: pages.length,
    needs_review: spec.needs_review,
    status_badge: spec.status_badge,
    extraction_method: spec.method,
    sha256: fakeSha(spec.filename + spec.doc_id),
    pages,
    fields,
  };
}

export { fakeSha };
