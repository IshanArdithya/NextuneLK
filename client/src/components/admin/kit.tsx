import type React from "react";
import { cn } from "@/lib/utils";
import { initials, type Tone } from "@/lib/admin/clients";

/** The building blocks every admin page is made of. */

export function PageHeader({ title, description, actions, className }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, description, action, children, className, bodyClassName, id }: { title?: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string; id?: string }) {
  return (
    <section aria-labelledby={title && id ? id : undefined} className={cn("min-w-0 rounded-xl border bg-card text-card-foreground shadow-[0_1px_2px_hsl(195_37%_10%/0.04)] dark:shadow-none", className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
          <div className="min-w-0">
            {title && <h2 id={id} className="text-[15px] font-semibold leading-snug">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={cn("px-4 pb-4 pt-3 sm:px-5", !title && !action && "pt-4", bodyClassName)}>{children}</div>
    </section>
  );
}

const toneText: Record<Tone, string> = {
  good: "text-good",
  warn: "text-warn",
  bad: "text-bad",
  neutral: "text-muted-foreground",
  brand: "text-brand",
};

const toneSoft: Record<Tone, string> = {
  good: "bg-good/12 text-good",
  warn: "bg-warn/14 text-warn",
  bad: "bg-bad/12 text-bad",
  neutral: "bg-muted text-muted-foreground",
  brand: "bg-brand-soft text-brand",
};

const toneFill: Record<Tone, string> = {
  good: "bg-good",
  warn: "bg-warn",
  bad: "bg-bad",
  neutral: "bg-muted-foreground/50",
  brand: "bg-brand",
};

export const tone = { text: toneText, soft: toneSoft, fill: toneFill };

export function Pill({ tone: t = "neutral", children, className, dot = true }: { tone?: Tone; children: React.ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium", toneSoft[t], className)}>
      {dot && <span aria-hidden className={cn("size-1.5 rounded-full", toneFill[t])} />}
      {children}
    </span>
  );
}

/** A thin bar for how much of something is used. */
export function Meter({ value, tone: t = "brand", className, label }: { value: number; tone?: Tone; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label} className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", toneFill[t])} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Monogram({ name, online, className }: { name: string; online?: boolean; className?: string }) {
  return (
    <span className={cn("relative grid size-8 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground", className)}>
      <span aria-hidden>{initials(name)}</span>
      {online !== undefined && (
        <span aria-hidden className={cn("absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-card", online ? "bg-good" : "bg-muted-foreground/40")} />
      )}
      {online && <span className="sr-only">Online</span>}
    </span>
  );
}

/** Numbers in a fixed-width face, so columns of figures line up. */
export function Num({ children, className, mono }: { children: React.ReactNode; className?: string; mono?: boolean }) {
  return <span className={cn("tabular-nums", mono && "font-mono tracking-tight", className)}>{children}</span>;
}

export function EmptyState({ icon, title, children, action }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      {icon && <div className="mb-1 grid size-10 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5">{icon}</div>}
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Tabs that filter a list, each with a count. */
export function FilterTabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto border-b px-1">
      {items.map((it) => {
        const on = it.id === value;
        return (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(it.id)}
            className={cn(
              "relative flex h-10 shrink-0 items-center gap-2 rounded-t-md px-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {it.label}
            {it.count !== undefined && (
              <span className={cn("rounded-full px-1.5 py-px font-mono text-[11px] tabular-nums", on ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground")}>{it.count}</span>
            )}
            {on && <span aria-hidden className="absolute inset-x-1.5 -bottom-px h-0.5 rounded-full bg-brand" />}
          </button>
        );
      })}
    </div>
  );
}

/** A thin upright rule between two facts on one line. */
export function Sep({ className }: { className?: string }) {
  return <span aria-hidden className={cn("mx-2 inline-block h-3 w-px shrink-0 bg-current align-[-1px] opacity-30", className)} />;
}

/** Facts on one line, split by thin rules; empty parts are skipped. */
export function Parts({ parts, className }: { parts: React.ReactNode[]; className?: string }) {
  const shown = parts.filter((p) => p !== null && p !== undefined && p !== false && p !== "");
  return (
    <span className={className}>
      {shown.map((p, i) => (
        <span key={i}>
          {i > 0 && <Sep />}
          {p}
        </span>
      ))}
    </span>
  );
}
