import { Check, Copy } from "lucide-react";
import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "../lib/format";
import { TONE, type StatusVisual, type Tone } from "../lib/status";

export function StatusBadge({
  visual,
  size = "sm",
  label,
  className,
  solid,
}: {
  visual: StatusVisual;
  size?: "xs" | "sm" | "md";
  label?: string;
  className?: string;
  solid?: boolean;
}) {
  const t = TONE[visual.tone];
  const Icon = visual.icon;
  const sz =
    size === "xs"
      ? "text-[11.5px] px-1.5 py-[1px] gap-1"
      : size === "md"
        ? "text-[14px] px-2.5 py-1 gap-1.5"
        : "text-[12.5px] px-2 py-[2px] gap-1";
  const iconSz = size === "xs" ? 12 : size === "md" ? 16 : 13;
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full border font-semibold whitespace-nowrap leading-tight",
        solid ? `${t.solid} border-transparent text-white` : `${t.bg} ${t.border} ${t.text}`,
        sz,
        className,
      )}
    >
      <Icon size={iconSz} strokeWidth={2.4} aria-hidden />
      {label ?? visual.label}
    </span>
  );
}

export function Pill({ children, tone = "neutral", className, mono }: { children: ReactNode; tone?: Tone; className?: string; mono?: boolean }) {
  const t = TONE[tone];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-[2px] text-[12.5px] font-semibold whitespace-nowrap leading-tight",
        t.bg,
        t.border,
        t.text,
        mono && "font-mono text-[11.5px]",
        className,
      )}
    >
      {children}
    </span>
  );
}

type BtnVariant = "primary" | "secondary" | "ghost" | "outline" | "danger" | "custom";

export function Button({
  variant = "secondary",
  size = "md",
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg" }) {
  const v: Record<BtnVariant, string> = {
    primary: "bg-brand text-white border-brand hover:bg-brand-600 shadow-[0_1px_0_rgba(0,0,0,0.08)] disabled:bg-[#7c9bb2] disabled:border-[#7c9bb2]",
    secondary: "bg-surface text-ink border-line hover:border-brand hover:text-brand disabled:opacity-50",
    outline: "bg-transparent text-brand border-brand-line hover:bg-brand-tint disabled:opacity-50",
    ghost: "bg-transparent text-ink-2 border-transparent hover:bg-subtle hover:text-ink disabled:opacity-40",
    danger: "bg-risk text-white border-risk hover:brightness-110 disabled:opacity-50",
    custom: "disabled:opacity-50",
  };
  const s = size === "sm" ? "h-8 px-2.5 text-[13.5px] gap-1.5" : size === "lg" ? "h-11 px-5 text-[16px] gap-2" : "h-9 px-3.5 text-[14.5px] gap-2";
  return (
    <button
      type="button"
      className={cx(
        "inline-flex items-center justify-center rounded-lg border font-semibold transition-colors duration-150 whitespace-nowrap select-none",
        v[variant],
        s,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({ children, className, as: As = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" }) {
  return <As className={cx("rounded-xl border border-line bg-surface shadow-card", className)}>{children}</As>;
}

export function SectionTitle({ children, right, className, icon }: { children: ReactNode; right?: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <div className={cx("mb-3 flex items-center justify-between gap-3", className)}>
      <h3 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.06em] text-muted">
        {icon}
        {children}
      </h3>
      {right}
    </div>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx("font-mono text-[0.86em] tracking-tight", className)}>{children}</span>;
}

export function CopyButton({ text, label = "Salin", className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        setDone(true);
        window.setTimeout(() => setDone(false), 1400);
      }}
      className={cx(
        "inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2 text-[12.5px] font-semibold text-ink-2 hover:border-brand hover:text-brand",
        className,
      )}
    >
      {done ? <Check size={13} className="text-ok" /> : <Copy size={13} />}
      {done ? "Tersalin" : label}
    </button>
  );
}

export function KV({ k, children, mono }: { k: ReactNode; children: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line-soft py-2 last:border-b-0">
      <span className="shrink-0 text-[14px] text-muted">{k}</span>
      <span className={cx("min-w-0 text-right text-[14px] font-semibold break-words num", mono && "font-mono text-[12.5px]")}>{children}</span>
    </div>
  );
}

export function EmptyState({ icon, title, children, className }: { icon: ReactNode; title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex flex-col items-center justify-center gap-2 px-6 py-12 text-center", className)}>
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-subtle text-muted">{icon}</div>
      <div className="text-[16px] font-bold">{title}</div>
      {children && <div className="max-w-md text-[14.5px] text-muted">{children}</div>}
    </div>
  );
}
