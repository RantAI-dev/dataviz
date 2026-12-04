import { useEffect, useRef, useState } from "react";
import { FileImage, FileText, FileUp, Play, Trash2, X } from "lucide-react";
import { cx, formatBytes } from "../lib/format";
import { Button } from "./ui";

const ACCEPT = ".pdf,application/pdf,image/png,image/jpeg,image/webp,image/tiff";

export function UploadModal({ open, onClose, onSubmit }: { open: boolean; onClose: () => void; onSubmit: (files: File[]) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const add = (list: FileList | null) => {
    if (!list) return;
    const ok = Array.from(list).filter((f) => /\.(pdf|png|jpe?g|webp|tiff?)$/i.test(f.name) || f.type.startsWith("image/") || f.type === "application/pdf");
    setFiles((prev) => {
      const names = new Set(prev.map((p) => p.name + p.size));
      return [...prev, ...ok.filter((f) => !names.has(f.name + f.size))];
    });
  };

  const total = files.reduce((n, f) => n + f.size, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="upload-title">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-[640px] rounded-2xl border border-line bg-surface shadow-pop animate-fade-in">
        <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div>
            <h2 id="upload-title" className="text-[20px] font-bold">Upload PDF kustom</h2>
            <p className="mt-0.5 text-[14.5px] text-muted">Pipeline yang sama dengan skenario kurasi • klasifikasi halaman otomatis • tanpa ketergantungan nama file.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-subtle" aria-label="Tutup">
            <X size={20} />
          </button>
        </div>
        <div className="px-6 py-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              add(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
            className={cx(
              "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
              over ? "border-brand bg-brand-tint" : "border-brand-line bg-canvas hover:border-brand hover:bg-brand-tint/50",
            )}
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand text-white shadow-card">
              <FileUp size={26} />
            </div>
            <div className="mt-3 text-[17px] font-bold">Seret & lepas berkas klaim di sini</div>
            <div className="mt-0.5 text-[14.5px] text-muted">atau klik untuk memilih • PDF, PNG, JPG (1 atau beberapa berkas)</div>
            <input ref={inputRef} type="file" accept={ACCEPT} multiple className="hidden" onChange={(e) => add(e.target.files)} />
          </div>

          {files.length > 0 && (
            <ul className="mt-4 max-h-[220px] space-y-1.5 overflow-y-auto scrollbar-thin">
              {files.map((f, i) => (
                <li key={f.name + f.size} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
                  {f.type.startsWith("image/") ? <FileImage size={18} className="shrink-0 text-brand" /> : <FileText size={18} className="shrink-0 text-brand" />}
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{f.name}</span>
                  <span className="shrink-0 text-[13px] text-muted num">{formatBytes(f.size)}</span>
                  <button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="rounded p-1 text-muted hover:bg-risk-tint hover:text-risk" aria-label={`Hapus ${f.name}`}>
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-canvas px-6 py-4">
          <span className="text-[14px] text-muted num">{files.length ? `${files.length} berkas • ${formatBytes(total)}` : "Belum ada berkas dipilih"}</span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Batal
            </Button>
            <Button
              variant="primary"
              size="lg"
              disabled={files.length === 0}
              onClick={() => {
                onSubmit(files);
                setFiles([]);
              }}
            >
              <Play size={16} fill="currentColor" /> Mulai verifikasi berkas
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
