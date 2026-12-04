import {
  Ban,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CircleX,
  Columns2,
  Copy,
  Database,
  Eye,
  EyeOff,
  FileWarning,
  Film,
  Info,
  Radio,
  ServerCrash,
  ShieldAlert,
  ShieldCheck,
  SquareDashed,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type {
  DocumentArtifact,
  ExecutionOrigin,
  FieldStatus,
  FindingSeverity,
  JudgeStatus,
  RuleResult,
  Verdict,
} from "../types";

export type Tone = "ok" | "warn" | "risk" | "info" | "neutral";

export interface StatusVisual {
  tone: Tone;
  icon: LucideIcon;
  label: string;
}

/** Tailwind class bundles per tone (text / tint background / border). */
export const TONE: Record<Tone, { text: string; bg: string; border: string; solid: string; bar: string }> = {
  ok: { text: "text-ok", bg: "bg-ok-tint", border: "border-ok-line", solid: "bg-ok", bar: "bg-ok" },
  warn: { text: "text-warn", bg: "bg-warn-tint", border: "border-warn-line", solid: "bg-warn", bar: "bg-warn" },
  risk: { text: "text-risk", bg: "bg-risk-tint", border: "border-risk-line", solid: "bg-risk", bar: "bg-risk" },
  info: { text: "text-brand", bg: "bg-brand-tint", border: "border-brand-line", solid: "bg-brand", bar: "bg-brand" },
  neutral: { text: "text-ink-2", bg: "bg-subtle", border: "border-line", solid: "bg-ink", bar: "bg-ink-2" },
};

export const FIELD_STATUSES: FieldStatus[] = ["Valid", "Kosong", "Tertutup", "Tidak terbaca", "Tidak cocok", "Perlu tinjauan"];

export function fieldStatusVisual(status: FieldStatus | "Duplikat" | "Pembanding" | string): StatusVisual {
  switch (status) {
    case "Valid":
      return { tone: "ok", icon: CircleCheck, label: "Valid" };
    case "Kosong":
      return { tone: "warn", icon: SquareDashed, label: "Kosong" };
    case "Tertutup":
      return { tone: "warn", icon: EyeOff, label: "Tertutup" };
    case "Tidak terbaca":
      return { tone: "warn", icon: CircleHelp, label: "Tidak terbaca" };
    case "Tidak cocok":
      return { tone: "risk", icon: CircleX, label: "Tidak cocok" };
    case "Perlu tinjauan":
      return { tone: "warn", icon: Eye, label: "Perlu tinjauan" };
    case "Duplikat":
      return { tone: "risk", icon: Copy, label: "Duplikat" };
    case "Pembanding":
      return { tone: "info", icon: Columns2, label: "Pembanding" };
    default:
      return { tone: "neutral", icon: Info, label: String(status) };
  }
}

export function severityVisual(sev: FindingSeverity): StatusVisual {
  switch (sev) {
    case "fraud":
      return { tone: "risk", icon: ShieldAlert, label: "Indikasi fraud" };
    case "blocking":
      return { tone: "warn", icon: TriangleAlert, label: "Penghalang" };
    case "warning":
      return { tone: "warn", icon: CircleAlert, label: "Peringatan" };
    case "info":
      return { tone: "info", icon: Info, label: "Catatan" };
    case "pass":
      return { tone: "ok", icon: CircleCheck, label: "Lolos" };
  }
}

export const SEVERITY_ORDER: Record<FindingSeverity, number> = { fraud: 0, blocking: 1, warning: 2, info: 3, pass: 4 };

export function verdictVisual(v: Verdict | null): StatusVisual {
  switch (v) {
    case "APPROVED":
      return { tone: "ok", icon: ShieldCheck, label: "APPROVED" };
    case "DATA KURANG":
      return { tone: "warn", icon: FileWarning, label: "DATA KURANG" };
    case "INDIKASI FRAUD":
      return { tone: "risk", icon: ShieldAlert, label: "INDIKASI FRAUD" };
    case "TEKNIS BELUM SELESAI":
      return { tone: "neutral", icon: ServerCrash, label: "TEKNIS BELUM SELESAI" };
    default:
      return { tone: "info", icon: Info, label: "—" };
  }
}

export function judgeVisual(s: JudgeStatus): StatusVisual {
  switch (s) {
    case "Selaras":
      return { tone: "ok", icon: CircleCheck, label: "Selaras" };
    case "Perlu tinjauan":
      return { tone: "warn", icon: Eye, label: "Perlu tinjauan" };
    case "Bukti tidak cukup":
    default:
      return { tone: "warn", icon: CircleHelp, label: s || "Bukti tidak cukup" };
  }
}

export function ruleVisual(r: Pick<RuleResult, "status" | "hard_gate">): StatusVisual {
  switch (r.status) {
    case "Lolos":
      return { tone: "ok", icon: CircleCheck, label: "Lolos" };
    case "Gagal":
      return { tone: r.hard_gate === "fraud" ? "risk" : "warn", icon: CircleX, label: "Gagal" };
    case "Belum pasti":
      return { tone: "warn", icon: CircleHelp, label: "Belum pasti" };
    case "Eskalasi":
      return { tone: "risk", icon: ShieldAlert, label: "Eskalasi" };
    case "Terjaga":
      return { tone: "info", icon: ShieldCheck, label: "Terjaga" };
    default:
      return { tone: "neutral", icon: Ban, label: String(r.status) };
  }
}

export function isPassingRule(r: RuleResult): boolean {
  return r.status === "Lolos" || r.status === "Terjaga";
}

export function originVisual(o: ExecutionOrigin | string): StatusVisual {
  switch (o) {
    case "Langsung":
      return { tone: "ok", icon: Radio, label: "Langsung" };
    case "Cache":
      return { tone: "info", icon: Database, label: "Cache" };
    case "Rekaman demonstrasi":
      return { tone: "neutral", icon: Film, label: "Rekaman demonstrasi" };
    default:
      return { tone: "neutral", icon: Info, label: String(o) };
  }
}

/** Tone of a bbox overlay for a given field status. */
export function bboxTone(status: FieldStatus | string): Tone {
  const t = fieldStatusVisual(status).tone;
  return t === "neutral" ? "info" : t;
}

export function docBadgeVisual(d: DocumentArtifact): StatusVisual {
  return fieldStatusVisual(d.status_badge);
}
